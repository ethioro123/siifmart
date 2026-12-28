BEGIN;

CREATE TABLE private.driver_incident_receipts (
  id uuid PRIMARY KEY REFERENCES public.employee_tasks(id) DEFERRABLE INITIALLY DEFERRED,
  actor_id uuid NOT NULL REFERENCES public.employees(id),
  shipment_id uuid REFERENCES public.wms_jobs(id),
  issue_type text NOT NULL,
  description text NOT NULL,
  routed boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.driver_incident_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.driver_incident_receipts FROM PUBLIC, anon, authenticated;

CREATE POLICY driver_incident_task_read_scope ON public.employee_tasks AS RESTRICTIVE
  FOR SELECT TO authenticated USING (
    task_type IS DISTINCT FROM 'DRIVER_INCIDENT'
    OR created_by = public.get_my_employee_id()::text
    OR assigned_to = public.get_my_employee_id()::text
    OR (
      public.is_site_in_my_authorized_scope(site_id,NULL) IS TRUE
      AND (public.is_manager() OR public.normalize_role(public.get_my_role()) IN
        ('dispatcher','dispatch_supervisor','fleet_maintenance_supervisor','regional_logistics_manager'))
    )
  );

CREATE FUNCTION private.submit_driver_incident(p_request uuid, p_job uuid, p_type text, p_description text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor public.employees%ROWTYPE;
  shipment public.wms_jobs%ROWTYPE;
  origin public.sites%ROWTYPE;
  previous private.driver_incident_receipts%ROWTYPE;
  recipient uuid;
  supervisor boolean;
  note text := btrim(p_description);
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id=public.get_my_employee_id() AND lower(status)='active';
  supervisor := public.normalize_role(actor.role) IN ('dispatcher','dispatch_supervisor','warehouse_manager',
    'fleet_maintenance_supervisor','regional_logistics_manager','regional_supply_chain_manager','regional_operations_manager',
    'country_supply_chain_director','country_operations_director','country_managing_director','group_ceo');
  IF auth.uid() IS NULL OR actor.id IS NULL OR (public.normalize_role(actor.role) <> 'driver' AND supervisor IS NOT TRUE)
  THEN RAISE EXCEPTION 'Active driver or dispatch authority required' USING ERRCODE='42501'; END IF;

  IF p_job IS NOT NULL THEN
    SELECT * INTO shipment FROM public.wms_jobs
      WHERE id=p_job AND type IN ('DISPATCH','DRIVER') AND delivery_method IS DISTINCT FROM 'External';
    IF shipment.id IS NULL OR
       (supervisor IS NOT TRUE AND shipment.assigned_to IS DISTINCT FROM actor.id::text)
    THEN RAISE EXCEPTION 'Assigned shipment required' USING ERRCODE='42501'; END IF;
  END IF;
  SELECT * INTO origin FROM public.sites WHERE id=coalesce(shipment.source_site_id,shipment.site_id,actor.site_id);
  IF origin.id IS NULL OR public.is_site_in_my_authorized_scope(origin.id::text,origin.country) IS NOT TRUE
    OR public.is_country_in_my_authorized_scope(origin.country) IS NOT TRUE
    OR (shipment.id IS NOT NULL AND shipment.country_code IS DISTINCT FROM origin.country)
  THEN RAISE EXCEPTION 'Authorized incident site required' USING ERRCODE='42501'; END IF;
  IF p_request IS NULL OR p_type IS NULL OR p_type NOT IN ('Traffic / Delay','Vehicle Issue','Customer Not Found','Security / Access','Package Damage','Other')
    OR note IS NULL OR length(note) NOT BETWEEN 1 AND 1500
  THEN RAISE EXCEPTION 'Valid incident details required'; END IF;

  SELECT id INTO recipient FROM public.employees WHERE site_id=origin.id AND lower(status)='active' AND id<>actor.id
    AND public.normalize_role(role) IN ('warehouse_manager','dispatch_supervisor','dispatcher','fleet_maintenance_supervisor',
      'regional_operations_manager','country_operations_director','country_managing_director','group_ceo')
    ORDER BY CASE WHEN public.normalize_role(role)='warehouse_manager' THEN 0 ELSE 1 END, id LIMIT 1;

  INSERT INTO private.driver_incident_receipts(id,actor_id,shipment_id,issue_type,description,routed)
    VALUES(p_request,actor.id,p_job,p_type,note,recipient IS NOT NULL) ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT previous FROM private.driver_incident_receipts WHERE id=p_request;
    IF (previous.actor_id,previous.shipment_id,previous.issue_type,previous.description)
       IS DISTINCT FROM (actor.id,p_job,p_type,note)
    THEN RAISE EXCEPTION 'Incident retry differs from the saved report'; END IF;
    RETURN jsonb_build_object('id',previous.id,'routed',previous.routed);
  END IF;

  INSERT INTO public.employee_tasks(id,title,description,assigned_to,created_by,status,priority,due_date,site_id,region_code,task_type)
    VALUES(p_request,'INCIDENT: '||p_type,
      concat_ws(E'\n',note,CASE WHEN shipment.id IS NOT NULL THEN 'Shipment '||coalesce(shipment.job_number,shipment.id::text) END),
      coalesce(recipient::text,''),actor.id::text,'Pending','High',current_date,origin.id::text,origin.region_code,'DRIVER_INCIDENT');
  RETURN jsonb_build_object('id',p_request,'routed',recipient IS NOT NULL);
END;
$$;

CREATE FUNCTION public.submit_driver_incident(p_request uuid, p_job uuid, p_type text, p_description text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.submit_driver_incident(p_request,p_job,p_type,p_description);
$$;
REVOKE ALL ON FUNCTION private.submit_driver_incident(uuid,uuid,text,text),
  public.submit_driver_incident(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.submit_driver_incident(uuid,uuid,text,text),
  public.submit_driver_incident(uuid,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.submit_pick_adjustment_requests(
  p_batch uuid, p_job uuid, p_kind text, p_reason text, p_lines jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor public.employees%ROWTYPE;
  job public.wms_jobs%ROWTYPE;
  product public.products%ROWTYPE;
  previous private.pick_adjustment_batches%ROWTYPE;
  entry jsonb;
  line jsonb;
  pick_line_index integer;
  line_indices integer[] := '{}';
  entered numeric;
  recorded numeric;
  quantity_field text;
  origin uuid;
  shipment boolean;
  already_returned numeric;
  requested_in numeric;
  delta numeric;
  saved_request_id uuid;
  saved_request_ids uuid[] := '{}';
  actor_role text;
  supervisor boolean;
  reason text := btrim(p_reason);
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = public.get_my_employee_id() AND lower(status) = 'active';
  SELECT * INTO job FROM public.wms_jobs WHERE id = p_job FOR UPDATE;
  actor_role := public.normalize_role(actor.role);
  supervisor := actor_role IN (
    'group_ceo','country_managing_director','regional_operations_manager','country_operations_director',
    'warehouse_manager','store_manager','inventory_manager','regional_supply_chain_manager',
    'assistant_store_manager','shift_supervisor','dispatch_supervisor','country_commercial_director','country_supply_chain_director'
  );

  shipment := job.type IN ('DISPATCH','DRIVER');
  origin := CASE WHEN shipment THEN coalesce(job.source_site_id,job.site_id) ELSE job.site_id END;

  IF auth.uid() IS NULL OR actor.id IS NULL OR job.id IS NULL OR job.type NOT IN ('PICK','PACK','DISPATCH','DRIVER') OR job.status <> 'Completed'
    OR (shipment AND (job.transfer_status IS DISTINCT FROM 'Partially Delivered' OR job.delivery_method = 'External'
      OR p_kind IS DISTINCT FROM 'return' OR job.completed_at IS NULL OR job.completed_by IS NULL
      OR (supervisor IS NOT TRUE AND (actor_role IS DISTINCT FROM 'driver' OR job.assigned_to IS DISTINCT FROM actor.id::text))))
    OR (job.type = 'PACK' AND p_kind IS DISTINCT FROM 'return')
    OR public.is_site_in_my_authorized_scope(origin::text, job.country_code) IS NOT TRUE
    OR public.is_country_in_my_authorized_scope(job.country_code) IS NOT TRUE
    OR (p_kind = 'amend' AND supervisor IS NOT TRUE)
    OR (p_kind = 'return' AND supervisor IS NOT TRUE AND
      (actor.site_id IS DISTINCT FROM origin OR (NOT shipment AND job.completed_by IS DISTINCT FROM actor.id::text)))
  THEN RAISE EXCEPTION 'Authorized completed warehouse job required' USING ERRCODE = '42501'; END IF;

  IF p_batch IS NULL OR p_kind IS NULL OR p_kind NOT IN ('return', 'amend')
    OR reason IS NULL OR length(reason) NOT BETWEEN 4 AND 1200 OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Valid pick correction details required'; END IF;
  IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Submit between one and 25 pick lines'; END IF;

  quantity_field := CASE WHEN shipment THEN 'undeliveredQty' WHEN job.type = 'PACK' THEN 'packedQty' ELSE 'pickedQty' END;
  IF nullif(job.order_ref, '') IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'stock-return:' || job.country_code || ':' || origin::text || ':' || job.order_ref, 0));
  END IF;

  INSERT INTO private.pick_adjustment_batches(id, job_id, actor_id, kind, reason, lines)
    VALUES(p_batch, job.id, actor.id, p_kind, reason, p_lines) ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT previous FROM private.pick_adjustment_batches WHERE id = p_batch;
    IF (previous.job_id, previous.actor_id, previous.kind, previous.reason, previous.lines)
       IS DISTINCT FROM (job.id, actor.id, p_kind, reason, p_lines)
    THEN RAISE EXCEPTION 'Pick request retry differs from the saved request'; END IF;
    SELECT array_agg(r.request_id ORDER BY r.line_index) INTO saved_request_ids
      FROM private.pick_adjustment_requests r WHERE r.batch_id = p_batch;
    RETURN jsonb_build_object('saved', true, 'requestIds', to_jsonb(saved_request_ids));
  END IF;

  FOR entry IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    IF jsonb_typeof(entry->'index') IS DISTINCT FROM 'number' OR (entry->>'index') !~ '^[0-9]{1,6}$'
      OR jsonb_typeof(entry->'quantity') IS DISTINCT FROM 'number'
    THEN RAISE EXCEPTION 'Valid recorded line and quantity required'; END IF;
    pick_line_index := (entry->>'index')::integer;
    entered := (entry->>'quantity')::numeric;
    line := job.line_items->pick_line_index;
    IF line IS NULL OR pick_line_index = ANY(line_indices) OR entered < 0 OR entered >= 1000000000
      OR jsonb_typeof(line->quantity_field) IS DISTINCT FROM 'number'
    THEN RAISE EXCEPTION 'Valid recorded line and quantity required'; END IF;
    line_indices := array_append(line_indices, pick_line_index);
    recorded := (line->>quantity_field)::numeric;
    already_returned := coalesce(nullif(line->>'returnedQty', '')::numeric, 0);
    IF recorded < 0 OR already_returned < 0 THEN RAISE EXCEPTION 'Recorded quantity needs reconciliation'; END IF;

    SELECT * INTO product FROM public.products
      WHERE id::text = line->>'productId' AND site_id = origin AND sku = line->>'sku';
    IF product.id IS NULL THEN RAISE EXCEPTION 'Recorded pick product is unavailable at this facility'; END IF;

    SELECT coalesce(sum(r.adjustment_qty) FILTER (WHERE r.adjustment_type = 'IN'), 0)
    INTO requested_in
    FROM private.pick_adjustment_requests a
    JOIN private.pick_adjustment_batches b ON b.id = a.batch_id
    JOIN public.inventory_requests r ON r.id = a.request_id
    WHERE b.job_id = job.id AND a.line_index = pick_line_index AND r.status IN ('pending', 'approved');

    IF p_kind = 'return' THEN
      IF nullif(job.order_ref, '') IS NOT NULL AND EXISTS (
        SELECT 1 FROM private.pick_adjustment_requests a
        JOIN private.pick_adjustment_batches b ON b.id = a.batch_id
        JOIN public.inventory_requests r ON r.id = a.request_id
        JOIN public.wms_jobs other_job ON other_job.id = b.job_id
        WHERE other_job.id <> job.id AND other_job.type IN ('PICK','PACK','DISPATCH','DRIVER')
          AND (shipment OR other_job.type <> job.type)
          AND coalesce(other_job.source_site_id,other_job.site_id) = origin AND other_job.country_code = job.country_code
          AND other_job.order_ref = job.order_ref AND b.kind = 'return'
          AND r.product_id = product.id::text AND r.status IN ('pending','approved')
      ) THEN RAISE EXCEPTION 'This product already has a return in the linked warehouse job'; END IF;
      IF recorded <= 0 OR entered <= 0 OR entered > recorded - already_returned - requested_in
      THEN RAISE EXCEPTION 'Return exceeds the saved quantity available for return'; END IF;
      delta := -entered;
    ELSE
      IF EXISTS (
        SELECT 1 FROM private.pick_adjustment_requests a
        JOIN private.pick_adjustment_batches b ON b.id = a.batch_id
        JOIN public.inventory_requests r ON r.id = a.request_id
        WHERE b.job_id = job.id AND b.kind = 'amend' AND a.line_index = pick_line_index AND r.status IN ('pending', 'approved')
      ) THEN RAISE EXCEPTION 'A correction for this pick line is already recorded'; END IF;
      delta := entered - recorded;
      IF delta = 0 OR (-delta > 0 AND -delta > recorded - already_returned - requested_in)
      THEN RAISE EXCEPTION 'Correction must differ from the saved count and respect existing returns'; END IF;
    END IF;

    saved_request_id := gen_random_uuid();
    INSERT INTO public.inventory_requests(
      id, site_id, country_code, region_code, product_id, product_name, product_sku,
      change_type, requested_by, requested_by_employee_id, requested_at, status,
      adjustment_type, adjustment_qty, adjustment_reason
    )
    SELECT saved_request_id, origin::text, job.country_code, site.region_code, product.id::text, product.name, product.sku,
      'stock_adjustment', actor.name, actor.id, now(), 'pending',
      CASE WHEN delta < 0 THEN 'IN' ELSE 'OUT' END, abs(delta),
      format('%s %s %s line %s (%s): recorded %s, submitted %s. %s',
        job.type, p_kind, coalesce(job.job_number, job.id::text), pick_line_index + 1, product.sku, recorded, entered,
        concat_ws(' · ', reason, nullif(left(btrim(entry->>'reason'), 120), ''), nullif(left(btrim(entry->>'condition'), 80), '')))
    FROM public.sites site WHERE site.id = origin;
    INSERT INTO private.pick_adjustment_requests VALUES (p_batch, pick_line_index, saved_request_id);
    saved_request_ids := array_append(saved_request_ids, saved_request_id);
  END LOOP;

  RETURN jsonb_build_object('saved', true, 'requestIds', to_jsonb(saved_request_ids));
END;
$$;

CREATE FUNCTION public.driver_history_summary(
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
      AND status='Completed' AND transfer_status IN ('Delivered','Partially Delivered','Received','Completed')
      AND delivery_method IS DISTINCT FROM 'External'
      AND (p_employee IS NULL OR completed_by = p_employee OR assigned_to = p_employee)
    ORDER BY event_at DESC NULLS LAST, id
    LIMIT greatest(1,least(25,p_limit)) OFFSET greatest(0,p_page)::bigint * 25
  )
  SELECT coalesce(jsonb_agg((to_jsonb(page) - 'line_items' - 'event_at') ||
         jsonb_build_object('product_search', products.search, 'has_undelivered', products.has_undelivered) ORDER BY page.event_at DESC NULLS LAST, page.id),'[]'::jsonb)
  FROM page CROSS JOIN LATERAL (
    SELECT coalesce(string_agg(concat_ws(' ', line->>'name', line->>'sku'), ' '), '') AS search,
      coalesce(bool_or(CASE WHEN jsonb_typeof(line->'undeliveredQty')='number' THEN (line->>'undeliveredQty')::numeric > 0 END),false) AS has_undelivered
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(page.line_items) = 'array' THEN page.line_items ELSE '[]'::jsonb END) AS line
  ) products;
$$;
REVOKE ALL ON FUNCTION public.driver_history_summary(uuid,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_history_summary(uuid,text,text,integer,integer) TO authenticated;

COMMIT;
