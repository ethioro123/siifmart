-- Keep Country MD approvals country-wide through the regional budget guard.
BEGIN;
DO $patch$
DECLARE definition text; original text;
BEGIN
 definition:=pg_get_functiondef('public.enforce_regional_po_approval_scope_and_budget()'::regprocedure);
 original:=definition;
 definition:=replace(definition,
  '''country_operations_director'', ''country_finance_director'', ''country_commercial_director''',
  '''country_managing_director'', ''country_operations_director'', ''country_finance_director'', ''country_commercial_director''');
 IF definition=original AND position('''country_managing_director''' IN definition)=0 THEN
  RAISE EXCEPTION 'Unexpected regional budget authority definition';
 END IF;
 IF definition<>original THEN EXECUTE definition; END IF;
END;
$patch$;
COMMIT;
