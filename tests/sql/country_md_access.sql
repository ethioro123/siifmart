-- Staging-only behavioral verification. All fixtures and changes are rolled back.
-- Real Country MD identity; isolated PO trigger fixtures do not alter business orders.
BEGIN;
CREATE TEMP TABLE cmd_actor AS
 SELECT e.id,e.name,s.country FROM public.employees e JOIN public.sites s ON s.id=e.site_id
 WHERE e.role='country_managing_director' AND lower(e.status)='active' ORDER BY s.country LIMIT 1;
CREATE TEMP TABLE cmd_target AS
 SELECT s.id,s.country,s.region_code,r.autonomous_po_limit AS regional_limit,
 coalesce(g.po_country_limit,100000000) AS country_limit
 FROM public.sites s JOIN public.regions r ON r.code=s.region_code AND r.country=s.country
 LEFT JOIN public.country_governance_limits g ON g.country_code=s.country
 WHERE s.country=(SELECT country FROM cmd_actor) AND s.type='Warehouse' AND lower(r.status)='active'
 ORDER BY s.id LIMIT 1;
CREATE TEMP TABLE cmd_test_orders (LIKE public.purchase_orders INCLUDING DEFAULTS);
-- Temporary fixture widens amounts to exercise the country cap above the live column precision.
ALTER TABLE cmd_test_orders ALTER COLUMN total_amount TYPE numeric, ALTER COLUMN finance_cleared_amount TYPE numeric;
CREATE TRIGGER cmd_test_decision BEFORE UPDATE ON cmd_test_orders
 FOR EACH ROW EXECUTE FUNCTION private.guard_country_md_po_decision();
CREATE TRIGGER guard_procurement_order_decision BEFORE UPDATE ON cmd_test_orders FOR EACH ROW EXECUTE FUNCTION private.guard_procurement_order_decision();
CREATE TRIGGER guard_purchase_order_approval_policy BEFORE UPDATE ON cmd_test_orders FOR EACH ROW EXECUTE FUNCTION private.guard_purchase_order_approval_policy();
CREATE TEMP TABLE cmd_results(label text,passed boolean);
GRANT SELECT ON cmd_actor,cmd_target TO authenticated;
GRANT SELECT,INSERT,UPDATE ON cmd_test_orders,cmd_results TO authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',(SELECT id FROM cmd_actor),'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE actor record; target record; order_id uuid; scenario text; amount numeric; approved boolean;
BEGIN
 SELECT * INTO STRICT actor FROM cmd_actor;
 SELECT * INTO STRICT target FROM cmd_target;
 IF NOT public.is_site_in_my_authorized_scope(target.id::text,target.country)
    OR public.is_site_in_my_authorized_scope('6c38f106-4590-4ff3-ae68-b9ab657fff99','KE')
    OR public.is_site_in_my_authorized_scope(NULL,NULL)
    OR public.is_site_in_my_authorized_scope('unknown-site',NULL) THEN
  RAISE EXCEPTION 'Country boundary test failed';
 END IF;
 INSERT INTO cmd_results VALUES('own-country allowed, foreign and unknown targets denied',true);
 BEGIN
  PERFORM public.approve_purchase_order(gen_random_uuid(),actor.id::text,actor.name,'country_managing_director','TEST');
  RAISE EXCEPTION 'Missing order was accepted';
 EXCEPTION WHEN check_violation THEN
  INSERT INTO cmd_results VALUES('Country MD reaches authenticated RPC order validation',true);
 END;
 FOREACH scenario IN ARRAY ARRAY['allowed','self','foreign','no_finance','stale_finance','same_finance_actor','country_cap','terms_changed','finance_allowed','metadata_only'] LOOP
  amount:=CASE WHEN scenario='country_cap' THEN target.country_limit+1
    WHEN scenario IN('no_finance','stale_finance','same_finance_actor','finance_allowed') THEN target.regional_limit+1 ELSE 100 END;
  INSERT INTO cmd_test_orders(supplier_name,items_count,site_id,country_code,region_code,status,total_amount,created_by,currency,finance_cleared_by_employee_id,
   finance_cleared_at,finance_cleared_amount,finance_cleared_currency)
  VALUES('Isolated test supplier',1,target.id,CASE WHEN scenario='foreign' THEN 'KE' ELSE target.country END,target.region_code,'Draft',amount,
   CASE WHEN scenario='self' THEN actor.name ELSE 'Independent test buyer' END,'ETB',
   CASE WHEN scenario='same_finance_actor' THEN actor.id
     WHEN scenario IN('stale_finance','finance_allowed') THEN gen_random_uuid() ELSE NULL END,
   CASE WHEN scenario IN('same_finance_actor','stale_finance','finance_allowed') THEN now() ELSE NULL END,
   CASE WHEN scenario='stale_finance' THEN amount-1 ELSE amount END,'ETB') RETURNING id INTO order_id;
  approved:=false;
  BEGIN
   UPDATE cmd_test_orders SET status=CASE WHEN scenario='metadata_only' THEN 'Draft' ELSE 'Approved' END,approved_by=CASE WHEN scenario='metadata_only' THEN approved_by ELSE actor.name END,
    approved_at=CASE WHEN scenario='metadata_only' THEN approved_at ELSE now() END,
    approver_role='country_managing_director',approver_employee_id=actor.id::text,approval_reason_code='TEST',
    total_amount=CASE WHEN scenario='terms_changed' THEN total_amount+1 ELSE total_amount END WHERE id=order_id;
   approved:=true;
  EXCEPTION WHEN insufficient_privilege THEN approved:=false;
  END;
  IF approved IS DISTINCT FROM (scenario IN('allowed','finance_allowed')) THEN
   RAISE EXCEPTION 'Country MD guard scenario failed: %',scenario;
  END IF;
  INSERT INTO cmd_results VALUES(scenario,true);
 END LOOP;
END;
$test$;
RESET ROLE;
CREATE TEMP TABLE cmd_budget_orders (LIKE public.purchase_orders INCLUDING DEFAULTS);
CREATE TRIGGER budget_scope BEFORE UPDATE ON cmd_budget_orders FOR EACH ROW EXECUTE FUNCTION public.enforce_regional_po_approval_scope_and_budget();
GRANT SELECT,INSERT,UPDATE ON cmd_budget_orders TO authenticated;
SET LOCAL ROLE authenticated;
DO $budget$
DECLARE target record; order_id uuid; cap numeric;
BEGIN
 SELECT * INTO STRICT target FROM cmd_target;
 SELECT monthly_procurement_budget INTO cap FROM public.regions WHERE code=target.region_code;
 INSERT INTO cmd_budget_orders(supplier_name,items_count,site_id,country_code,region_code,status,total_amount)
 VALUES('Isolated budget test',1,target.id,target.country,target.region_code,'Draft',0) RETURNING id INTO order_id;
 UPDATE cmd_budget_orders SET status='Approved' WHERE id=order_id;
 INSERT INTO cmd_results VALUES('regional budget guard accepts Country MD within country',true);
 IF cap>0 THEN
  INSERT INTO cmd_budget_orders(supplier_name,items_count,site_id,country_code,region_code,status,total_amount)
  VALUES('Isolated budget test',1,target.id,target.country,target.region_code,'Draft',cap+1) RETURNING id INTO order_id;
  BEGIN
   UPDATE cmd_budget_orders SET status='Approved' WHERE id=order_id;
   RAISE EXCEPTION 'Regional budget cap was bypassed';
  EXCEPTION WHEN check_violation THEN
   INSERT INTO cmd_results VALUES('Country MD retains regional budget cap',true);
  END;
 END IF;
END;
$budget$;
SELECT label,passed FROM cmd_results;
ROLLBACK;
