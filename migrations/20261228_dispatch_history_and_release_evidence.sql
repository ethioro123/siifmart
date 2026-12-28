BEGIN;

ALTER TABLE public.wms_jobs ADD COLUMN released_by text;

CREATE FUNCTION private.stamp_dispatch_release() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.released_by IS NOT NULL THEN
      RAISE EXCEPTION 'Shipment creation cannot set release attribution' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.transfer_status IN ('Packed','Staged','Ready') AND NEW.transfer_status IN ('Shipped','In-Transit') THEN
    actor := public.get_my_employee_id();
    IF auth.uid() IS NULL OR actor IS NULL THEN
      RAISE EXCEPTION 'An authenticated dispatcher is required for release' USING ERRCODE = '42501';
    END IF;
    NEW.released_by := actor::text;
    NEW.shipped_at := clock_timestamp();
  ELSIF NEW.released_by IS DISTINCT FROM OLD.released_by OR NEW.shipped_at IS DISTINCT FROM OLD.shipped_at THEN
    RAISE EXCEPTION 'Recorded shipment release evidence cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.stamp_dispatch_release() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER zz_stamp_dispatch_release BEFORE UPDATE ON public.wms_jobs
  FOR EACH ROW WHEN (OLD.type IN ('DISPATCH','DRIVER')) EXECUTE FUNCTION private.stamp_dispatch_release();

CREATE TRIGGER zz_guard_dispatch_release_insert BEFORE INSERT ON public.wms_jobs
  FOR EACH ROW WHEN (NEW.type IN ('DISPATCH','DRIVER')) EXECUTE FUNCTION private.stamp_dispatch_release();

CREATE FUNCTION public.dispatch_history_summary(
  p_site uuid, p_country text, p_employee text DEFAULT NULL, p_page integer DEFAULT 0, p_limit integer DEFAULT 25
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH page AS (
    SELECT id, site_id, country_code, type, status, items_count, job_number, order_ref, notes,
      completed_by, completed_at, updated_at, source_site_id, dest_site_id, tracking_number, transfer_status,
      delivery_method, external_carrier_name, assigned_to, shipped_at, released_by, delivered_at, line_items,
      coalesce(completed_at, shipped_at, updated_at) event_at
    FROM public.wms_jobs
    WHERE auth.uid() IS NOT NULL AND coalesce(source_site_id,site_id) = p_site AND country_code = p_country
      AND public.is_site_in_my_authorized_scope(p_site::text, p_country)
      AND type IN ('DISPATCH','DRIVER')
      AND (status IN ('Completed','Cancelled') OR transfer_status IN ('Shipped','In-Transit','Delivered','Partially Delivered','Received'))
      AND (p_employee IS NULL OR completed_by = p_employee OR assigned_to = p_employee OR released_by = p_employee)
    ORDER BY event_at DESC NULLS LAST, id
    LIMIT greatest(1,least(25,p_limit)) OFFSET greatest(0,p_page)::bigint * 25
  )
  SELECT coalesce(jsonb_agg((to_jsonb(page) - 'line_items' - 'event_at') ||
         jsonb_build_object('product_search', products.search) ORDER BY page.event_at DESC NULLS LAST, page.id),'[]'::jsonb)
  FROM page CROSS JOIN LATERAL (
    SELECT coalesce(string_agg(concat_ws(' ', line->>'name', line->>'sku'), ' '), '') AS search
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(page.line_items) = 'array' THEN page.line_items ELSE '[]'::jsonb END) AS line
  ) products;
$$;
REVOKE ALL ON FUNCTION public.dispatch_history_summary(uuid,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dispatch_history_summary(uuid,text,text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.sync_shipment_workflow() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $dispatch_sync$
DECLARE
  origin uuid := COALESCE(NEW.source_site_id,NEW.site_id);
  phase text := NEW.transfer_status;
BEGIN
  IF NEW.type NOT IN ('DISPATCH','DRIVER','TRANSFER') OR
    (NEW.transfer_status IS NOT DISTINCT FROM OLD.transfer_status AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to
     AND NEW.delivery_method IS NOT DISTINCT FROM OLD.delivery_method
     AND NEW.external_carrier_name IS NOT DISTINCT FROM OLD.external_carrier_name) THEN RETURN NEW; END IF;
  IF NEW.type IN ('DISPATCH','DRIVER') THEN
    UPDATE public.wms_jobs p SET
      transfer_status = phase,
      status = CASE WHEN phase IN ('Delivered','Partially Delivered') THEN 'Pending' ELSE p.status END,
      assigned_to = NEW.assigned_to, delivery_method = NEW.delivery_method,
      external_carrier_name = NEW.external_carrier_name,
      shipped_at = COALESCE(NEW.shipped_at,p.shipped_at), delivered_at = COALESCE(NEW.delivered_at,p.delivered_at),
      has_discrepancy = COALESCE(p.has_discrepancy,false) OR COALESCE(NEW.has_discrepancy,false)
    WHERE p.type = 'TRANSFER' AND p.country_code = NEW.country_code
      AND COALESCE(p.source_site_id,p.site_id) = origin AND p.dest_site_id IS NOT DISTINCT FROM NEW.dest_site_id
      AND NULLIF(NEW.order_ref,'') IS NOT NULL AND (p.id::text = NEW.order_ref OR p.job_number = NEW.order_ref OR p.order_ref = NEW.order_ref)
      AND p.transfer_status IS DISTINCT FROM 'Received' AND p.status <> 'Cancelled';
    IF phase IN ('Shipped','In-Transit','Delivered','Partially Delivered') THEN
      UPDATE public.sales SET fulfillment_status = CASE WHEN phase = 'Delivered' THEN 'Delivered' ELSE 'Shipped' END
      WHERE id::text = NEW.order_ref AND site_id = origin AND country_code = NEW.country_code;
    END IF;
    INSERT INTO public.system_logs(action,module,entity_type,entity_id,performed_by,site_id,country_code,details)
    VALUES ('SHIPMENT_HANDOFF','Fulfillment','wms_job',NEW.id::text,auth.uid()::text,origin::text,NEW.country_code,
      jsonb_build_object('phase',phase,'previousPhase',OLD.transfer_status,'driverId',NEW.assigned_to,'releasedBy',NEW.released_by,'releasedAt',NEW.shipped_at,'receivingAccepted',false)::text);
  END IF;
  UPDATE public.transfers t SET
    transfer_status = phase,
    status = CASE WHEN NEW.type = 'TRANSFER' AND phase = 'Received' THEN 'Completed'
      WHEN phase = 'Cancelled' THEN 'Rejected'
      WHEN phase IN ('Shipped','In-Transit','Delivered','Partially Delivered') THEN 'In-Transit' ELSE t.status END,
    shipped_at = COALESCE(NEW.shipped_at,t.shipped_at), delivered_at = COALESCE(NEW.delivered_at,t.delivered_at),
    received_at = CASE WHEN NEW.type = 'TRANSFER' AND phase = 'Received' THEN NEW.received_at ELSE t.received_at END,
    received_by = CASE WHEN NEW.type = 'TRANSFER' AND phase = 'Received' THEN NEW.received_by ELSE t.received_by END,
    driver_id = (SELECT e.id FROM public.employees e WHERE e.id::text = NEW.assigned_to AND lower(e.role)='driver'),
    driver_type = lower(COALESCE(NEW.delivery_method,'Internal')),
    driver_name = CASE WHEN NEW.delivery_method = 'External' THEN NEW.external_carrier_name ELSE
      (SELECT e.name FROM public.employees e WHERE e.id::text = NEW.assigned_to AND lower(e.role)='driver') END,
    has_discrepancy = COALESCE(t.has_discrepancy,false) OR COALESCE(NEW.has_discrepancy,false)
  WHERE t.country_code = NEW.country_code AND t.source_site_id = origin AND t.dest_site_id IS NOT DISTINCT FROM NEW.dest_site_id
    AND (t.id::text = NEW.id::text OR (NULLIF(NEW.order_ref,'') IS NOT NULL AND (t.id::text = NEW.order_ref OR t.order_ref = NEW.order_ref)))
    AND t.transfer_status IS DISTINCT FROM 'Received' AND t.status <> 'Cancelled';
  RETURN NEW;
END;
$dispatch_sync$;

COMMIT;
