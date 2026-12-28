BEGIN;

ALTER TABLE public.wms_jobs
  ADD COLUMN pack_carton_gross_kg numeric CHECK (pack_carton_gross_kg > 0 AND pack_carton_gross_kg < 1000000),
  ADD COLUMN pack_carton_type text;

CREATE FUNCTION private.start_pack_job(p_job uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor public.employees%ROWTYPE;
  job public.wms_jobs%ROWTYPE;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = public.get_my_employee_id() AND lower(status) = 'active';
  SELECT * INTO job FROM public.wms_jobs WHERE id = p_job AND type = 'PACK' FOR UPDATE;
  IF auth.uid() IS NULL OR actor.id IS NULL OR job.id IS NULL OR job.status NOT IN ('Pending','In-Progress')
    OR job.assigned_to IS DISTINCT FROM actor.id::text OR actor.site_id IS DISTINCT FROM job.site_id
    OR public.is_site_in_my_authorized_scope(job.site_id::text,job.country_code) IS NOT TRUE
    OR actor.id::text = ANY(private.pack_picker_ids(job.site_id,job.country_code,job.order_ref))
  THEN RAISE EXCEPTION 'Packing requires the assigned independent worker at this facility' USING ERRCODE = '42501'; END IF;

  IF job.status = 'Pending' OR nullif(btrim(job.tracking_number),'') IS NULL THEN
    UPDATE public.wms_jobs SET status = 'In-Progress',
      tracking_number = coalesce(nullif(btrim(tracking_number),''), 'PK-' || upper(right(replace(id::text,'-',''),20)))
      WHERE id = job.id RETURNING * INTO job;
  END IF;
  RETURN to_jsonb(job);
END;
$$;

CREATE FUNCTION private.finish_pack_job(p_job uuid, p_parcel jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  pack_status text;
  draft jsonb;
  result jsonb;
  dispatch public.wms_jobs%ROWTYPE;
  gross numeric;
  carton text := p_parcel->>'carton';
  seal text := nullif(btrim(p_parcel->>'seal'),'');
BEGIN
  SELECT status INTO pack_status FROM public.wms_jobs WHERE id = p_job AND type = 'PACK' FOR UPDATE;
  IF pack_status = 'Completed' THEN
    RETURN private.complete_pack_job(p_job);
  END IF;

  draft := private.start_pack_job(p_job);
  IF carton IS NULL OR carton NOT IN ('Small','Medium','Large','Extra Large','Poly Mailer','Thermal Cool Box')
    OR length(seal) > 120
    OR (p_parcel->'grossKg' IS NOT NULL AND jsonb_typeof(p_parcel->'grossKg') NOT IN ('number','null'))
  THEN RAISE EXCEPTION 'Valid carton evidence required'; END IF;
  gross := (p_parcel->>'grossKg')::numeric;
  IF gross <= 0 OR gross >= 1000000 THEN RAISE EXCEPTION 'Valid gross scale weight required'; END IF;

  UPDATE public.wms_jobs SET pack_carton_type = carton, pack_carton_gross_kg = gross,
    pack_security_seal_serial = coalesce(seal, pack_security_seal_serial)
    WHERE id = p_job;
  result := private.complete_pack_job(p_job);

  SELECT * INTO STRICT dispatch FROM public.wms_jobs WHERE id = (result->'dispatch'->>'id')::uuid FOR UPDATE;
  IF dispatch.status IN ('Pending','In-Progress') THEN
    UPDATE public.wms_jobs SET tracking_number = coalesce(nullif(tracking_number,''),draft->>'tracking_number'),
      pack_security_seal_serial = coalesce(nullif(pack_security_seal_serial,''),result->'job'->>'pack_security_seal_serial')
      WHERE id = dispatch.id RETURNING * INTO dispatch;
  END IF;
  RETURN jsonb_set(result, '{dispatch}', to_jsonb(dispatch));
END;
$$;

CREATE FUNCTION private.guard_pack_parcel_evidence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE requires_weight boolean;
BEGIN
  IF OLD.status = 'Completed' THEN
    IF ROW(NEW.completed_by, NEW.completed_at, NEW.pack_carton_type, NEW.pack_carton_gross_kg, NEW.tracking_number)
      IS DISTINCT FROM ROW(OLD.completed_by, OLD.completed_at, OLD.pack_carton_type, OLD.pack_carton_gross_kg, OLD.tracking_number)
    THEN RAISE EXCEPTION 'Recorded packing evidence is immutable' USING ERRCODE = '42501'; END IF;
  ELSIF NEW.status = 'Completed' THEN
    SELECT coalesce(nullif(c.country_configs->upper(NEW.country_code)->>'requirePackCartonWeight','')::boolean,
      c.require_pack_carton_weight, false) INTO requires_weight
      FROM public.system_config c WHERE c.id = '00000000-0000-0000-0000-000000000001';
    IF requires_weight AND NEW.pack_carton_gross_kg IS NULL THEN
      RAISE EXCEPTION 'A gross scale weight is required to complete this PACK job';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER zz_guard_pack_parcel_evidence BEFORE UPDATE ON public.wms_jobs
  FOR EACH ROW WHEN (OLD.type = 'PACK') EXECUTE FUNCTION private.guard_pack_parcel_evidence();

CREATE FUNCTION public.start_pack_job(p_job uuid) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.start_pack_job(p_job); $$;
CREATE FUNCTION public.finish_pack_job(p_job uuid, p_parcel jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.finish_pack_job(p_job,p_parcel); $$;

REVOKE ALL ON FUNCTION private.start_pack_job(uuid), public.start_pack_job(uuid),
  private.finish_pack_job(uuid,jsonb), public.finish_pack_job(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.start_pack_job(uuid), public.start_pack_job(uuid),
  private.finish_pack_job(uuid,jsonb), public.finish_pack_job(uuid,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION private.guard_pack_parcel_evidence() FROM PUBLIC, anon, authenticated;

COMMIT;
