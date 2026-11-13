-- Exercise real staging permissions with rollback-only terminal fixtures.
BEGIN;
SELECT set_config('test.actor',(SELECT e.id::text FROM public.employees e JOIN public.sites s ON s.id=e.site_id WHERE e.role='receiver' AND lower(e.status)='active' AND s.country='ET' LIMIT 1),true);
SELECT set_config('test.site',(SELECT site_id::text FROM public.employees WHERE id=current_setting('test.actor')::uuid),true);
SELECT set_config('test.country_site',(SELECT id::text FROM public.sites WHERE country='KE' LIMIT 1),true);
UPDATE public.app_release_policies SET target_version='3.6.3',rollout_paused=false WHERE country_code='ET' AND release_channel='stable';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',current_setting('test.actor'),true);
SELECT public.report_terminal_heartbeat('release-regression-test',current_setting('test.site')::uuid,'windows','3.6.2',4,0,0);
RESET ROLE;
-- Remove any auto-pause caused by unrelated staging fleet failures for this isolated check.
UPDATE public.app_release_policies SET rollout_paused=false WHERE country_code='ET' AND release_channel='stable';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF public.authorize_terminal_update('release-regression-test',current_setting('test.site')::uuid,'3.6.3')->>'allowed'<>'true' THEN RAISE EXCEPTION 'Eligible terminal denied'; END IF;
 IF public.authorize_terminal_update('release-regression-test',current_setting('test.site')::uuid,'9.0.0')->>'allowed'<>'false' THEN RAISE EXCEPTION 'Unapproved version accepted'; END IF;
 IF public.authorize_terminal_update('release-regression-test',current_setting('test.country_site')::uuid,'3.6.3')->>'allowed'<>'false' THEN RAISE EXCEPTION 'Country boundary crossed'; END IF;
 IF public.authorize_terminal_update('unknown-terminal',current_setting('test.site')::uuid,'3.6.3')->>'allowed'<>'false' THEN RAISE EXCEPTION 'Unknown terminal accepted'; END IF;
END $$;
RESET ROLE;
UPDATE public.app_terminals SET pending_sync_count=1 WHERE terminal_key='release-regression-test';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF public.authorize_terminal_update('release-regression-test',current_setting('test.site')::uuid,'3.6.3')->>'allowed'<>'false' THEN RAISE EXCEPTION 'Pending sale interrupted'; END IF;
END $$;
RESET ROLE;
UPDATE public.app_terminals SET pending_sync_count=0,status='revoked' WHERE terminal_key='release-regression-test';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF public.authorize_terminal_update('release-regression-test',current_setting('test.site')::uuid,'3.6.3')->>'allowed'<>'false' THEN RAISE EXCEPTION 'Revoked terminal accepted'; END IF;
END $$;
RESET ROLE;
UPDATE public.app_terminals SET status='active' WHERE terminal_key='release-regression-test';
UPDATE public.app_release_policies SET rollout_paused=true WHERE country_code='ET' AND release_channel='stable';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF public.authorize_terminal_update('release-regression-test',current_setting('test.site')::uuid,'3.6.3')->>'allowed'<>'false' THEN RAISE EXCEPTION 'Paused rollout accepted'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.authorize_terminal_update(text,uuid,text)','execute') THEN RAISE EXCEPTION 'Anonymous execution granted'; END IF;
END $$;
ROLLBACK;
