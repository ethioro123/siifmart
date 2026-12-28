BEGIN;

CREATE TABLE private.pick_adjustment_batches (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES public.wms_jobs(id),
  actor_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('return', 'amend')),
  reason text NOT NULL,
  lines jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE private.pick_adjustment_requests (
  batch_id uuid NOT NULL REFERENCES private.pick_adjustment_batches(id),
  line_index integer NOT NULL,
  request_id uuid NOT NULL UNIQUE REFERENCES public.inventory_requests(id),
  PRIMARY KEY (batch_id, line_index)
);

CREATE INDEX pick_adjustment_batches_job ON private.pick_adjustment_batches(job_id);

ALTER TABLE private.pick_adjustment_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.pick_adjustment_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pick_adjustment_batches, private.pick_adjustment_requests FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.submit_pick_adjustment_requests(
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
  picked numeric;
  already_returned numeric;
  requested_in numeric;
  delta numeric;
  saved_request_id uuid;
  saved_request_ids uuid[] := '{}';
  actor_role text;
  supervisor boolean;
  reason text := btrim(p_reason);
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND lower(status) = 'active';
  SELECT * INTO job FROM public.wms_jobs WHERE id = p_job FOR UPDATE;
  actor_role := public.normalize_role(actor.role);
  supervisor := actor_role IN (
    'group_ceo','country_managing_director','regional_operations_manager','country_operations_director',
    'warehouse_manager','store_manager','inventory_manager','regional_supply_chain_manager',
    'assistant_store_manager','shift_supervisor','dispatch_supervisor','country_commercial_director','country_supply_chain_director'
  );

  IF actor.id IS NULL OR job.id IS NULL OR job.type <> 'PICK' OR job.status <> 'Completed'
    OR public.is_site_in_my_authorized_scope(job.site_id::text, job.country_code) IS NOT TRUE
    OR public.is_country_in_my_authorized_scope(job.country_code) IS NOT TRUE
    OR (p_kind = 'amend' AND supervisor IS NOT TRUE)
    OR (p_kind = 'return' AND supervisor IS NOT TRUE AND
      (actor.site_id IS DISTINCT FROM job.site_id OR job.completed_by IS DISTINCT FROM actor.id::text))
  THEN RAISE EXCEPTION 'Authorized completed pick required' USING ERRCODE = '42501'; END IF;

  IF p_batch IS NULL OR p_kind IS NULL OR p_kind NOT IN ('return', 'amend')
    OR reason IS NULL OR length(reason) NOT BETWEEN 4 AND 1200 OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Valid pick correction details required'; END IF;
  IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Submit between one and 25 pick lines'; END IF;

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
      OR jsonb_typeof(line->'pickedQty') IS DISTINCT FROM 'number'
    THEN RAISE EXCEPTION 'Valid recorded line and quantity required'; END IF;
    line_indices := array_append(line_indices, pick_line_index);
    picked := (line->>'pickedQty')::numeric;
    already_returned := coalesce(nullif(line->>'returnedQty', '')::numeric, 0);
    IF picked < 0 OR already_returned < 0 THEN RAISE EXCEPTION 'Recorded pick quantity needs reconciliation'; END IF;

    SELECT * INTO product FROM public.products
      WHERE id::text = line->>'productId' AND site_id = job.site_id AND sku = line->>'sku';
    IF product.id IS NULL THEN RAISE EXCEPTION 'Recorded pick product is unavailable at this facility'; END IF;

    SELECT coalesce(sum(r.adjustment_qty) FILTER (WHERE r.adjustment_type = 'IN'), 0)
    INTO requested_in
    FROM private.pick_adjustment_requests a
    JOIN private.pick_adjustment_batches b ON b.id = a.batch_id
    JOIN public.inventory_requests r ON r.id = a.request_id
    WHERE b.job_id = job.id AND a.line_index = pick_line_index AND r.status IN ('pending', 'approved');

    IF p_kind = 'return' THEN
      IF picked <= 0 OR entered <= 0 OR entered > picked - already_returned - requested_in
      THEN RAISE EXCEPTION 'Return exceeds the recorded picked quantity available for return'; END IF;
      delta := -entered;
    ELSE
      IF EXISTS (
        SELECT 1 FROM private.pick_adjustment_requests a
        JOIN private.pick_adjustment_batches b ON b.id = a.batch_id
        JOIN public.inventory_requests r ON r.id = a.request_id
        WHERE b.job_id = job.id AND b.kind = 'amend' AND a.line_index = pick_line_index AND r.status IN ('pending', 'approved')
      ) THEN RAISE EXCEPTION 'A correction for this pick line is already recorded'; END IF;
      delta := entered - picked;
      IF delta = 0 OR (-delta > 0 AND -delta > picked - already_returned - requested_in)
      THEN RAISE EXCEPTION 'Correction must differ from the saved count and respect existing returns'; END IF;
    END IF;

    saved_request_id := gen_random_uuid();
    INSERT INTO public.inventory_requests(
      id, site_id, country_code, region_code, product_id, product_name, product_sku,
      change_type, requested_by, requested_by_employee_id, requested_at, status,
      adjustment_type, adjustment_qty, adjustment_reason
    )
    SELECT saved_request_id, job.site_id::text, job.country_code, site.region_code, product.id::text, product.name, product.sku,
      'stock_adjustment', actor.name, actor.id, now(), 'pending',
      CASE WHEN delta < 0 THEN 'IN' ELSE 'OUT' END, abs(delta),
      format('Pick %s %s line %s (%s): recorded %s, submitted %s. %s',
        p_kind, coalesce(job.job_number, job.id::text), pick_line_index + 1, product.sku, picked, entered,
        concat_ws(' · ', reason, nullif(left(btrim(entry->>'reason'), 120), ''), nullif(left(btrim(entry->>'condition'), 80), '')))
    FROM public.sites site WHERE site.id = job.site_id;
    INSERT INTO private.pick_adjustment_requests VALUES (p_batch, pick_line_index, saved_request_id);
    saved_request_ids := array_append(saved_request_ids, saved_request_id);
  END LOOP;

  RETURN jsonb_build_object('saved', true, 'requestIds', to_jsonb(saved_request_ids));
END;
$$;

CREATE FUNCTION public.submit_pick_adjustment_requests(
  p_batch uuid, p_job uuid, p_kind text, p_reason text, p_lines jsonb
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.submit_pick_adjustment_requests(p_batch, p_job, p_kind, p_reason, p_lines);
$$;

REVOKE ALL ON FUNCTION private.submit_pick_adjustment_requests(uuid,uuid,text,text,jsonb),
  public.submit_pick_adjustment_requests(uuid,uuid,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.submit_pick_adjustment_requests(uuid,uuid,text,text,jsonb),
  public.submit_pick_adjustment_requests(uuid,uuid,text,text,jsonb) TO authenticated;

COMMIT;
