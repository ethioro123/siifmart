-- Allow the trusted Auth admin flow to create an account for an exact,
-- pre-approved employee identity. GoTrue inserts auth.users before all supplied
-- app metadata is reliably visible to this trigger, so metadata must not be the
-- admission gate. A public sign-up cannot choose an existing employee UUID;
-- requiring both the UUID and email to match keeps self-registration disabled.
BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.employees e
    JOIN public.sites s ON s.id = e.site_id
    WHERE e.id = NEW.id
      AND lower(e.email) = lower(NEW.email)
      AND e.status = 'Active'
      AND s.country IS NOT NULL
      AND NOT coalesce(e.badges, '[]'::jsonb) @> '["No App Account"]'::jsonb
  ) THEN
    RAISE EXCEPTION 'Self-service registration is disabled. Approved staff access is required';
  END IF;

  -- Staff access never creates a commerce profile or wallet.
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

COMMIT;
