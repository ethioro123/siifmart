-- Staging only: temporary invalid assignment; the entire transaction rolls back.
BEGIN;
CREATE TEMP TABLE missing_home_actor AS SELECT id FROM public.employees
 WHERE role='country_managing_director' AND lower(status)='active' LIMIT 1;
CREATE TEMP TABLE missing_home_targets AS SELECT id,country FROM public.sites WHERE country IN('ET','KE');
SELECT set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
UPDATE public.employees SET site_id=NULL WHERE id=(SELECT id FROM missing_home_actor);
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',(SELECT id FROM missing_home_actor),'role','authenticated')::text,true);
GRANT SELECT ON missing_home_targets TO authenticated;
SET LOCAL ROLE authenticated;
DO $test$
BEGIN
 IF EXISTS(SELECT 1 FROM missing_home_targets WHERE public.is_site_in_my_authorized_scope(id::text,country)) THEN
  RAISE EXCEPTION 'Missing workplace must deny every country';
 END IF;
END;
$test$;
SELECT 'Country MD without a home site is denied every target country' AS result;
ROLLBACK;
