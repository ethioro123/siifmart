-- Movement sync 1/5: Floor pick/pack discrepancies, review timeline, and atomic pack handoff.
-- Sources: 20261027_independent_pack_verification, 20261027_pick_pack_discrepancies,
--          20261027_discrepancy_history_reviews, 20261027_atomic_pack_handoff.

CREATE OR REPLACE FUNCTION private.pack_picker_ids(p_site uuid, p_country text, p_order text) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(array_agg(DISTINCT actor), '{}'::text[]) FROM (
    SELECT nullif(p.completed_by, '') actor FROM public.wms_jobs p
    WHERE p.type = 'PICK' AND p.site_id = p_site AND p.country_code = p_country AND p.order_ref = p_order
    UNION
    SELECT nullif(p.assigned_to, '') FROM public.wms_jobs p
    WHERE p.type = 'PICK' AND p.site_id = p_site AND p.country_code = p_country AND p.order_ref = p_order
    UNION
    SELECT a.employee_id::text FROM public.job_assignments a JOIN public.wms_jobs p ON p.id = a.job_id
    WHERE p.type = 'PICK' AND p.site_id = p_site AND p.country_code = p_country AND p.order_ref = p_order
  ) pickers WHERE actor IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION private.pack_picker_ids(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.floor_discrepancies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.wms_jobs(id),
  item_index integer NOT NULL CHECK (item_index >= 0),
  stage text NOT NULL CHECK (stage IN ('PICK','PACK')),
  site_id uuid NOT NULL REFERENCES public.sites(id),
  country_code text NOT NULL,
  manifest jsonb NOT NULL,
  expected_qty numeric NOT NULL CHECK (expected_qty > 0),
  first_count numeric NOT NULL CHECK (first_count >= 0 AND first_count <= 1000000000),
  recount numeric NOT NULL CHECK (recount >= 0 AND recount <= 1000000000),
  reason text NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  reporter_id uuid NOT NULL REFERENCES public.employees(id),
  reporter_name text NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT now(),
  resolution text CHECK (resolution IN ('count_corrected','goods_recovered','excess_segregated','short_pick')),
  resolved_qty numeric,
  resolution_notes text,
  resolver_id uuid REFERENCES public.employees(id),
  resolver_name text,
  resolved_at timestamptz,
  CHECK (recount <> expected_qty),
  CHECK (resolver_id IS DISTINCT FROM reporter_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS floor_discrepancy_one_open_line
  ON private.floor_discrepancies(job_id, item_index) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS floor_discrepancy_job_history
  ON private.floor_discrepancies(job_id, reported_at DESC);
CREATE INDEX IF NOT EXISTS floor_discrepancy_product
  ON private.floor_discrepancies(site_id, country_code, (manifest->>'productId'));
ALTER TABLE private.floor_discrepancies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.floor_discrepancies FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.floor_discrepancy_reviews (
  discrepancy_id uuid PRIMARY KEY REFERENCES private.floor_discrepancies(id),
  finding text NOT NULL CHECK (finding IN ('counting_correction','stock_issue','confirmed_handling_error','undetermined')),
  responsible_id uuid REFERENCES public.employees(id),
  notes text NOT NULL CHECK (length(notes) BETWEEN 3 AND 500),
  reviewer_id uuid NOT NULL REFERENCES public.employees(id),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((finding = 'confirmed_handling_error') = (responsible_id IS NOT NULL))
);
ALTER TABLE private.floor_discrepancy_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.floor_discrepancy_reviews FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.floor_discrepancy_job(p_job_id uuid) RETURNS public.wms_jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.wms_jobs%ROWTYPE; e public.employees%ROWTYPE;
BEGIN
  SELECT * INTO e FROM public.employees WHERE id = public.get_my_employee_id() AND lower(status) = 'active';
  SELECT * INTO j FROM public.wms_jobs WHERE id = p_job_id AND type IN ('PICK','PACK');
  IF auth.uid() IS NULL OR e.id IS NULL OR j.id IS NULL
     OR NOT public.is_site_in_my_authorized_scope(j.site_id::text, j.country_code)
     OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id = j.site_id AND upper(country) = upper(j.country_code))
     OR (j.assigned_to IS DISTINCT FROM e.id::text AND e.role NOT IN (
       'group_ceo','country_managing_director','country_operations_director','warehouse_manager',
       'inventory_manager','regional_operations_manager','regional_supply_chain_manager'
     )) THEN
    RAISE EXCEPTION 'Discrepancy is outside your assigned job or supervisory scope' USING ERRCODE = '42501';
  END IF;
  RETURN j;
END; $$;
REVOKE ALL ON FUNCTION private.floor_discrepancy_job(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.floor_discrepancy_history(p_job_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM private.floor_discrepancy_job(p_job_id);
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.reported_at DESC) FROM (
    SELECT * FROM private.floor_discrepancies WHERE job_id = p_job_id ORDER BY (resolved_at IS NULL) DESC, reported_at DESC LIMIT 100
  ) d), '[]'::jsonb);
END; $$;
CREATE OR REPLACE FUNCTION public.floor_discrepancy_history(p_job_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.floor_discrepancy_history(p_job_id); $$;
REVOKE ALL ON FUNCTION private.floor_discrepancy_history(uuid), public.floor_discrepancy_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.floor_discrepancy_history(uuid), public.floor_discrepancy_history(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.report_floor_discrepancy(p_job_id uuid, p_item_index integer, p_first_count numeric, p_recount numeric, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.wms_jobs%ROWTYPE; actor public.employees%ROWTYPE; expected numeric; d private.floor_discrepancies%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.wms_jobs WHERE id = p_job_id FOR UPDATE;
  j := private.floor_discrepancy_job(p_job_id);
  SELECT * INTO actor FROM public.employees WHERE id = public.get_my_employee_id();
  IF j.assigned_to IS DISTINCT FROM actor.id::text OR j.status NOT IN ('Pending','In-Progress') THEN
    RAISE EXCEPTION 'Only the assigned worker can report an active job discrepancy' USING ERRCODE = '42501';
  END IF;
  IF p_item_index IS NULL OR p_item_index < 0 OR p_item_index >= jsonb_array_length(j.line_items) THEN
    RAISE EXCEPTION 'Invalid manifest line';
  END IF;
  expected := (j.line_items->p_item_index->>'expectedQty')::numeric;
  IF expected IS NULL OR expected <= 0 OR p_first_count IS NULL OR p_recount IS NULL
     OR p_first_count < 0 OR p_first_count > 1000000000 OR p_recount < 0 OR p_recount > 1000000000
     OR p_recount = expected OR length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'Enter both physical counts and a reason; recount must still differ from the manifest';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('floor-discrepancy:' || j.country_code || ':' || j.site_id::text || ':' || coalesce(j.order_ref, j.id::text), 0));
  SELECT * INTO d FROM private.floor_discrepancies WHERE job_id = j.id AND item_index = p_item_index AND resolved_at IS NULL;
  IF d.id IS NOT NULL THEN
    IF d.reporter_id = actor.id AND d.first_count = p_first_count AND d.recount = p_recount AND d.reason = btrim(p_reason) THEN
      RETURN to_jsonb(d);
    END IF;
    RAISE EXCEPTION 'This line already has an open discrepancy; review it before reporting again';
  END IF;
  INSERT INTO private.floor_discrepancies(job_id, item_index, stage, site_id, country_code, manifest, expected_qty, first_count, recount, reason, reporter_id, reporter_name)
  VALUES (j.id, p_item_index, j.type, j.site_id, j.country_code, j.line_items->p_item_index, expected, p_first_count, p_recount, btrim(p_reason), actor.id, actor.name)
  RETURNING * INTO d;
  UPDATE public.wms_jobs SET has_discrepancy = true WHERE id = j.id;
  INSERT INTO public.system_logs(action, module, employee_id, site_id, country_code, entity_type, entity_id, details)
  VALUES ('FLOOR_DISCREPANCY_REPORTED', 'Fulfillment', actor.id::text, j.site_id::text, j.country_code, 'wms_job', j.id::text,
    jsonb_build_object('discrepancyId', d.id, 'stage', j.type, 'line', p_item_index, 'expected', expected, 'firstCount', p_first_count, 'recount', p_recount, 'reason', btrim(p_reason))::text);
  RETURN to_jsonb(d);
END; $$;
CREATE OR REPLACE FUNCTION public.report_floor_discrepancy(p_job_id uuid, p_item_index integer, p_first_count numeric, p_recount numeric, p_reason text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.report_floor_discrepancy(p_job_id, p_item_index, p_first_count, p_recount, p_reason); $$;
REVOKE ALL ON FUNCTION private.report_floor_discrepancy(uuid, integer, numeric, numeric, text), public.report_floor_discrepancy(uuid, integer, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.report_floor_discrepancy(uuid, integer, numeric, numeric, text), public.report_floor_discrepancy(uuid, integer, numeric, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.resolve_floor_discrepancy(p_job_id uuid, p_discrepancy_id uuid, p_resolution text, p_quantity numeric, p_notes text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.wms_jobs%ROWTYPE; actor public.employees%ROWTYPE; d private.floor_discrepancies%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.wms_jobs WHERE id = p_job_id FOR UPDATE;
  j := private.floor_discrepancy_job(p_job_id);
  SELECT * INTO actor FROM public.employees WHERE id = public.get_my_employee_id();
  SELECT * INTO d FROM private.floor_discrepancies WHERE id = p_discrepancy_id AND job_id = j.id FOR UPDATE;
  IF d.id IS NULL OR actor.role NOT IN (
       'group_ceo','country_managing_director','country_operations_director','warehouse_manager',
       'inventory_manager','regional_operations_manager','regional_supply_chain_manager'
     ) OR actor.id = d.reporter_id OR j.assigned_to = actor.id::text
     OR EXISTS (SELECT 1 FROM public.wms_jobs s WHERE s.country_code = j.country_code AND s.site_id = j.site_id AND s.type IN ('PICK','PACK')
       AND (s.id = j.id OR (s.order_ref = j.order_ref AND nullif(j.order_ref, '') IS NOT NULL))
       AND (s.completed_by = actor.id::text OR s.assigned_to = actor.id::text OR EXISTS (SELECT 1 FROM public.job_assignments a WHERE a.job_id = s.id AND a.employee_id = actor.id))) THEN
    RAISE EXCEPTION 'A separate authenticated supervisor must reconcile this discrepancy' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_notes, ''))) NOT BETWEEN 3 AND 500 OR p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 1000000000
     OR p_resolution NOT IN ('count_corrected','goods_recovered','excess_segregated','short_pick') OR p_resolution IS NULL THEN
    RAISE EXCEPTION 'Enter a valid reconciled count, resolution and observed corrective action';
  END IF;
  IF d.resolved_at IS NOT NULL THEN
    IF d.resolver_id = actor.id AND d.resolution = p_resolution AND d.resolved_qty = p_quantity AND d.resolution_notes = btrim(p_notes) THEN
      RETURN to_jsonb(d);
    END IF;
    RAISE EXCEPTION 'Discrepancy already resolved; refresh its audit history';
  END IF;
  IF j.status NOT IN ('Pending','In-Progress') OR (j.line_items->d.item_index->>'expectedQty')::numeric IS DISTINCT FROM d.expected_qty
     OR j.line_items->d.item_index->>'productId' IS DISTINCT FROM d.manifest->>'productId' THEN
    RAISE EXCEPTION 'Manifest changed; supervised investigation is required';
  END IF;
  IF p_resolution = 'short_pick' THEN
    IF j.type <> 'PICK' OR p_quantity <> d.recount OR p_quantity >= d.expected_qty OR EXISTS (SELECT 1 FROM public.storefront_orders WHERE pick_job_id = j.id) THEN
      RAISE EXCEPTION 'Only a recounted PICK shortage on an eligible order can be approved';
    END IF;
  ELSE
    IF p_quantity <> d.expected_qty THEN
      RAISE EXCEPTION 'Reconcile goods to the original manifest before releasing this job';
    END IF;
  END IF;
  UPDATE private.floor_discrepancies
  SET resolution = p_resolution, resolved_qty = p_quantity, resolution_notes = btrim(p_notes),
      resolver_id = actor.id, resolver_name = actor.name, resolved_at = now()
  WHERE id = d.id RETURNING * INTO d;
  INSERT INTO public.system_logs(action, module, employee_id, site_id, country_code, entity_type, entity_id, details)
  VALUES ('FLOOR_DISCREPANCY_RESOLVED', 'Fulfillment', actor.id::text, j.site_id::text, j.country_code, 'wms_job', j.id::text,
    jsonb_build_object('discrepancyId', d.id, 'resolution', p_resolution, 'quantity', p_quantity, 'notes', btrim(p_notes), 'reporterId', d.reporter_id)::text);
  RETURN to_jsonb(d);
END; $$;
CREATE OR REPLACE FUNCTION public.resolve_floor_discrepancy(p_job_id uuid, p_discrepancy_id uuid, p_resolution text, p_quantity numeric, p_notes text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.resolve_floor_discrepancy(p_job_id, p_discrepancy_id, p_resolution, p_quantity, p_notes); $$;
REVOKE ALL ON FUNCTION private.resolve_floor_discrepancy(uuid, uuid, text, numeric, text), public.resolve_floor_discrepancy(uuid, uuid, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.resolve_floor_discrepancy(uuid, uuid, text, numeric, text), public.resolve_floor_discrepancy(uuid, uuid, text, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_floor_discrepancy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE line jsonb; idx integer := 0;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM private.floor_discrepancies WHERE job_id = OLD.id) THEN
      RAISE EXCEPTION 'Retain discrepancy evidence; jobs with reports cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.type IN ('DISPATCH','DRIVER','TRANSFER') THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('floor-discrepancy:' || NEW.country_code || ':' || coalesce(NEW.source_site_id, NEW.site_id)::text || ':' || coalesce(NEW.order_ref, NEW.id::text), 0));
    IF EXISTS (SELECT 1 FROM private.floor_discrepancies d JOIN public.wms_jobs j ON j.id = d.job_id
      WHERE d.resolved_at IS NULL AND d.country_code = NEW.country_code AND d.site_id = coalesce(NEW.source_site_id, NEW.site_id)
        AND (j.order_ref = NEW.order_ref OR j.order_ref = NEW.id::text)) THEN
      RAISE EXCEPTION 'Resolve the Pick/Pack discrepancy before downstream handoff';
    END IF;
  END IF;
  IF TG_OP = 'INSERT' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM private.floor_discrepancies WHERE job_id = OLD.id AND resolved_at IS NULL) THEN
    IF NEW.line_items IS DISTINCT FROM OLD.line_items OR NEW.status IN ('Completed','Dispatched','Deleted')
       OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.site_id IS DISTINCT FROM OLD.site_id OR NEW.country_code IS DISTINCT FROM OLD.country_code OR NEW.order_ref IS DISTINCT FROM OLD.order_ref THEN
      RAISE EXCEPTION 'Job on discrepancy hold: a separate supervisor must reconcile it before work continues';
    END IF;
    NEW.has_discrepancy := true;
  END IF;
  IF OLD.type = 'PACK' AND (NEW.type IS DISTINCT FROM OLD.type OR NEW.site_id IS DISTINCT FROM OLD.site_id
     OR NEW.country_code IS DISTINCT FROM OLD.country_code OR NEW.order_ref IS DISTINCT FROM OLD.order_ref) THEN
    RAISE EXCEPTION 'Packing stage identity is immutable';
  END IF;
  IF OLD.type = 'PACK' AND NEW.line_items IS DISTINCT FROM OLD.line_items THEN
    IF jsonb_array_length(NEW.line_items) IS DISTINCT FROM jsonb_array_length(OLD.line_items) THEN
      RAISE EXCEPTION 'Packing cannot replace the picked manifest';
    END IF;
    FOR line IN SELECT value FROM jsonb_array_elements(NEW.line_items) LOOP
      IF line->'expectedQty' IS DISTINCT FROM OLD.line_items->idx->'expectedQty'
         OR line->'pickedQty' IS DISTINCT FROM OLD.line_items->idx->'pickedQty'
         OR line->'productId' IS DISTINCT FROM OLD.line_items->idx->'productId'
         OR line->'sku' IS DISTINCT FROM OLD.line_items->idx->'sku' THEN
        RAISE EXCEPTION 'Packing preserves the original picked quantity and product identity';
      END IF;
      idx := idx + 1;
    END LOOP;
  END IF;
  IF OLD.type = 'PICK' AND (NEW.line_items IS DISTINCT FROM OLD.line_items OR NEW.status = 'Completed') THEN
    FOR line IN SELECT value FROM jsonb_array_elements(NEW.line_items) LOOP
      IF line->>'status' IN ('Short','Completed') AND (line->>'pickedQty')::numeric < (line->>'expectedQty')::numeric
         AND NOT EXISTS (SELECT 1 FROM private.floor_discrepancies d WHERE d.job_id = NEW.id AND d.item_index = idx
           AND d.resolved_at IS NOT NULL AND d.resolution = 'short_pick' AND d.resolved_qty = (line->>'pickedQty')::numeric
           AND d.expected_qty = (line->>'expectedQty')::numeric AND d.manifest->>'productId' IS NOT DISTINCT FROM line->>'productId') THEN
        RAISE EXCEPTION 'Recount and report this picking shortage, then obtain independent supervisor approval';
      END IF;
      idx := idx + 1;
    END LOOP;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.guard_floor_discrepancy() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zzz_guard_floor_discrepancy ON public.wms_jobs;
CREATE TRIGGER zzz_guard_floor_discrepancy BEFORE INSERT OR UPDATE OR DELETE ON public.wms_jobs
FOR EACH ROW EXECUTE FUNCTION private.guard_floor_discrepancy();

CREATE OR REPLACE FUNCTION private.floor_audit_timeline(p_site_id uuid, p_country text, p_kind text, p_id uuid, p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; manager boolean;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = public.get_my_employee_id() AND lower(status) = 'active';
  manager := actor.role IN ('group_ceo','country_managing_director','country_operations_director','warehouse_manager','inventory_manager','regional_operations_manager','regional_supply_chain_manager');
  IF auth.uid() IS NULL OR actor.id IS NULL OR p_offset < 0 OR p_offset > 100000 OR p_offset IS NULL
     OR NOT public.is_site_in_my_authorized_scope(p_site_id::text, p_country)
     OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id = p_site_id AND upper(country) = upper(p_country))
     OR p_kind NOT IN ('job','product','employee') OR p_kind IS NULL
     OR (NOT manager AND p_kind = 'employee' AND p_id <> actor.id)
     OR (NOT manager AND p_kind = 'product') THEN
    RAISE EXCEPTION 'Audit history is outside your authorized scope' USING ERRCODE = '42501';
  END IF;
  IF p_kind = 'job' THEN PERFORM private.floor_discrepancy_job(p_id); END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT d.*, j.job_number, j.order_ref, j.completed_by, j.assigned_to, j.status job_status,
      r.finding, r.responsible_id, (SELECT name FROM public.employees WHERE id = r.responsible_id) responsible_name,
      (SELECT name FROM public.employees WHERE id = r.reviewer_id) reviewer_name, r.notes review_notes, r.reviewer_id, r.reviewed_at,
      (SELECT coalesce(sum(t.points), 0) FROM public.points_transactions t WHERE t.job_id = j.id::text AND t.type = 'JOB_COMPLETE') awarded_points
    FROM private.floor_discrepancies d JOIN public.wms_jobs j ON j.id = d.job_id
    LEFT JOIN private.floor_discrepancy_reviews r ON r.discrepancy_id = d.id
    WHERE d.site_id = p_site_id AND d.country_code = p_country AND (
      (p_kind = 'job' AND d.job_id = p_id) OR (p_kind = 'product' AND d.manifest->>'productId' = p_id::text) OR
      (p_kind = 'employee' AND (d.reporter_id = p_id OR d.resolver_id = p_id OR r.responsible_id = p_id OR r.reviewer_id = p_id OR
        EXISTS (SELECT 1 FROM public.wms_jobs s WHERE s.site_id = p_site_id AND s.country_code = p_country
          AND (s.id = j.id OR (nullif(j.order_ref, '') IS NOT NULL AND s.order_ref = j.order_ref))
          AND (s.assigned_to = p_id::text OR s.completed_by = p_id::text OR EXISTS (SELECT 1 FROM public.job_assignments a WHERE a.job_id = s.id AND a.employee_id = p_id))))))
    ORDER BY d.reported_at DESC, d.id LIMIT 20 OFFSET p_offset
  ) x), '[]'::jsonb);
END; $$;
CREATE OR REPLACE FUNCTION public.floor_audit_timeline(p_site_id uuid, p_country text, p_kind text, p_id uuid, p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.floor_audit_timeline(p_site_id, p_country, p_kind, p_id, p_offset); $$;
REVOKE ALL ON FUNCTION private.floor_audit_timeline(uuid, text, text, uuid, integer), public.floor_audit_timeline(uuid, text, text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.floor_audit_timeline(uuid, text, text, uuid, integer), public.floor_audit_timeline(uuid, text, text, uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.review_floor_discrepancy(p_job_id uuid, p_discrepancy_id uuid, p_finding text, p_responsible_id uuid, p_notes text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.wms_jobs%ROWTYPE; d private.floor_discrepancies%ROWTYPE; actor public.employees%ROWTYPE; review private.floor_discrepancy_reviews%ROWTYPE; award jsonb;
BEGIN
  PERFORM 1 FROM public.wms_jobs WHERE id = p_job_id FOR UPDATE;
  j := private.floor_discrepancy_job(p_job_id);
  SELECT * INTO actor FROM public.employees WHERE id = public.get_my_employee_id();
  SELECT * INTO d FROM private.floor_discrepancies WHERE id = p_discrepancy_id AND job_id = j.id FOR UPDATE;
  IF d.id IS NULL OR d.resolved_at IS NULL OR actor.role NOT IN ('group_ceo','country_managing_director','country_operations_director','warehouse_manager','inventory_manager','regional_operations_manager','regional_supply_chain_manager')
     OR actor.id = d.reporter_id OR actor.id::text = j.assigned_to OR actor.id::text = j.completed_by
     OR EXISTS (SELECT 1 FROM public.wms_jobs s WHERE s.site_id = j.site_id AND s.country_code = j.country_code
       AND (s.id = j.id OR (nullif(j.order_ref, '') IS NOT NULL AND s.order_ref = j.order_ref))
       AND (s.assigned_to = actor.id::text OR s.completed_by = actor.id::text OR EXISTS (SELECT 1 FROM public.job_assignments a WHERE a.job_id = s.id AND a.employee_id = actor.id))) THEN
    RAISE EXCEPTION 'A separate scoped supervisor must review a resolved discrepancy' USING ERRCODE = '42501';
  END IF;
  IF p_finding IS NULL OR p_finding NOT IN ('counting_correction','stock_issue','confirmed_handling_error','undetermined')
     OR length(btrim(coalesce(p_notes, ''))) NOT BETWEEN 3 AND 500
     OR (p_finding = 'confirmed_handling_error') <> (p_responsible_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Record a finding and evidence; name responsibility only for a confirmed handling error';
  END IF;
  IF p_responsible_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.wms_jobs s WHERE s.site_id = j.site_id AND s.country_code = j.country_code
     AND (s.id = j.id OR (nullif(j.order_ref, '') IS NOT NULL AND s.order_ref = j.order_ref))
     AND (s.assigned_to = p_responsible_id::text OR s.completed_by = p_responsible_id::text OR EXISTS (SELECT 1 FROM public.job_assignments a WHERE a.job_id = s.id AND a.employee_id = p_responsible_id))) THEN
    RAISE EXCEPTION 'Responsibility must refer to a recorded handler of this order' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO review FROM private.floor_discrepancy_reviews WHERE discrepancy_id = d.id;
  IF review.discrepancy_id IS NOT NULL THEN
    IF review.reviewer_id = actor.id AND review.finding = p_finding AND review.responsible_id IS NOT DISTINCT FROM p_responsible_id AND review.notes = btrim(p_notes) THEN
      RETURN to_jsonb(review);
    END IF;
    RAISE EXCEPTION 'Review is append-only; an existing decision cannot be overwritten';
  END IF;
  INSERT INTO private.floor_discrepancy_reviews(discrepancy_id, finding, responsible_id, notes, reviewer_id)
  VALUES (d.id, p_finding, p_responsible_id, btrim(p_notes), actor.id) RETURNING * INTO review;
  INSERT INTO public.system_logs(action, module, employee_id, site_id, country_code, entity_type, entity_id, details)
  VALUES ('FLOOR_DISCREPANCY_REVIEWED', 'Fulfillment', actor.id::text, j.site_id::text, j.country_code, 'wms_job', j.id::text, to_jsonb(review)::text);
  IF j.status = 'Completed' AND NOT EXISTS (SELECT 1 FROM private.floor_discrepancies x LEFT JOIN private.floor_discrepancy_reviews r ON r.discrepancy_id = x.id
     WHERE x.job_id = j.id AND r.discrepancy_id IS NULL) THEN
    award := private.award_completed_warehouse_job(j.id);
  END IF;
  RETURN to_jsonb(review);
END; $$;
CREATE OR REPLACE FUNCTION public.review_floor_discrepancy(p_job_id uuid, p_discrepancy_id uuid, p_finding text, p_responsible_id uuid, p_notes text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.review_floor_discrepancy(p_job_id, p_discrepancy_id, p_finding, p_responsible_id, p_notes); $$;
REVOKE ALL ON FUNCTION private.review_floor_discrepancy(uuid, uuid, text, uuid, text), public.review_floor_discrepancy(uuid, uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.review_floor_discrepancy(uuid, uuid, text, uuid, text), public.review_floor_discrepancy(uuid, uuid, text, uuid, text) TO authenticated;

CREATE TABLE IF NOT EXISTS private.pack_handoffs (
  pack_job_id uuid PRIMARY KEY REFERENCES public.wms_jobs(id),
  dispatch_job_id uuid UNIQUE NOT NULL REFERENCES public.wms_jobs(id),
  verifier_id uuid NOT NULL REFERENCES public.employees(id),
  initiated_by uuid NOT NULL REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.pack_handoffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pack_handoffs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.complete_pack_job(p_job_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  j public.wms_jobs%ROWTYPE; dispatch public.wms_jobs%ROWTYPE; parent public.wms_jobs%ROWTYPE;
  actor public.employees%ROWTYPE; receipt private.pack_handoffs%ROWTYPE;
  line jsonb; manifest jsonb := '[]'; completed_lines jsonb := '[]'; manager boolean;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = public.get_my_employee_id() AND lower(status) = 'active';
  SELECT * INTO j FROM public.wms_jobs WHERE id = p_job_id AND type = 'PACK' FOR UPDATE;
  manager := actor.role IN ('group_ceo','country_managing_director','country_operations_director','warehouse_manager','inventory_manager','regional_operations_manager','regional_supply_chain_manager');
  IF auth.uid() IS NULL OR actor.id IS NULL OR j.id IS NULL OR NOT public.is_site_in_my_authorized_scope(j.site_id::text, j.country_code)
     OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id = j.site_id AND upper(country) = upper(j.country_code) AND type IN ('Warehouse','Distribution Center'))
     OR (j.status <> 'Completed' AND j.assigned_to IS DISTINCT FROM actor.id::text)
     OR (j.status = 'Completed' AND j.completed_by IS DISTINCT FROM actor.id::text AND NOT manager) THEN
    RAISE EXCEPTION 'Packing completion requires the assigned verifier; completed handoff recovery requires that verifier or a scoped supervisor' USING ERRCODE = '42501';
  END IF;
  IF coalesce(j.source_site_id, j.site_id) IS DISTINCT FROM j.site_id
     OR (j.dest_site_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.sites WHERE id = j.dest_site_id AND upper(country) = upper(j.country_code)))
     OR j.completed_by = ANY(private.pack_picker_ids(j.site_id, j.country_code, j.order_ref)) THEN
    RAISE EXCEPTION 'Packing source, destination or independent verification requires reconciliation';
  END IF;
  IF j.status NOT IN ('Pending','In-Progress','Completed') OR nullif(j.order_ref, '') IS NULL OR coalesce(jsonb_array_length(j.line_items), 0) = 0 THEN
    RAISE EXCEPTION 'An active verified packing manifest and source order are required';
  END IF;
  IF j.status = 'Completed' AND (j.completed_by IS DISTINCT FROM j.assigned_to OR NOT EXISTS (SELECT 1 FROM public.employees WHERE id::text = j.completed_by AND site_id = j.site_id)) THEN
    RAISE EXCEPTION 'Completed packing attribution needs supervised reconciliation';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pack-handoff:' || j.country_code || ':' || j.site_id::text || ':' || j.order_ref, 0));
  IF EXISTS (SELECT 1 FROM private.floor_discrepancies d JOIN public.wms_jobs s ON s.id = d.job_id WHERE d.resolved_at IS NULL AND s.site_id = j.site_id AND s.country_code = j.country_code AND s.order_ref = j.order_ref) THEN
    RAISE EXCEPTION 'Resolve all Pick/Pack discrepancies before handoff';
  END IF;
  SELECT * INTO receipt FROM private.pack_handoffs WHERE pack_job_id = j.id;
  IF receipt.pack_job_id IS NOT NULL THEN
    SELECT * INTO dispatch FROM public.wms_jobs WHERE id = receipt.dispatch_job_id;
    RETURN jsonb_build_object('job', to_jsonb(j), 'dispatch', to_jsonb(dispatch));
  END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(j.line_items) LOOP
    IF (line->>'expectedQty')::numeric IS NULL OR (line->>'expectedQty')::numeric <= 0
       OR (line->>'packedQty')::numeric IS DISTINCT FROM (line->>'expectedQty')::numeric THEN
      RAISE EXCEPTION 'Verify the exact physical quantity of every packing line';
    END IF;
    manifest := manifest || jsonb_build_array(line || jsonb_build_object('expectedQty', line->'packedQty', 'pickedQty', 0, 'packedQty', 0, 'packed', false, 'status', 'Pending'));
    completed_lines := completed_lines || jsonb_build_array(line || jsonb_build_object('status', 'Completed', 'packed', true));
  END LOOP;
  IF j.status <> 'Completed' THEN
    UPDATE public.wms_jobs SET status = 'Completed', line_items = completed_lines, completed_by = actor.id::text, completed_at = now() WHERE id = j.id RETURNING * INTO j;
  END IF;
  IF (SELECT count(*) FROM public.wms_jobs WHERE type = 'DISPATCH' AND order_ref = j.order_ref AND site_id = j.site_id AND country_code = j.country_code AND status <> 'Cancelled') > 1 THEN
    RAISE EXCEPTION 'Multiple dispatch jobs require supervised reconciliation';
  END IF;
  SELECT * INTO dispatch FROM public.wms_jobs WHERE type = 'DISPATCH' AND order_ref = j.order_ref AND site_id = j.site_id AND country_code = j.country_code AND status <> 'Cancelled' FOR UPDATE;
  IF dispatch.id IS NOT NULL AND (SELECT jsonb_agg(jsonb_build_object('productId', i->'productId', 'sku', i->'sku', 'quantity', i->'expectedQty') ORDER BY ord) FROM jsonb_array_elements(dispatch.line_items) WITH ORDINALITY x(i, ord))
     IS DISTINCT FROM (SELECT jsonb_agg(jsonb_build_object('productId', i->'productId', 'sku', i->'sku', 'quantity', i->'expectedQty') ORDER BY ord) FROM jsonb_array_elements(manifest) WITH ORDINALITY x(i, ord)) THEN
    RAISE EXCEPTION 'Existing dispatch manifest differs; supervised reconciliation required';
  END IF;
  IF dispatch.id IS NULL THEN
    INSERT INTO public.wms_jobs(site_id, country_code, type, priority, status, items_count, line_items, location, order_ref, source_site_id, dest_site_id, transfer_status, job_number, assigned_by)
    VALUES (j.site_id, j.country_code, 'DISPATCH', j.priority, 'Pending', jsonb_array_length(manifest), manifest, 'Dispatch Bay', j.order_ref, coalesce(j.source_site_id, j.site_id), j.dest_site_id, 'Packed', j.job_number, actor.id::text)
    RETURNING * INTO dispatch;
  END IF;
  UPDATE public.job_assignments SET status = 'Completed', completed_at = j.completed_at WHERE job_id = j.id AND status NOT IN ('Completed','Cancelled');
  SELECT * INTO parent FROM public.wms_jobs WHERE type = 'TRANSFER' AND site_id = j.site_id AND country_code = j.country_code AND (id::text = j.order_ref OR job_number = j.order_ref) ORDER BY (id::text = j.order_ref) DESC LIMIT 1 FOR UPDATE;
  IF parent.id IS NOT NULL AND parent.transfer_status IN ('Picked','Picking','Approved') THEN
    UPDATE public.wms_jobs SET transfer_status = 'Packed' WHERE id = parent.id;
  END IF;
  INSERT INTO private.pack_handoffs(pack_job_id, dispatch_job_id, verifier_id, initiated_by) VALUES (j.id, dispatch.id, j.completed_by::uuid, actor.id);
  INSERT INTO public.system_logs(action, module, employee_id, site_id, country_code, entity_type, entity_id, details)
  VALUES ('PACK_HANDOFF_CONFIRMED', 'Fulfillment', actor.id::text, j.site_id::text, j.country_code, 'wms_job', j.id::text, jsonb_build_object('dispatchJobId', dispatch.id, 'verifierId', j.completed_by)::text);
  RETURN jsonb_build_object('job', to_jsonb(j), 'dispatch', to_jsonb(dispatch));
END; $$;
CREATE OR REPLACE FUNCTION public.complete_pack_job(p_job_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.complete_pack_job(p_job_id); $$;
REVOKE ALL ON FUNCTION private.complete_pack_job(uuid), public.complete_pack_job(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.complete_pack_job(uuid), public.complete_pack_job(uuid) TO authenticated;
