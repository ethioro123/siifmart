-- Keep Fulfillment job-assignment reads and realtime payloads inside the active facility boundary.

ALTER TABLE public.job_assignments
  ADD COLUMN IF NOT EXISTS site_id uuid REFERENCES public.sites(id);

UPDATE public.job_assignments assignment
SET site_id = COALESCE(job.site_id, job.dest_site_id)
FROM public.wms_jobs job
WHERE job.id = assignment.job_id
  AND assignment.site_id IS DISTINCT FROM COALESCE(job.site_id, job.dest_site_id);

CREATE OR REPLACE FUNCTION private.set_job_assignment_site()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE resolved_site uuid;
BEGIN
  SELECT COALESCE(job.site_id, job.dest_site_id)
  INTO resolved_site
  FROM public.wms_jobs job
  WHERE job.id = NEW.job_id;

  IF resolved_site IS NULL THEN
    RAISE EXCEPTION 'A facility-scoped warehouse job is required' USING ERRCODE = '23503';
  END IF;
  IF NEW.site_id IS NOT NULL AND NEW.site_id <> resolved_site THEN
    RAISE EXCEPTION 'Job assignment facility must match its warehouse job' USING ERRCODE = '23514';
  END IF;

  NEW.site_id := resolved_site;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.set_job_assignment_site() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS set_job_assignment_site ON public.job_assignments;
CREATE TRIGGER set_job_assignment_site
BEFORE INSERT OR UPDATE OF job_id, site_id ON public.job_assignments
FOR EACH ROW EXECUTE FUNCTION private.set_job_assignment_site();

CREATE INDEX IF NOT EXISTS job_assignments_site_assigned_idx
  ON public.job_assignments(site_id, assigned_at DESC);

DROP POLICY IF EXISTS job_assignments_select ON public.job_assignments;
DROP POLICY IF EXISTS job_assignments_read ON public.job_assignments;
DROP POLICY IF EXISTS job_assignments_read_scoped ON public.job_assignments;
CREATE POLICY job_assignments_read_scoped ON public.job_assignments
FOR SELECT TO authenticated
USING (
  site_id IS NOT NULL
  AND private.job_assignment_in_scope(job_id)
);

ALTER TABLE public.job_assignments REPLICA IDENTITY FULL;
