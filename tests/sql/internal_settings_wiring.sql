-- Exercise existing authenticated production/staging scope without persisting changes.
BEGIN;
SELECT set_config('request.jwt.claim.sub',
    (SELECT id::text FROM public.employees WHERE role='group_ceo' AND lower(status)='active' LIMIT 1), true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
    settings_result jsonb;
    archive_result jsonb;
    allowances jsonb;
BEGIN
    settings_result := public.save_country_bonus_settings('ET','warehouse',
        '{"bonusEnabled":false,"bonusPayoutFrequency":"monthly","bonusTiers":[],"warehousePointsEligibleRoles":[],"warehousePointRules":[]}'::jsonb);
    IF settings_result->>'bonusEnabled' IS DISTINCT FROM 'false' THEN
        RAISE EXCEPTION 'Bonus settings save unconfirmed';
    END IF;
    BEGIN
        PERFORM public.save_country_bonus_settings('ET','warehouse',
            '{"bonusEnabled":true,"bonusPayoutFrequency":"monthly","bonusTiers":[],"warehousePointsEligibleRoles":[],"warehousePointRules":[],"taxOnSelling":true}'::jsonb);
        RAISE EXCEPTION 'Unexpected field accepted';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    archive_result := public.get_settings_archive_report('ET',NULL,'2026-01-01','2027-01-01','Operations');
    IF NOT (archive_result ? 'transactionCount') THEN RAISE EXCEPTION 'Report totals missing'; END IF;
    IF public.authorize_terminal_update('nonexistent-regression-key',gen_random_uuid(),'3.6.7')->>'allowed' IS DISTINCT FROM 'false' THEN
        RAISE EXCEPTION 'Unknown terminal authorized';
    END IF;
    allowances := public.read_country_leave_allowances('ET');
    IF allowances->>'countryCode' IS DISTINCT FROM 'ET' OR NOT (allowances ? 'annualLeaveDays') THEN
        RAISE EXCEPTION 'Country leave allowances unavailable';
    END IF;
END
$test$;
RESET ROLE;
DO $test$
BEGIN
    IF has_function_privilege('anon','public.save_country_bonus_settings(text,text,jsonb)','execute')
       OR has_function_privilege('anon','public.get_settings_archive_report(text,uuid,date,date,text)','execute')
       OR has_function_privilege('anon','public.authorize_terminal_update(text,uuid,text)','execute')
       OR has_function_privilege('anon','public.read_country_leave_allowances(text)','execute') THEN
        RAISE EXCEPTION 'Anonymous RPC execution allowed';
    END IF;
END
$test$;
ROLLBACK;
