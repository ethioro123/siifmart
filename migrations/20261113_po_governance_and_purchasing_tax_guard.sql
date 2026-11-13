-- Batch 1: PO Origin/Self-Approval Governance + Server-Side Purchasing Tax Control
-- Aligns save_purchase_order_document, guard_procurement_order_decision, and guard_purchase_order_approval_policy
-- across staging and production so PO origin/creator/requester cannot be spoofed, group_ceo cannot self-approve,
-- operational & CFO/HOP roles align with 3-tier delegated limits, and purchasing tax is zeroed when disabled.

CREATE OR REPLACE FUNCTION public.save_purchase_order_document(
    p_id uuid,
    p_header jsonb,
    p_items jsonb,
    p_create boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    po public.purchase_orders%ROWTYPE;
    v_actor public.employees%ROWTYPE;
    v_actor_identity text;
    v_country_code text;
    v_tax_on_purchasing boolean := false;
    v_init_status text;
    v_orig_status text;
    v_orig_requested_by text;
    v_submitted_tax numeric := 0;
    l jsonb;
    line public.po_items%ROWTYPE;
    allowed jsonb;
BEGIN
    IF (SELECT auth.uid()) IS NULL OR jsonb_typeof(p_header) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Authenticated purchase document required' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_actor
    FROM public.employees
    WHERE id = (SELECT auth.uid())
      AND lower(coalesce(status, 'active')) = 'active';
    IF v_actor.id IS NULL THEN
        RAISE EXCEPTION 'Active employee required for purchase order document save' USING ERRCODE = '42501';
    END IF;

    v_actor_identity := coalesce(nullif(btrim(v_actor.name), ''), (SELECT auth.uid())::text);

    SELECT coalesce(jsonb_object_agg(key, value), '{}')
    INTO allowed
    FROM jsonb_each(p_header)
    WHERE key = ANY(ARRAY[
        'po_number', 'site_id', 'supplier_id', 'supplier_name', 'order_date', 'status',
        'total_amount', 'items_count', 'expected_delivery', 'shipping_cost', 'tax_amount',
        'notes', 'payment_terms', 'incoterms', 'destination', 'discount', 'temp_req',
        'shelf_life', 'dock_slot', 'requested_by', 'created_by', 'priority', 'currency',
        'country_code', 'region_code', 'requires_hq_approval', 'purchase_requisition_id'
    ]);

    IF p_create THEN
        v_country_code := upper(coalesce(
            nullif(btrim(allowed->>'country_code'), ''),
            CASE
                WHEN coalesce(allowed->>'site_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN (SELECT upper(s.country) FROM public.sites s WHERE s.id = (allowed->>'site_id')::uuid)
                ELSE NULL
            END,
            'ET'
        ));

        SELECT coalesce(
            (sc.country_configs -> v_country_code ->> 'taxOnPurchasing')::boolean,
            CASE
                WHEN upper(coalesce(sc.currency, 'ETB')) = CASE WHEN v_country_code = 'KE' THEN 'KES' ELSE 'ETB' END
                THEN coalesce(sc.tax_on_purchasing, false)
                ELSE false
            END,
            false
        )
        INTO v_tax_on_purchasing
        FROM public.system_config sc
        LIMIT 1;

        v_init_status := CASE
            WHEN coalesce(allowed->>'status', 'Draft') IN ('Draft', 'Pending') THEN coalesce(allowed->>'status', 'Draft')
            ELSE 'Draft'
        END;

        allowed := jsonb_build_object(
            'created_at', now(),
            'updated_at', now(),
            'order_date', current_date,
            'status', 'Draft',
            'currency', CASE WHEN v_country_code = 'KE' THEN 'KES' ELSE 'ETB' END,
            'country_code', v_country_code
        ) || allowed || jsonb_build_object(
            'id', p_id,
            'created_by', v_actor_identity,
            'requested_by', v_actor_identity,
            'status', v_init_status
        );

        IF NOT coalesce(v_tax_on_purchasing, false) THEN
            v_submitted_tax := coalesce((allowed->>'tax_amount')::numeric, 0);
            allowed := allowed || jsonb_build_object(
                'tax_amount', 0,
                'total_amount', greatest(0, coalesce((allowed->>'total_amount')::numeric, 0) - greatest(0, v_submitted_tax))
            );
        END IF;

        INSERT INTO public.purchase_orders
        SELECT (jsonb_populate_record(NULL::public.purchase_orders, allowed)).*
        RETURNING * INTO po;
    ELSE
        SELECT * INTO po FROM public.purchase_orders WHERE id = p_id FOR UPDATE;
        IF po.id IS NULL THEN
            RAISE EXCEPTION 'Purchase order unavailable';
        END IF;
        IF po.status NOT IN ('Draft', 'Pending') THEN
            RAISE EXCEPTION 'Only Draft or Pending purchase orders can be modified through document save' USING ERRCODE = '42501';
        END IF;

        v_orig_status := po.status;
        v_orig_requested_by := po.requested_by;
        v_country_code := upper(coalesce(po.country_code, 'ET'));

        SELECT coalesce(
            (sc.country_configs -> v_country_code ->> 'taxOnPurchasing')::boolean,
            CASE
                WHEN upper(coalesce(sc.currency, 'ETB')) = CASE WHEN v_country_code = 'KE' THEN 'KES' ELSE 'ETB' END
                THEN coalesce(sc.tax_on_purchasing, false)
                ELSE false
            END,
            false
        )
        INTO v_tax_on_purchasing
        FROM public.system_config sc
        LIMIT 1;

        IF p_items IS NOT NULL THEN
            DELETE FROM public.po_items WHERE po_id = po.id;
        END IF;

        -- Preserve immutable origin/requester and enforce Draft/Pending/Cancelled boundary + tax setting
        allowed := allowed - ARRAY['id', 'site_id', 'country_code', 'region_code', 'created_by', 'requested_by'];
        po := jsonb_populate_record(po, allowed);
        po.status := CASE
            WHEN po.status IN ('Draft', 'Pending', 'Cancelled') THEN po.status
            ELSE v_orig_status
        END;
        po.requested_by := v_orig_requested_by;

        IF NOT coalesce(v_tax_on_purchasing, false) THEN
            v_submitted_tax := coalesce(po.tax_amount, 0);
            po.tax_amount := 0;
            IF v_submitted_tax > 0 THEN
                po.total_amount := greatest(0, coalesce(po.total_amount, 0) - v_submitted_tax);
            END IF;
        END IF;

        UPDATE public.purchase_orders SET
            supplier_id = po.supplier_id,
            supplier_name = po.supplier_name,
            order_date = po.order_date,
            status = po.status,
            total_amount = po.total_amount,
            items_count = po.items_count,
            expected_delivery = po.expected_delivery,
            shipping_cost = po.shipping_cost,
            tax_amount = po.tax_amount,
            notes = po.notes,
            payment_terms = po.payment_terms,
            incoterms = po.incoterms,
            destination = po.destination,
            discount = po.discount,
            temp_req = po.temp_req,
            shelf_life = po.shelf_life,
            dock_slot = po.dock_slot,
            requested_by = v_orig_requested_by,
            priority = po.priority,
            currency = po.currency,
            requires_hq_approval = po.requires_hq_approval,
            updated_at = now()
        WHERE id = p_id
        RETURNING * INTO po;
    END IF;

    IF p_items IS NOT NULL THEN
        IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 500 THEN
            RAISE EXCEPTION 'Purchase order requires 1 to 500 lines';
        END IF;
        FOR l IN SELECT value FROM jsonb_array_elements(p_items) LOOP
            SELECT coalesce(jsonb_object_agg(key, value), '{}')
            INTO allowed
            FROM jsonb_each(l)
            WHERE key = ANY(ARRAY[
                'product_id', 'product_name', 'sku', 'quantity', 'unit_cost', 'total_cost',
                'retail_price', 'image', 'brand', 'size', 'unit', 'category', 'identity_type',
                'pack_quantity', 'case_size', 'package_type', 'description', 'min_stock',
                'max_stock', 'custom_attributes'
            ]);
            line := jsonb_populate_record(
                NULL::public.po_items,
                jsonb_build_object('received_qty', 0, 'pack_quantity', 1, 'created_at', now())
                || allowed
                || jsonb_build_object('id', gen_random_uuid(), 'po_id', po.id)
            );
            INSERT INTO public.po_items SELECT line.*;
        END LOOP;
    END IF;

    RETURN jsonb_build_object('id', po.id, 'po_number', po.po_number);
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_procurement_order_decision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    actor public.employees%ROWTYPE;
    actor_role text;
    actor_country text;
    actor_region text;
    order_region text;
    region_country text;
    region_status text;
    regional_limit numeric := 10000000;
    country_limit numeric := 100000000;
BEGIN
    IF (SELECT auth.role()) = 'service_role' THEN RETURN NEW; END IF;
    SELECT * INTO actor FROM public.employees
      WHERE id = (SELECT auth.uid()) AND COALESCE(lower(status), 'active') = 'active';
    IF actor.id IS NULL THEN RAISE EXCEPTION 'Active employee required'; END IF;
    actor_role := public.normalize_role(actor.role::text);

    IF (NEW.site_id, NEW.country_code, NEW.region_code, NEW.created_by, NEW.requested_by)
        IS DISTINCT FROM (OLD.site_id, OLD.country_code, OLD.region_code, OLD.created_by, OLD.requested_by) THEN
        RAISE EXCEPTION 'Purchase order origin cannot be changed';
    END IF;

    IF OLD.status = 'Draft' AND NEW.status = 'Cancelled'
       AND (to_jsonb(NEW) - 'status' - 'updated_at') = (to_jsonb(OLD) - 'status' - 'updated_at')
       AND EXISTS (
           SELECT 1 FROM public.record_lifecycle_requests r
           WHERE r.id::text = current_setting('siifmart.lifecycle_request', true)
             AND r.kind = 'purchase_order' AND r.target_id = NEW.id AND r.status = 'Applied'
             AND r.requested_by = actor.id AND r.reviewed_by = actor.id
             AND r.applied_at = transaction_timestamp()
             AND r.decision_reason = 'Unsubmitted draft discarded by its preparer'
       ) THEN
        RETURN NEW;
    END IF;

    IF actor_role IN ('buyer', 'demand_planner', 'replenishment_planner')
       AND (OLD.status NOT IN ('Draft', 'Pending') OR NEW.status NOT IN ('Draft', 'Pending')) THEN
        RAISE EXCEPTION 'Buying and planning staff may prepare draft purchase orders only';
    END IF;

    IF (NEW.approved_by, NEW.approved_at, NEW.rejected_by, NEW.rejected_at,
        NEW.approver_role, NEW.approver_employee_id, NEW.hq_approved_by, NEW.hq_approved_at)
        IS DISTINCT FROM
       (OLD.approved_by, OLD.approved_at, OLD.rejected_by, OLD.rejected_at,
        OLD.approver_role, OLD.approver_employee_id, OLD.hq_approved_by, OLD.hq_approved_at)
       OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('Approved', 'Rejected')) THEN

        IF actor_role IN ('regional_operations_manager', 'country_operations_director') THEN
            IF NEW.status <> 'Approved' OR OLD.status NOT IN ('Draft', 'Pending')
               OR NEW.approver_employee_id IS DISTINCT FROM actor.id::text
               OR NEW.approver_role IS DISTINCT FROM actor.role
               OR nullif(btrim(NEW.approval_reason_code), '') IS NULL THEN
                RAISE EXCEPTION 'Operations decisions require a verified PO approval';
            END IF;
            SELECT upper(s.country), coalesce(actor.region_code, s.region_code)
              INTO actor_country, actor_region FROM public.sites s WHERE s.id = actor.site_id;
            IF actor_country IS DISTINCT FROM upper(OLD.country_code) THEN
                RAISE EXCEPTION 'Approver is outside the PO country';
            END IF;
            order_region := coalesce(OLD.region_code,
                (SELECT s.region_code FROM public.sites s WHERE s.id = OLD.site_id));
            IF order_region IS NOT NULL THEN
                SELECT upper(r.country), lower(r.status), r.autonomous_po_limit
                  INTO region_country, region_status, regional_limit
                  FROM public.regions r WHERE r.code = order_region;
                IF NOT FOUND OR region_status <> 'active' OR regional_limit IS NULL OR regional_limit < 0
                   OR region_country IS DISTINCT FROM upper(OLD.country_code) THEN
                    RAISE EXCEPTION 'An active same-country regional PO limit is required';
                END IF;
            END IF;
            IF NEW.total_amount IS DISTINCT FROM OLD.total_amount OR OLD.total_amount IS NULL OR OLD.total_amount < 0
               OR (NEW.supplier_id, NEW.currency, NEW.payment_terms)
                  IS DISTINCT FROM (OLD.supplier_id, OLD.currency, OLD.payment_terms) THEN
                RAISE EXCEPTION 'Approval cannot change purchase order financial terms';
            END IF;
            IF actor_role = 'regional_operations_manager' AND
               (order_region IS NULL OR actor_region IS DISTINCT FROM order_region OR OLD.total_amount > regional_limit) THEN
                RAISE EXCEPTION 'Order exceeds your configured regional authority';
            END IF;
            SELECT coalesce(g.po_country_limit, 100000000) INTO country_limit
              FROM public.country_governance_limits g WHERE upper(g.country_code) = upper(OLD.country_code);
            IF OLD.total_amount > coalesce(country_limit, 100000000) THEN
                RAISE EXCEPTION 'Orders above the country limit require Group Executive sign-off';
            END IF;
            IF OLD.total_amount > regional_limit AND
               (OLD.finance_cleared_by_employee_id IS NULL OR OLD.finance_cleared_by_employee_id = actor.id
                OR OLD.finance_cleared_at IS NULL
                OR OLD.finance_cleared_amount IS DISTINCT FROM OLD.total_amount
                OR OLD.finance_cleared_supplier_id IS DISTINCT FROM OLD.supplier_id
                OR OLD.finance_cleared_currency IS DISTINCT FROM OLD.currency
                OR OLD.finance_cleared_payment_terms IS DISTINCT FROM OLD.payment_terms) THEN
                RAISE EXCEPTION 'Current independent finance clearance is required';
            END IF;
        END IF;

        IF actor_role NOT IN (
            'group_ceo', 'group_cfo', 'head_of_procurement',
            'country_managing_director', 'country_operations_director',
            'country_commercial_director', 'regional_operations_manager',
            'regional_procurement_manager', 'super_admin'
        ) THEN
            RAISE EXCEPTION 'Purchase order decision requires an authorized procurement lead or executive';
        END IF;

        -- Zero-Trust Dual Control: NO role (including group_ceo) may approve/decide their own PO
        IF lower(trim(COALESCE(OLD.created_by, ''))) IN (lower(trim(actor.name)), actor.id::text)
           OR lower(trim(COALESCE(OLD.requested_by, ''))) IN (lower(trim(actor.name)), actor.id::text) THEN
            RAISE EXCEPTION 'Purchase order creator cannot decide their own order';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_purchase_order_approval_policy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor public.employees%ROWTYPE;
    v_actor_role text;
    v_actor_country text;
    v_actor_region text;
    v_region_code text;
    v_region_country text;
    v_reg_limit numeric := 10000000.00;
    v_country_limit numeric := 100000000.00;
    v_region_status text;
    v_is_clearance_change boolean;
    v_is_recommendation_change boolean;
    v_is_approval boolean;
BEGIN
    v_is_clearance_change :=
        (NEW.finance_cleared_by_employee_id, NEW.finance_cleared_at, NEW.finance_clearance_reason,
         NEW.finance_cleared_amount, NEW.finance_cleared_supplier_id, NEW.finance_cleared_currency,
         NEW.finance_cleared_payment_terms) IS DISTINCT FROM
        (OLD.finance_cleared_by_employee_id, OLD.finance_cleared_at, OLD.finance_clearance_reason,
         OLD.finance_cleared_amount, OLD.finance_cleared_supplier_id, OLD.finance_cleared_currency,
         OLD.finance_cleared_payment_terms);

    v_is_recommendation_change :=
        (NEW.country_md_recommended_by_employee_id, NEW.country_md_recommended_at, NEW.country_md_recommendation_notes) IS DISTINCT FROM
        (OLD.country_md_recommended_by_employee_id, OLD.country_md_recommended_at, OLD.country_md_recommendation_notes);

    v_is_approval := NEW.status = 'Approved' AND OLD.status IS DISTINCT FROM 'Approved';
    IF NOT v_is_clearance_change AND NOT v_is_recommendation_change AND NOT v_is_approval THEN
        RETURN NEW;
    END IF;

    IF (SELECT auth.role()) = 'service_role' THEN RETURN NEW; END IF;

    SELECT * INTO v_actor FROM public.employees
      WHERE id = (SELECT auth.uid()) AND lower(coalesce(status, 'active')) = 'active';
    IF v_actor.id IS NULL THEN
        RAISE EXCEPTION 'Active employee required for PO decision' USING ERRCODE = '42501';
    END IF;
    v_actor_role := public.normalize_role(v_actor.role::text);

    SELECT upper(s.country), coalesce(v_actor.region_code, s.region_code)
      INTO v_actor_country, v_actor_region FROM public.sites s WHERE s.id = v_actor.site_id;

    v_region_code := coalesce(NEW.region_code, (SELECT s.region_code FROM public.sites s WHERE s.id = NEW.site_id));
    IF v_region_code IS NOT NULL THEN
        SELECT upper(r.country), coalesce(r.autonomous_po_limit, 10000000.00), lower(r.status)
          INTO v_region_country, v_reg_limit, v_region_status FROM public.regions r WHERE r.code = v_region_code;
        IF NOT FOUND OR v_reg_limit IS NULL OR v_reg_limit < 0 OR v_region_status <> 'active' THEN
            RAISE EXCEPTION 'An active region with a configured PO limit is required' USING ERRCODE = '23514';
        END IF;
        IF v_region_country IS DISTINCT FROM upper(NEW.country_code) THEN
            RAISE EXCEPTION 'PO country does not match the configured region' USING ERRCODE = '42501';
        END IF;
    ELSE
        v_reg_limit := 10000000.00;
    END IF;

    SELECT coalesce(cgl.po_country_limit, 100000000.00) INTO v_country_limit
      FROM public.country_governance_limits cgl WHERE upper(cgl.country_code) = upper(NEW.country_code);
    IF v_country_limit IS NULL THEN v_country_limit := 100000000.00; END IF;

    IF lower(btrim(coalesce(OLD.created_by, ''))) IN (lower(btrim(v_actor.name)), v_actor.id::text)
       OR lower(btrim(coalesce(OLD.requested_by, ''))) IN (lower(btrim(v_actor.name)), v_actor.id::text)
       OR lower(btrim(coalesce(NEW.created_by, ''))) IN (lower(btrim(v_actor.name)), v_actor.id::text)
       OR lower(btrim(coalesce(NEW.requested_by, ''))) IN (lower(btrim(v_actor.name)), v_actor.id::text) THEN
        RAISE EXCEPTION 'PO creator or requester cannot act on their own order' USING ERRCODE = '42501';
    END IF;

    IF v_is_clearance_change THEN
        IF current_setting('siifmart.po_finance_clearance', true) IS DISTINCT FROM 'yes'
           OR v_actor_role NOT IN ('country_finance_director', 'head_of_finance', 'group_cfo', 'super_admin')
           OR (v_actor_role NOT IN ('group_cfo', 'super_admin') AND v_actor_country IS DISTINCT FROM upper(NEW.country_code))
           OR NEW.status NOT IN ('Draft', 'Pending') OR NEW.total_amount <= v_reg_limit
           OR v_actor.id IS DISTINCT FROM NEW.finance_cleared_by_employee_id OR NEW.finance_cleared_at IS NULL
           OR nullif(btrim(NEW.finance_clearance_reason), '') IS NULL
           OR NEW.finance_cleared_amount IS DISTINCT FROM NEW.total_amount
           OR NEW.finance_cleared_supplier_id IS DISTINCT FROM NEW.supplier_id
           OR NEW.finance_cleared_currency IS DISTINCT FROM NEW.currency
           OR NEW.finance_cleared_payment_terms IS DISTINCT FROM NEW.payment_terms THEN
            RAISE EXCEPTION 'Finance clearance requires an independent finance director and unchanged PO terms' USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_is_recommendation_change THEN
        IF v_actor_role NOT IN ('country_managing_director', 'super_admin')
           OR (v_actor_role <> 'super_admin' AND v_actor_country IS DISTINCT FROM upper(NEW.country_code))
           OR NEW.total_amount <= v_country_limit THEN
            RAISE EXCEPTION 'Country MD recommendation requires Country Managing Director role and PO above 100M' USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_is_approval THEN
        IF v_actor_role NOT IN (
            'regional_procurement_manager', 'regional_operations_manager',
            'country_operations_director', 'country_commercial_director',
            'country_managing_director', 'head_of_procurement',
            'group_cfo', 'group_ceo', 'super_admin'
        ) THEN
            RAISE EXCEPTION 'Final PO approval requires an authorized procurement lead or executive' USING ERRCODE = '42501';
        END IF;
        IF v_actor_role NOT IN ('group_ceo', 'group_cfo', 'super_admin') AND v_actor_country IS DISTINCT FROM upper(NEW.country_code) THEN
            RAISE EXCEPTION 'PO approver is outside the order country' USING ERRCODE = '42501';
        END IF;

        IF NEW.total_amount <= v_reg_limit THEN
            IF v_actor_role IN ('regional_procurement_manager', 'regional_operations_manager')
               AND (v_region_code IS NULL OR v_actor_region IS DISTINCT FROM v_region_code) THEN
                RAISE EXCEPTION 'PO is outside your assigned region' USING ERRCODE = '42501';
            END IF;
        END IF;

        IF NEW.total_amount > v_reg_limit AND NEW.total_amount <= v_country_limit THEN
            IF v_actor_role IN ('regional_procurement_manager', 'regional_operations_manager') THEN
                RAISE EXCEPTION 'PO exceeds your configured regional procurement authority (10M)' USING ERRCODE = '42501';
            END IF;
            IF NEW.finance_cleared_by_employee_id IS NULL OR NEW.finance_cleared_by_employee_id = v_actor.id
               OR NEW.finance_cleared_at IS NULL OR NEW.finance_cleared_amount IS DISTINCT FROM NEW.total_amount
               OR NEW.finance_cleared_supplier_id IS DISTINCT FROM NEW.supplier_id
               OR NEW.finance_cleared_currency IS DISTINCT FROM NEW.currency
               OR NEW.finance_cleared_payment_terms IS DISTINCT FROM NEW.payment_terms THEN
                RAISE EXCEPTION 'PO between 10M and 100M requires current Country Finance clearance' USING ERRCODE = '42501';
            END IF;
        END IF;

        IF NEW.total_amount > v_country_limit THEN
            IF v_actor_role NOT IN ('group_cfo', 'group_ceo', 'super_admin') THEN
                RAISE EXCEPTION 'PO above 100M requires Group Executive (Group CFO/CEO) sign-off' USING ERRCODE = '42501';
            END IF;
            IF NEW.country_md_recommended_at IS NULL AND v_actor_role <> 'super_admin' THEN
                RAISE EXCEPTION 'PO above 100M requires Country Managing Director recommendation' USING ERRCODE = '42501';
            END IF;
            IF NEW.finance_cleared_by_employee_id IS NULL OR NEW.finance_cleared_at IS NULL
               OR NEW.finance_cleared_amount IS DISTINCT FROM NEW.total_amount
               OR NEW.finance_cleared_supplier_id IS DISTINCT FROM NEW.supplier_id
               OR NEW.finance_cleared_currency IS DISTINCT FROM NEW.currency
               OR NEW.finance_cleared_payment_terms IS DISTINCT FROM NEW.payment_terms THEN
                RAISE EXCEPTION 'PO above 100M requires Group Finance clearance' USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;
