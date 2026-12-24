-- Movement sync 2/5: Job assignment, workloads, release-to-picking, maintenance, catalog creation, and PO review RPCs.
-- Preserves live approve_purchase_order, clear_purchase_order_finance, guard_expense_review, and aa_trusted_product_stock_write.

CREATE OR REPLACE FUNCTION private.guard_assignment_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF nullif(NEW.assigned_to, '') IS NULL OR NEW.status IN ('Completed','Cancelled','Deleted') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to AND NEW.site_id = OLD.site_id
       AND NEW.country_code = OLD.country_code AND OLD.status NOT IN ('Completed','Cancelled','Deleted') THEN
      RETURN NEW;
    END IF;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('assignment-capacity:' || NEW.country_code || ':' || NEW.site_id::text || ':' || NEW.assigned_to, 0));
  IF (SELECT count(*) FROM public.wms_jobs WHERE assigned_to = NEW.assigned_to AND site_id = NEW.site_id
      AND country_code = NEW.country_code AND status NOT IN ('Completed','Cancelled','Deleted') AND id <> NEW.id) >= 100 THEN
    RAISE EXCEPTION 'This employee already has 100 active jobs. Complete or unassign a job before assigning another.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.guard_assignment_capacity() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_guard_assignment_capacity ON public.wms_jobs;
CREATE TRIGGER zz_guard_assignment_capacity BEFORE INSERT OR UPDATE ON public.wms_jobs
FOR EACH ROW EXECUTE FUNCTION private.guard_assignment_capacity();

CREATE OR REPLACE FUNCTION public.assign_wms_job(p_job_id uuid, p_employee_id uuid, p_source text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.wms_jobs%ROWTYPE; e record; a public.job_assignments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to assign jobs' USING ERRCODE = '42501'; END IF;
  SELECT * INTO j FROM public.wms_jobs WHERE id = p_job_id FOR UPDATE;
  SELECT id, name, site_id, status INTO e FROM public.employees WHERE id = p_employee_id AND lower(status) = 'active';
  IF j.id IS NULL OR e.id IS NULL OR e.site_id IS DISTINCT FROM j.site_id
     OR NOT public.is_site_in_my_authorized_scope(j.site_id::text, j.country_code) THEN
    RAISE EXCEPTION 'Select an active employee at the authorized facility' USING ERRCODE = '42501';
  END IF;
  IF j.status IN ('Completed','Cancelled','Deleted') THEN RAISE EXCEPTION 'Only active jobs can be assigned'; END IF;
  IF nullif(j.assigned_to, '') IS NOT NULL AND j.assigned_to <> e.id::text THEN RAISE EXCEPTION 'Unassign the current employee first'; END IF;
  UPDATE public.wms_jobs
  SET assigned_to = e.id::text, status = 'In-Progress',
      assigned_by = coalesce(nullif(left(p_source, 200), ''), public.get_my_employee_id()::text)
  WHERE id = j.id RETURNING * INTO j;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assignment was not saved' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM public.job_assignments WHERE job_id = j.id AND employee_id = e.id
    AND status IN ('Assigned','Accepted','In-Progress','Paused') ORDER BY assigned_at DESC LIMIT 1;
  IF a.id IS NULL THEN
    INSERT INTO public.job_assignments(job_id, employee_id, employee_name, status)
    VALUES (j.id, e.id, e.name, 'Assigned') RETURNING * INTO a;
  END IF;
  RETURN jsonb_build_object('job', to_jsonb(j), 'assignment', to_jsonb(a));
END; $$;
REVOKE ALL ON FUNCTION public.assign_wms_job(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_wms_job(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.assignment_workloads(p_site_id uuid, p_country_code text, p_employee_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tz text; day_start timestamptz; day_end timestamptz; result jsonb;
BEGIN
  IF auth.uid() IS NULL OR cardinality(p_employee_ids) > 100 OR cardinality(p_employee_ids) IS NULL
     OR NOT public.is_site_in_my_authorized_scope(p_site_id::text, p_country_code)
     OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id = p_site_id AND upper(country) = upper(p_country_code)) THEN
    RAISE EXCEPTION 'Workload is outside the authorized facility' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(nullif(country_configs->upper(p_country_code)->>'timezone', ''), nullif(timezone, ''), 'UTC') INTO tz
  FROM public.system_config WHERE id = '00000000-0000-0000-0000-000000000001';
  tz := coalesce(tz, 'UTC');
  day_start := date_trunc('day', now() AT TIME ZONE tz) AT TIME ZONE tz;
  day_end := (date_trunc('day', now() AT TIME ZONE tz) + interval '1 day') AT TIME ZONE tz;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'employeeId', e.id,
    'active', (SELECT count(*) FROM public.wms_jobs j WHERE j.site_id = p_site_id AND j.country_code = p_country_code
      AND j.assigned_to = e.id::text AND j.status NOT IN ('Completed','Cancelled','Deleted')),
    'completedToday', (SELECT count(*) FROM public.wms_jobs j WHERE j.site_id = p_site_id AND j.country_code = p_country_code
      AND coalesce(nullif(j.completed_by, ''), j.assigned_to) = e.id::text AND j.status = 'Completed'
      AND j.completed_at >= day_start AND j.completed_at < day_end)
  )), '[]'::jsonb) INTO result
  FROM public.employees e WHERE e.id = ANY(p_employee_ids) AND e.site_id = p_site_id;
  RETURN jsonb_build_object('workers', result, 'timezone', tz, 'day', to_char(now() AT TIME ZONE tz, 'YYYY-MM-DD'));
END; $$;
CREATE OR REPLACE FUNCTION public.assignment_workloads(p_site_id uuid, p_country_code text, p_employee_ids uuid[]) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.assignment_workloads(p_site_id, p_country_code, p_employee_ids); $$;
REVOKE ALL ON FUNCTION private.assignment_workloads(uuid, text, uuid[]), public.assignment_workloads(uuid, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.assignment_workloads(uuid, text, uuid[]), public.assignment_workloads(uuid, text, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.assign_warehouse_job_atomic(p_job uuid, p_employee uuid, p_minutes integer DEFAULT 15) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.wms_jobs%ROWTYPE; e record; a public.job_assignments%ROWTYPE;
BEGIN
  SELECT * INTO j FROM public.wms_jobs WHERE id = p_job FOR UPDATE;
  SELECT id, name, role, site_id, status INTO e FROM public.employees WHERE id = p_employee AND lower(status) = 'active';
  IF auth.uid() IS NULL OR j.id IS NULL OR e.id IS NULL OR NOT public.is_manager()
     OR j.status NOT IN ('Pending','In-Progress') OR NOT public.is_site_in_my_authorized_scope(j.site_id::text, j.country_code)
     OR e.site_id IS DISTINCT FROM j.site_id OR (nullif(j.assigned_to, '') IS NOT NULL AND j.assigned_to <> e.id::text) THEN
    RAISE EXCEPTION 'Scoped manager and available facility worker required' USING ERRCODE = '42501';
  END IF;
  IF (j.type IN ('DRIVER','DELIVERY','DISPATCH') AND e.role <> 'driver')
     OR (j.type NOT IN ('DRIVER','DELIVERY','DISPATCH') AND e.role NOT IN (
       'picker','packer','receiver','receiving_operator','putaway_operator','replenishment_operator',
       'inventory_controller','stock_counter','dispatch_operator','returns_operator','fleet_mechanic',
       'inventory_specialist','forklift_operator','stock_clerk','inbound_qc_inspector','returns_clerk','driver'
     )) THEN
    RAISE EXCEPTION 'Worker is not eligible for this job';
  END IF;
  SELECT * INTO a FROM public.job_assignments WHERE job_id = j.id AND employee_id = e.id AND status <> 'Cancelled' ORDER BY created_at DESC LIMIT 1;
  UPDATE public.wms_jobs SET assigned_to = e.id::text, status = 'In-Progress', assigned_by = (SELECT name FROM public.employees WHERE id = auth.uid())
  WHERE id = j.id RETURNING * INTO j;
  IF a.id IS NULL THEN
    INSERT INTO public.job_assignments(job_id, employee_id, employee_name, status, estimated_duration)
    VALUES (j.id, e.id, e.name, 'Assigned', greatest(1, least(coalesce(p_minutes, 15), 10080))) RETURNING * INTO a;
  END IF;
  RETURN jsonb_build_object('job', to_jsonb(j), 'assignment', to_jsonb(a));
END; $$;
REVOKE ALL ON FUNCTION public.assign_warehouse_job_atomic(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_warehouse_job_atomic(uuid, uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.release_sale_to_picking(p_sale uuid, p_source uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sale public.sales%ROWTYPE; source public.sites%ROWTYPE; dest public.sites%ROWTYPE; j public.wms_jobs%ROWTYPE; lines jsonb;
BEGIN
  SELECT * INTO sale FROM public.sales WHERE id = p_sale FOR UPDATE;
  SELECT * INTO source FROM public.sites WHERE id = p_source AND type IN ('Warehouse','Distribution Center');
  SELECT * INTO dest FROM public.sites WHERE id = sale.site_id;
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.employees WHERE id = auth.uid() AND lower(status) = 'active'
       AND public.normalize_role(role) IN ('group_ceo','country_managing_director','country_operations_director','country_supply_chain_director','regional_operations_manager','regional_supply_chain_manager','warehouse_manager'))
     OR sale.id IS NULL OR source.id IS NULL OR dest.country IS DISTINCT FROM source.country OR sale.country_code IS DISTINCT FROM source.country
     OR NOT public.is_site_in_my_authorized_scope(source.id::text, source.country)
     OR NOT (public.is_site_in_my_authorized_scope(dest.id::text, dest.country) OR (source.region_code IS NOT NULL AND source.region_code = dest.region_code)) THEN
    RAISE EXCEPTION 'Scoped warehouse release authority required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO j FROM public.wms_jobs WHERE order_ref = sale.id::text AND type = 'PICK' AND status NOT IN ('Cancelled','Deleted') ORDER BY created_at LIMIT 1;
  IF sale.release_status = 'RELEASED' AND j.id IS NOT NULL THEN RETURN jsonb_build_object('saved', true, 'jobId', j.id, 'saleId', sale.id); END IF;
  IF sale.release_status IS DISTINCT FROM 'PENDING' OR sale.fulfillment_status = 'Delivered' OR sale.status <> 'Completed' OR j.id IS NOT NULL THEN
    RAISE EXCEPTION 'Unreleased pending fulfillment order required';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('productId', p.id, 'sku', p.sku, 'name', si.product_name, 'expectedQty', si.quantity, 'pickedQty', 0, 'status', 'Pending')) INTO lines
  FROM public.sale_items si JOIN public.products p ON p.id = si.product_id AND p.site_id = sale.site_id WHERE si.sale_id = sale.id;
  IF lines IS NULL OR jsonb_array_length(lines) <> (SELECT count(*) FROM public.sale_items WHERE sale_id = sale.id) THEN
    RAISE EXCEPTION 'Complete country catalog identities required';
  END IF;
  INSERT INTO public.wms_jobs(site_id, source_site_id, dest_site_id, country_code, type, status, priority, items_count, line_items, order_ref, job_number, location)
  VALUES (source.id, source.id, dest.id, source.country, 'PICK', 'Pending', 'High', jsonb_array_length(lines), lines, sale.id::text, upper(left(replace(gen_random_uuid()::text, '-', ''), 8)), '')
  RETURNING * INTO j;
  UPDATE public.sales SET release_status = 'RELEASED', fulfillment_status = 'Picking' WHERE id = sale.id;
  RETURN jsonb_build_object('saved', true, 'jobId', j.id, 'saleId', sale.id);
END; $$;
CREATE OR REPLACE FUNCTION public.release_sale_to_picking(p_sale uuid, p_source uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.release_sale_to_picking(p_sale, p_source); $$;
REVOKE ALL ON FUNCTION private.release_sale_to_picking(uuid, uuid), public.release_sale_to_picking(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.release_sale_to_picking(uuid, uuid), public.release_sale_to_picking(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.maintain_fulfillment_jobs(p_site uuid, p_country text, p_action text, p_job uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; job public.wms_jobs%ROWTYPE; changed integer := 0;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND lower(status) = 'active';
  IF actor.id IS NULL OR actor.role NOT IN ('group_ceo','country_managing_director','country_operations_director','regional_operations_manager','warehouse_manager','store_manager','inventory_manager')
     OR NOT public.is_site_in_my_authorized_scope(p_site::text, p_country) OR NOT public.is_country_in_my_authorized_scope(p_country) THEN
    RAISE EXCEPTION 'Authorized site supervisor required' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'reconcile' THEN
    UPDATE public.job_assignments a SET status = 'Completed', completed_at = coalesce(j.completed_at, now())
    FROM public.wms_jobs j
    WHERE a.job_id = j.id AND j.site_id = p_site AND j.country_code = p_country AND j.status = 'Completed' AND a.status IN ('Assigned','Accepted','In-Progress');
    GET DIAGNOSTICS changed = ROW_COUNT;
  ELSIF p_action IN ('reset','cancel') THEN
    SELECT * INTO job FROM public.wms_jobs WHERE id = p_job AND site_id = p_site AND country_code = p_country FOR UPDATE;
    IF job.id IS NULL OR job.status <> 'Pending'
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(job.line_items, '[]')) l WHERE coalesce(l->>'status', 'Pending') <> 'Pending' OR coalesce((l->>'pickedQty')::numeric, 0) <> 0 OR coalesce((l->>'packedQty')::numeric, 0) <> 0)
       OR EXISTS (SELECT 1 FROM public.stock_movements WHERE reason LIKE 'Putaway job ' || job.id::text || ' line %') THEN
      RAISE EXCEPTION 'Only unstarted pending jobs can be reset or cancelled; preserve physical work for supervisor review';
    END IF;
    UPDATE public.job_assignments SET status = 'Cancelled', completed_at = now() WHERE job_id = job.id AND status IN ('Assigned','Accepted','In-Progress');
    UPDATE public.wms_jobs SET status = CASE WHEN p_action = 'reset' THEN 'Pending' ELSE 'Cancelled' END, assigned_to = NULL WHERE id = job.id;
    changed := 1;
  ELSE
    RAISE EXCEPTION 'Unsupported maintenance action';
  END IF;
  INSERT INTO public.system_logs(action, module, user_name, employee_id, site_id, country_code, entity_type, entity_id, details)
  VALUES ('FULFILLMENT_MAINTENANCE', 'Fulfillment', actor.name, actor.id::text, p_site::text, p_country, 'wms_job', p_job::text, jsonb_build_object('action', p_action, 'changed', changed)::text);
  RETURN jsonb_build_object('saved', true, 'changed', changed);
END; $$;
CREATE OR REPLACE FUNCTION public.maintain_fulfillment_jobs(p_site uuid, p_country text, p_action text, p_job uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.maintain_fulfillment_jobs(p_site, p_country, p_action, p_job); $$;
REVOKE ALL ON FUNCTION private.maintain_fulfillment_jobs(uuid, text, text, uuid), public.maintain_fulfillment_jobs(uuid, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.maintain_fulfillment_jobs(uuid, text, text, uuid), public.maintain_fulfillment_jobs(uuid, text, text, uuid) TO authenticated;

CREATE TABLE IF NOT EXISTS private.catalog_creation_posts (
  request_id uuid PRIMARY KEY REFERENCES public.inventory_requests(id),
  product_id uuid UNIQUE NOT NULL REFERENCES public.products(id),
  putaway_job_id uuid REFERENCES public.wms_jobs(id)
);
ALTER TABLE private.catalog_creation_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.catalog_creation_posts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.apply_inventory_catalog_request(p_request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.inventory_requests%ROWTYPE; actor public.employees%ROWTYPE; product uuid := gen_random_uuid(); job uuid; proposal jsonb; price numeric; cost numeric; qty numeric;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND lower(coalesce(status, 'active')) = 'active';
  SELECT * INTO r FROM public.inventory_requests WHERE id = p_request FOR UPDATE;
  IF actor.id IS NULL OR r.id IS NULL OR actor.role NOT IN ('group_ceo','country_managing_director','country_operations_director','country_supply_chain_director')
     OR r.change_type <> 'create' OR r.requested_by_employee_id IS NULL OR actor.id = r.requested_by_employee_id
     OR NOT public.is_site_in_my_authorized_scope(r.site_id, r.country_code) OR NOT public.is_country_in_my_authorized_scope(r.country_code) THEN
    RAISE EXCEPTION 'Independent scoped HQ catalog approval required' USING ERRCODE = '42501';
  END IF;
  SELECT product_id INTO product FROM private.catalog_creation_posts WHERE request_id = r.id;
  IF FOUND THEN RETURN product; END IF;
  product := gen_random_uuid();
  IF r.status NOT IN ('pending','approved') OR jsonb_typeof(r.proposed_changes) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Pending catalog proposal required';
  END IF;
  proposal := r.proposed_changes;
  price := (proposal->>'price')::numeric;
  cost := coalesce(nullif(proposal->>'costPrice', '')::numeric, 0);
  qty := coalesce(r.adjustment_qty, 0);
  IF length(btrim(coalesce(proposal->>'name', ''))) < 2 OR length(btrim(coalesce(proposal->>'sku', ''))) < 2
     OR price IS NULL OR price <= 0 OR price::text IN ('NaN','Infinity','-Infinity') OR price <> round(price)
     OR cost < 0 OR cost::text IN ('NaN','Infinity','-Infinity') OR cost <> round(cost)
     OR qty < 0 OR qty::text IN ('NaN','Infinity','-Infinity') OR qty <> trunc(qty) THEN
    RAISE EXCEPTION 'Valid whole-number commercial details and physical quantity required';
  END IF;
  PERFORM set_config('siifmart.stock_command', 'catalog', true);
  INSERT INTO public.products(id, site_id, name, sku, price, cost_price, stock, status, approval_status, approved_by, approved_at, unit, pack_quantity, brand, description, image, location)
  VALUES (product, r.site_id::uuid, btrim(proposal->>'name'), btrim(proposal->>'sku'), price, cost, 0, 'active', 'approved', actor.name, now(),
    coalesce(nullif(proposal->>'unit', ''), 'Units'), greatest(coalesce(nullif(proposal->>'packQuantity', '')::numeric, 1), 1),
    proposal->>'brand', proposal->>'description', proposal->>'image', 'On Order');
  IF qty > 0 THEN
    INSERT INTO public.wms_jobs(site_id, country_code, type, status, priority, items_count, order_ref, line_items, location)
    VALUES (r.site_id::uuid, r.country_code, 'PUTAWAY', 'Pending', 'Normal', 1, 'CATALOG-' || r.id::text,
      jsonb_build_array(jsonb_build_object('productId', product, 'sku', proposal->>'sku', 'name', proposal->>'name', 'expectedQty', qty, 'pickedQty', 0, 'status', 'Pending')),
      'Receiving Dock') RETURNING id INTO job;
  END IF;
  INSERT INTO private.catalog_creation_posts(request_id, product_id, putaway_job_id) VALUES (r.id, product, job);
  UPDATE public.inventory_requests SET status = 'approved', product_id = product::text, approved_by = actor.name, approved_at = now() WHERE id = r.id;
  RETURN product;
END; $$;
CREATE OR REPLACE FUNCTION public.apply_inventory_catalog_request(p_request uuid) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.apply_inventory_catalog_request(p_request); $$;
REVOKE ALL ON FUNCTION private.apply_inventory_catalog_request(uuid), public.apply_inventory_catalog_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.apply_inventory_catalog_request(uuid), public.apply_inventory_catalog_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.recommend_purchase_order_country_md(p_po_id uuid, p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_po public.purchase_orders%ROWTYPE; v_actor public.employees%ROWTYPE; v_actor_country text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR nullif(btrim(p_notes), '') IS NULL THEN
    RAISE EXCEPTION 'Authenticated Country Managing Director and recommendation notes required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_actor FROM public.employees
  WHERE id = (SELECT auth.uid()) AND role IN ('country_managing_director','super_admin') AND lower(coalesce(status, 'active')) = 'active';
  IF v_actor.id IS NULL THEN
    RAISE EXCEPTION 'Country Managing Director role required for country recommendation' USING ERRCODE = '42501';
  END IF;
  SELECT upper(s.country) INTO v_actor_country FROM public.sites s WHERE s.id = v_actor.site_id;
  SELECT * INTO v_po FROM public.purchase_orders WHERE id = p_po_id FOR UPDATE;
  IF v_po.id IS NULL OR v_po.status NOT IN ('Draft','Pending') THEN
    RAISE EXCEPTION 'Open purchase order required for Country MD recommendation' USING ERRCODE = '23514';
  END IF;
  IF v_actor.role <> 'super_admin' AND v_actor_country IS DISTINCT FROM upper(v_po.country_code) THEN
    RAISE EXCEPTION 'Country Managing Director cannot recommend orders outside their country' USING ERRCODE = '42501';
  END IF;
  IF lower(btrim(coalesce(v_po.created_by, ''))) IN (lower(btrim(v_actor.name)), v_actor.id::text)
     OR lower(btrim(coalesce(v_po.requested_by, ''))) IN (lower(btrim(v_actor.name)), v_actor.id::text) THEN
    RAISE EXCEPTION 'PO creator or requester cannot recommend their own order' USING ERRCODE = '42501';
  END IF;
  UPDATE public.purchase_orders
  SET country_md_recommended_by_employee_id = v_actor.id, country_md_recommended_at = now(),
      country_md_recommendation_notes = btrim(p_notes), updated_at = now()
  WHERE id = p_po_id;
  INSERT INTO public.system_logs(user_name, action, module, details, site_id, country_code, entity_type, entity_id, performed_by)
  VALUES (v_actor.name, 'PURCHASE_ORDER_COUNTRY_MD_RECOMMENDED', 'Procurement',
    jsonb_build_object('po_id', p_po_id, 'amount', v_po.total_amount, 'currency', v_po.currency, 'notes', btrim(p_notes))::text,
    v_po.site_id::text, v_po.country_code, 'purchase_orders', p_po_id::text, v_actor.id::text);
  RETURN jsonb_build_object('po_id', p_po_id, 'recommended_at', now(), 'recommended_by', v_actor.name);
END; $$;
REVOKE ALL ON FUNCTION public.recommend_purchase_order_country_md(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recommend_purchase_order_country_md(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_po_finance_review_queue(p_country text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH eligible AS MATERIALIZED (
    SELECT po.id, po.po_number, po.supplier_name, po.total_amount, po.currency,
           po.status, po.created_by, po.requested_by, po.created_at,
           r.code AS region_code, coalesce(r.autonomous_po_limit, 10000000.00) AS regional_limit,
           coalesce(cgl.po_country_limit, 100000000.00) AS country_limit
    FROM public.purchase_orders po
    JOIN public.sites s ON s.id = po.site_id
    JOIN public.regions r ON r.code = coalesce(po.region_code, s.region_code) AND upper(r.country) = upper(po.country_code)
    LEFT JOIN public.country_governance_limits cgl ON upper(cgl.country_code) = upper(po.country_code)
    WHERE po.country_code = upper(p_country) AND po.status IN ('Draft','Pending') AND lower(r.status) = 'active'
      AND po.total_amount > coalesce(r.autonomous_po_limit, 10000000.00)
      AND NOT (po.finance_cleared_at IS NOT NULL
        AND po.finance_cleared_amount IS NOT DISTINCT FROM po.total_amount
        AND po.finance_cleared_supplier_id IS NOT DISTINCT FROM po.supplier_id
        AND po.finance_cleared_currency IS NOT DISTINCT FROM po.currency
        AND po.finance_cleared_payment_terms IS NOT DISTINCT FROM po.payment_terms)
      AND (upper(p_country) = public.get_my_country_code_strict()
        OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = (SELECT auth.uid())
          AND e.role IN ('group_cfo','group_ceo','super_admin') AND lower(coalesce(e.status, 'active')) = 'active'))
      AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = (SELECT auth.uid())
        AND e.role IN ('country_finance_director','head_of_finance','group_cfo','super_admin') AND lower(coalesce(e.status, 'active')) = 'active')
  ), page AS (
    SELECT * FROM eligible ORDER BY created_at, id
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
    OFFSET greatest(coalesce(p_offset, 0), 0)
  )
  SELECT jsonb_build_object(
    'data', coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY created_at, id) FROM page), '[]'::jsonb),
    'count', (SELECT count(*) FROM eligible)
  );
$$;
REVOKE ALL ON FUNCTION public.get_po_finance_review_queue(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_po_finance_review_queue(text, integer, integer) TO authenticated;
