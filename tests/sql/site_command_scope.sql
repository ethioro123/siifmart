-- Staging: store and warehouse dashboards must expose only their assigned workplace.
BEGIN;
CREATE TEMP TABLE site_command_actors AS
 SELECT DISTINCT ON(s.type) e.id,e.site_id,s.region_code,s.country,s.type
 FROM public.employees e JOIN public.sites s ON s.id=e.site_id
 WHERE lower(e.status)='active' AND ((e.role='warehouse_manager' AND s.type='Warehouse')
 OR (e.role='store_manager' AND s.type='Store')) ORDER BY s.type,e.id;
GRANT SELECT ON site_command_actors TO authenticated;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE actor record; cases integer:=0;
BEGIN
 FOR actor IN SELECT * FROM site_command_actors LOOP
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor.id,'role','authenticated')::text,true);
  IF NOT EXISTS(SELECT 1 FROM public.get_regional_operating_summary(actor.region_code,actor.country) r WHERE r.site_id=actor.site_id)
   OR EXISTS(SELECT 1 FROM public.get_regional_operating_summary(actor.region_code,actor.country) r WHERE r.site_id<>actor.site_id) THEN
   RAISE EXCEPTION 'Site dashboard scope failed';
  END IF;
  cases:=cases+1;
 END LOOP;
 IF cases<>2 THEN RAISE EXCEPTION 'Expected store and warehouse manager'; END IF;
END;
$test$;
SELECT 'Store and warehouse managers receive their own facility summary only' result;
ROLLBACK;
