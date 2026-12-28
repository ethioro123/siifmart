BEGIN;

CREATE FUNCTION private.preserve_pick_completion_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF ROW(NEW.completed_by, NEW.completed_at) IS DISTINCT FROM ROW(OLD.completed_by, OLD.completed_at) THEN
    RAISE EXCEPTION 'Recorded picking completion identity cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.preserve_pick_completion_identity() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER zz_preserve_pick_completion_identity
  BEFORE UPDATE ON public.wms_jobs
  FOR EACH ROW
  WHEN (OLD.type = 'PICK' AND OLD.status = 'Completed')
  EXECUTE FUNCTION private.preserve_pick_completion_identity();

COMMIT;
