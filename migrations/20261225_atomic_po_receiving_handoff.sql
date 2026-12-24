-- Save the server-owned sourcing default and queue approved receipts in the same transaction.
CREATE OR REPLACE FUNCTION public.save_purchase_order_document(p_id uuid, p_header jsonb, p_items jsonb, p_create boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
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
            'sourcing_release_status', 'not_required',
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

CREATE FUNCTION private.ensure_po_receive_job(p_po public.purchase_orders) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM public.wms_jobs j
  WHERE j.site_id=p_po.site_id AND j.country_code=p_po.country_code AND j.type='RECEIVE'
   AND j.order_ref IN (p_po.id::text,p_po.po_number) AND j.status NOT IN ('Completed','Cancelled','Deleted')
 ) THEN
  INSERT INTO public.wms_jobs(site_id,country_code,type,status,priority,items_count,order_ref,location,line_items)
  VALUES(p_po.site_id,p_po.country_code,'RECEIVE','Pending',
   CASE WHEN p_po.priority='Urgent' THEN 'Critical' ELSE 'Normal' END,
   coalesce(p_po.items_count,0),p_po.id::text,'INBOUND_DOCK','[]'::jsonb);
 END IF;
END $$;
REVOKE ALL ON FUNCTION private.ensure_po_receive_job(public.purchase_orders) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.queue_approved_po_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM private.ensure_po_receive_job(NEW);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.queue_approved_po_receipt() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER queue_approved_po_receipt AFTER UPDATE OF status ON public.purchase_orders
 FOR EACH ROW WHEN (NEW.status='Approved' AND OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION private.queue_approved_po_receipt();
