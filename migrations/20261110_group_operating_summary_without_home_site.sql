-- Active Group CEO summaries remain bound to one explicit country and region per call.
-- Country/regional staff still require their assigned workplace and existing scope.
BEGIN;
DO $patch$
DECLARE definition text;
BEGIN
 definition:=pg_get_functiondef('public.get_regional_operating_summary(text,text)'::regprocedure);
 IF position('IF actor.id IS NULL OR home.id IS NULL THEN' IN definition)=0 THEN
  RAISE EXCEPTION 'Unexpected operating-summary actor guard';
 END IF;
 definition:=replace(definition,'IF actor.id IS NULL OR home.id IS NULL THEN',
  'IF actor.id IS NULL OR (home.id IS NULL AND public.normalize_role(actor.role) <> ''group_ceo'') THEN');
 definition:=replace(definition, 'lower(coalesce(status,''active''))=''active''', 'lower(coalesce(status,''''))=''active''');
 EXECUTE definition;
END;
$patch$;
COMMIT;
