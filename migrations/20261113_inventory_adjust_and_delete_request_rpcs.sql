-- Batch 2: Stock Adjustment Dual Control, Weighted Precision & Atomic Product Delete Request RPC

CREATE TABLE IF NOT EXISTS private.inventory_adjustment_posts (
    request_id uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    product_id uuid NOT NULL,
    quantity numeric NOT NULL,
    posted_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION private.apply_inventory_stock_request(p_request uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    prior_boundary_0 text := current_setting('siifmart.stock_command', true);
    prior_boundary_1 text := current_setting('siifmart.inventory_adjustment', true);
    r public.inventory_requests%ROWTYPE;
    actor public.employees%ROWTYPE;
    actor_role text;
    actor_region text;
    p public.products%ROWTYPE;
    qty numeric;
BEGIN
    SELECT * INTO actor
    FROM public.employees
    WHERE id = (SELECT auth.uid())
      AND lower(coalesce(status, 'active')) = 'active';

    SELECT * INTO r
    FROM public.inventory_requests
    WHERE id = p_request
    FOR UPDATE;

    IF actor.id IS NULL OR r.id IS NULL THEN
        RAISE EXCEPTION 'Active employee and valid stock adjustment request required' USING ERRCODE = '42501';
    END IF;

    actor_role := public.normalize_role(actor.role::text);
    actor_region := coalesce(actor.region_code, (SELECT s.region_code FROM public.sites s WHERE s.id = actor.site_id));

    IF actor_role NOT IN (
        'group_ceo', 'country_managing_director', 'country_operations_director',
        'country_supply_chain_director', 'regional_operations_manager', 'super_admin'
    )
    OR r.change_type <> 'stock_adjustment'
    OR (r.requested_by_employee_id IS NOT NULL AND actor.id = r.requested_by_employee_id)
    OR lower(btrim(coalesce(r.requested_by, ''))) IN (lower(btrim(coalesce(actor.name, ''))), actor.id::text)
    OR NOT public.is_site_in_my_authorized_scope(r.site_id, r.country_code)
    OR NOT public.is_country_in_my_authorized_scope(r.country_code)
    OR (actor_role = 'regional_operations_manager' AND (r.region_code IS NULL OR actor_region IS DISTINCT FROM r.region_code)) THEN
        RAISE EXCEPTION 'Independent scoped HQ or regional operations approval required' USING ERRCODE = '42501';
    END IF;

    IF EXISTS (SELECT 1 FROM private.inventory_adjustment_posts WHERE request_id = r.id) THEN
        PERFORM set_config('siifmart.stock_command', coalesce(prior_boundary_0, ''), true);
        PERFORM set_config('siifmart.inventory_adjustment', coalesce(prior_boundary_1, ''), true);
        RETURN jsonb_build_object('saved', true, 'requestId', r.id);
    END IF;

    IF r.status <> 'pending'
       OR r.adjustment_type NOT IN ('IN', 'OUT')
       OR r.adjustment_qty IS NULL
       OR r.adjustment_qty <= 0
       OR r.adjustment_qty::text IN ('NaN', 'Infinity', '-Infinity')
       OR round(r.adjustment_qty, 3) <> r.adjustment_qty
       OR length(btrim(coalesce(r.adjustment_reason, ''))) < 3 THEN
        RAISE EXCEPTION 'Valid stock adjustment quantity (up to 3 decimals) and evidence required';
    END IF;

    SELECT * INTO p
    FROM public.products
    WHERE id = r.product_id::uuid
      AND site_id::text = r.site_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Adjustment product is unavailable';
    END IF;

    IF r.status = 'pending' THEN
        UPDATE public.inventory_requests
        SET status = 'approved', approved_by = actor.name, approved_at = now()
        WHERE id = r.id;
    END IF;

    qty := CASE WHEN r.adjustment_type = 'IN' THEN r.adjustment_qty ELSE -r.adjustment_qty END;
    IF p.stock + qty < 0 THEN
        RAISE EXCEPTION 'Adjustment would make stock negative';
    END IF;

    INSERT INTO private.inventory_adjustment_posts(request_id, actor_id, product_id, quantity)
    VALUES (r.id, actor.id, p.id, qty);

    PERFORM set_config('siifmart.inventory_adjustment', r.id::text, true);
    PERFORM set_config('siifmart.stock_command', 'adjustment', true);

    UPDATE public.products
    SET stock = round(stock + qty, 3)
    WHERE id = p.id;

    INSERT INTO public.stock_movements(
        site_id, product_id, product_name, type, quantity,
        movement_date, performed_by, reason, batch_number
    ) VALUES (
        p.site_id, p.id, p.name, r.adjustment_type, r.adjustment_qty,
        now(), actor.id::text, 'Approved adjustment ' || r.id::text || ': ' || r.adjustment_reason, p.batch_number
    );

    PERFORM set_config('siifmart.stock_command', coalesce(prior_boundary_0, ''), true);
    PERFORM set_config('siifmart.inventory_adjustment', coalesce(prior_boundary_1, ''), true);

    RETURN jsonb_build_object('saved', true, 'requestId', r.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_inventory_stock_request(p_request uuid)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
    SELECT private.apply_inventory_stock_request(p_request);
$function$;

REVOKE ALL ON FUNCTION public.apply_inventory_stock_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_inventory_stock_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_product_delete_evidence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    country text;
BEGIN
    SELECT s.country INTO country FROM public.sites s WHERE s.id = OLD.site_id;
    IF auth.uid() IS NOT NULL AND NOT private.lifecycle_visible(OLD.site_id, country) THEN
        RAISE EXCEPTION 'Product is outside your authorized facility or country' USING ERRCODE = '42501';
    END IF;
    IF coalesce(OLD.stock, 0) <> 0 THEN
        RAISE EXCEPTION 'A product with stock cannot be deleted' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.stock_movements WHERE product_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.sale_items WHERE product_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.po_items WHERE product_id = OLD.id)
       OR EXISTS (
           SELECT 1 FROM public.inventory_requests
           WHERE product_id = OLD.id::text
             AND id::text IS DISTINCT FROM current_setting('siifmart.inventory_delete_request', true)
             AND change_type <> 'delete'
       )
       OR EXISTS (SELECT 1 FROM public.product_price_history WHERE product_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.barcode_approvals WHERE product_id = OLD.id)
       OR EXISTS (
           SELECT 1 FROM public.wms_jobs job, jsonb_array_elements(coalesce(job.line_items, '[]'::jsonb)) item
           WHERE (job.site_id = OLD.site_id OR job.source_site_id = OLD.site_id OR job.dest_site_id = OLD.site_id)
             AND (item->>'productId' = OLD.id::text OR item->>'product_id' = OLD.id::text OR item->>'id' = OLD.id::text)
       ) THEN
        RAISE EXCEPTION 'Product history must be retained; deletion cannot remove operational evidence' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION private.apply_inventory_delete_request(p_request uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    prior_delete_req text := current_setting('siifmart.inventory_delete_request', true);
    r public.inventory_requests%ROWTYPE;
    actor public.employees%ROWTYPE;
    actor_role text;
    actor_region text;
BEGIN
    SELECT * INTO actor
    FROM public.employees
    WHERE id = (SELECT auth.uid())
      AND lower(coalesce(status, 'active')) = 'active';

    SELECT * INTO r
    FROM public.inventory_requests
    WHERE id = p_request
    FOR UPDATE;

    IF actor.id IS NULL OR r.id IS NULL OR r.change_type <> 'delete' OR r.status <> 'pending' OR r.product_id IS NULL THEN
        RAISE EXCEPTION 'Pending inventory product deletion request and active employee required' USING ERRCODE = '42501';
    END IF;

    actor_role := public.normalize_role(actor.role::text);
    actor_region := coalesce(actor.region_code, (SELECT s.region_code FROM public.sites s WHERE s.id = actor.site_id));

    IF actor_role NOT IN (
        'group_ceo', 'country_managing_director', 'country_operations_director',
        'country_supply_chain_director', 'regional_operations_manager', 'super_admin'
    )
    OR (actor_role = 'regional_operations_manager' AND (r.region_code IS NULL OR actor_region IS DISTINCT FROM r.region_code))
    OR (r.requested_by_employee_id IS NOT NULL AND actor.id = r.requested_by_employee_id)
    OR lower(btrim(coalesce(r.requested_by, ''))) IN (lower(btrim(coalesce(actor.name, ''))), actor.id::text)
    OR NOT public.is_site_in_my_authorized_scope(r.site_id, r.country_code)
    OR NOT public.is_country_in_my_authorized_scope(r.country_code) THEN
        RAISE EXCEPTION 'Independent scoped HQ or regional operations approval required for product deletion' USING ERRCODE = '42501';
    END IF;

    PERFORM set_config('siifmart.inventory_delete_request', r.id::text, true);

    DELETE FROM public.products WHERE id = r.product_id::uuid;
    IF NOT FOUND THEN
        PERFORM set_config('siifmart.inventory_delete_request', coalesce(prior_delete_req, ''), true);
        RAISE EXCEPTION 'Target product not found for deletion';
    END IF;

    UPDATE public.inventory_requests
    SET status = 'approved', approved_by = actor.name, approved_at = now()
    WHERE id = r.id;

    PERFORM set_config('siifmart.inventory_delete_request', coalesce(prior_delete_req, ''), true);

    RETURN jsonb_build_object('deleted', true, 'requestId', r.id, 'productId', r.product_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_inventory_delete_request(p_request uuid)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
    SELECT private.apply_inventory_delete_request(p_request);
$function$;

REVOKE ALL ON FUNCTION public.apply_inventory_delete_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_inventory_delete_request(uuid) TO authenticated;
