-- Read-only authentication/scope checks; no employee or business records are changed.
BEGIN;
CREATE TEMP TABLE command_actors AS SELECT id,role,site_id FROM public.employees
 WHERE lower(status)='active' AND role IN('group_ceo','country_managing_director');
CREATE TEMP TABLE command_regions AS SELECT code,country FROM public.regions;
CREATE TEMP TABLE command_results(label text,passed boolean);
GRANT SELECT ON command_actors,command_regions TO authenticated;
GRANT SELECT,INSERT ON command_results TO authenticated;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE actor record; region record; home_country text; tested integer:=0;
BEGIN
 FOR actor IN SELECT * FROM command_actors LOOP
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor.id,'role','authenticated')::text,true);
  SELECT country INTO home_country FROM public.sites WHERE id=actor.site_id;
  FOR region IN SELECT * FROM command_regions LOOP
   IF actor.role='group_ceo' OR region.country=home_country THEN
    PERFORM count(*) FROM public.get_regional_operating_summary(region.code,region.country);
   ELSE
    BEGIN
     PERFORM count(*) FROM public.get_regional_operating_summary(region.code,region.country);
     RAISE EXCEPTION 'Country MD crossed country boundary';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
   END IF;
   tested:=tested+1;
  END LOOP;
 END LOOP;
 IF tested=0 THEN RAISE EXCEPTION 'No active management actors to verify'; END IF;
 INSERT INTO command_results VALUES('CEO summary access and Country MD country boundaries: '||tested||' actor/region cases',true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
 SELECT * INTO region FROM command_regions LIMIT 1;
 BEGIN
  PERFORM count(*) FROM public.get_regional_operating_summary(region.code,region.country);
  RAISE EXCEPTION 'Unrecognized employee was accepted';
 EXCEPTION WHEN insufficient_privilege THEN
  INSERT INTO command_results VALUES('Unrecognized employee denied',true);
 END;
END;
$test$;
SELECT * FROM command_results;
ROLLBACK;
