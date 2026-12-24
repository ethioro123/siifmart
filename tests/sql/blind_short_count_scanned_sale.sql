-- End-to-end receipt and POS commands using transaction-only fixture records.
BEGIN;
SET LOCAL statement_timeout='20s';

DO $$
DECLARE manager public.employees; store public.sites; origin public.sites;
  chief uuid; driver uuid:=gen_random_uuid(); product uuid:=gen_random_uuid(); job uuid:=gen_random_uuid();
  evidence uuid:=gen_random_uuid(); challenge uuid:=gen_random_uuid(); session_id uuid:=gen_random_uuid();
  sku text; object_key text; manifest jsonb;
BEGIN
  SELECT e.* INTO STRICT manager FROM public.employees e JOIN public.sites s ON s.id=e.site_id
    WHERE e.role='store_manager' AND e.status='Active' AND s.type='Store' AND s.status='Active' LIMIT 1;
  SELECT * INTO STRICT store FROM public.sites WHERE id=manager.site_id;
  UPDATE public.sites SET bonus_enabled=true WHERE id=store.id AND bonus_enabled IS DISTINCT FROM true;
  UPDATE public.system_config SET country_configs=jsonb_set(coalesce(country_configs,'{}'::jsonb),ARRAY[store.country],
    coalesce(country_configs->store.country,'{}'::jsonb)||'{"posBonusEnabled":true}'::jsonb)
    WHERE id='00000000-0000-0000-0000-000000000001' AND country_configs->store.country->'posBonusEnabled' IS DISTINCT FROM 'true'::jsonb;
  SELECT * INTO STRICT origin FROM public.sites WHERE country=store.country AND type='Warehouse' AND status='Active' LIMIT 1;
  SELECT id INTO STRICT chief FROM public.employees WHERE role='group_ceo' AND status='Active' LIMIT 1;
  sku:=store.country||'-BLIND-'||left(product::text,8);
  object_key:='synthetic-test/'||evidence::text;
  INSERT INTO public.employees(id,site_id,name,role,email,status,join_date,department,code,region_code,scope_level,job_title)
    VALUES(driver,origin.id,'Blind verification driver','driver',driver::text||'@example.invalid','Active',current_date,'Logistics',
      origin.country||'-AUDIT-'||left(driver::text,8),origin.region_code,'REGIONAL','Driver');
  INSERT INTO public.products(id,site_id,name,sku,category,price,cost_price,stock,status,unit,approval_status,batch_number)
    VALUES(product,origin.id,'Blind verification product',sku,'Grocery',750,100,0,'active','pcs','approved','BLIND-SHORT');
  manifest:=jsonb_build_array(jsonb_build_object('productId',product,'sku',sku,'name','Blind verification product',
    'expectedQty',5,'deliveredQty',5,'batchNumber','BLIND-SHORT','unit','pcs'));
  INSERT INTO public.wms_jobs(id,site_id,source_site_id,dest_site_id,country_code,type,status,priority,
    transfer_status,order_ref,line_items,items_count,assigned_to,delivery_method)
    VALUES(job,origin.id,origin.id,store.id,store.country,'TRANSFER','Pending','Normal','Delivered',
      job::text,private.strip_transfer_quantities(manifest),5,driver::text,'Internal');
  INSERT INTO private.transfer_receipt_manifests(job_id,items,site_id,country_code)
    VALUES(job,manifest,store.id,store.country);
  INSERT INTO private.custody_capture_challenges(id,stage,reference_id,site_id,country_code,employee_id,session_id,object_path)
    VALUES(challenge,'store_transfer',job,store.id,store.country,manager.id,session_id,object_key);
  INSERT INTO public.custody_evidence(id,challenge_id,stage,reference_id,site_id,country_code,employee_id,session_id,object_path,
    latitude,longitude,accuracy_m,distance_m,outcome)
    VALUES(evidence,challenge,'store_transfer',job,store.id,store.country,manager.id,session_id,object_key,0,0,0,0,'accepted');
  INSERT INTO private.custody_acceptance_pins(employee_id,pin_hash,updated_session_id)
    VALUES(manager.id,extensions.crypt('4837',extensions.gen_salt('bf')),session_id)
    ON CONFLICT(employee_id) DO UPDATE SET pin_hash=excluded.pin_hash,updated_session_id=excluded.updated_session_id;
  PERFORM set_config('test.blind.manager',manager.id::text,true);
  PERFORM set_config('test.blind.driver',driver::text,true);
  PERFORM set_config('test.blind.supervisor',chief::text,true);
  PERFORM set_config('test.blind.session',session_id::text,true);
  PERFORM set_config('test.blind.job',job::text,true);
  PERFORM set_config('test.blind.product',product::text,true);
  PERFORM set_config('test.blind.evidence',evidence::text,true);
  PERFORM set_config('test.blind.sku',sku,true);
  PERFORM set_config('test.blind.site',store.id::text,true);
  PERFORM set_config('test.blind.country',store.country,true);
END $$;

CREATE FUNCTION pg_temp.test_blind_actor(actor text, session_id text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub',actor,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','session_id',session_id)::text,true);
END $$;
SELECT pg_temp.test_blind_actor(current_setting('test.blind.manager'),current_setting('test.blind.session'));
SET LOCAL ROLE authenticated;
DO $$
DECLARE job uuid:=current_setting('test.blind.job')::uuid; v jsonb; state jsonb; blocked boolean:=false;
BEGIN
  v:=public.get_transfer_receipt_verification(job);
  ASSERT v->>'status'='awaiting_first_count' AND v->'items'->0->>'receivedQty'='0';
  ASSERT NOT (v->'items'->0 ?| ARRAY['expectedQty','deliveredQty']);
  v:=public.record_transfer_receipt_count(job,jsonb_build_array(jsonb_build_object(
    'index',0,'productId',current_setting('test.blind.product'),'receivedQty',3,'condition','Good')));
  ASSERT v->>'status'='verified' AND v->>'hasDiscrepancy'='true';
  BEGIN
    PERFORM public.accept_transfer_with_custody(job,current_setting('test.blind.evidence')::uuid,'4837');
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE '%independent supervisor approval and driver co-sign%' THEN RAISE; END IF;
    blocked:=true;
  END;
  ASSERT blocked,'Short receipt posted without signatures';
  ASSERT NOT EXISTS(SELECT FROM public.products WHERE site_id=current_setting('test.blind.site')::uuid AND sku=current_setting('test.blind.sku'));
  state:=public.get_transfer_variance(job);
  blocked:=false;
  BEGIN
    PERFORM public.sign_transfer_variance(job,'supervisor',state->>'fingerprint','Counter must not review own count');
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
  ASSERT blocked,'Counter approved own variance';
END $$;
RESET ROLE;
SELECT pg_temp.test_blind_actor(current_setting('test.blind.driver'));
SET LOCAL ROLE authenticated;
DO $$
DECLARE job uuid:=current_setting('test.blind.job')::uuid; v jsonb;
BEGIN
  v:=public.get_transfer_variance(job);
  v:=public.sign_transfer_variance(job,'driver',v->>'fingerprint','Driver confirms the recorded short count');
  ASSERT v->>'driverSigned'='true' AND v->>'approved'='false';
END $$;
RESET ROLE;
SELECT pg_temp.test_blind_actor(current_setting('test.blind.supervisor'));
SET LOCAL ROLE authenticated;
DO $$
DECLARE job uuid:=current_setting('test.blind.job')::uuid; v jsonb;
BEGIN
  v:=public.get_transfer_variance(job);
  v:=public.sign_transfer_variance(job,'supervisor',v->>'fingerprint','Independent supervisor reviewed short count');
  ASSERT v->>'driverSigned'='true' AND v->>'approved'='true';
END $$;
RESET ROLE;
SELECT pg_temp.test_blind_actor(current_setting('test.blind.manager'),current_setting('test.blind.session'));
SET LOCAL ROLE authenticated;
DO $$
DECLARE job uuid:=current_setting('test.blind.job')::uuid; v jsonb;
BEGIN
  v:=public.accept_transfer_with_custody(job,current_setting('test.blind.evidence')::uuid,'4837');
  ASSERT v->>'saved'='true' AND v->>'hasDiscrepancy'='true';
  ASSERT (SELECT sum(stock) FROM public.products WHERE site_id=current_setting('test.blind.site')::uuid
    AND sku=current_setting('test.blind.sku'))=3;
END $$;
RESET ROLE;

-- Exercise sale posting with the same entry_method value sent by the scanner UI.
SET LOCAL ROLE authenticated;
DO $$
DECLARE shift_id uuid;
BEGIN
  SELECT id INTO shift_id FROM public.shifts WHERE cashier_id=auth.uid()
    AND site_id=current_setting('test.blind.site')::uuid AND status='Open'
    ORDER BY start_time DESC LIMIT 1;
  IF shift_id IS NULL THEN
    shift_id:=gen_random_uuid();
    PERFORM public.open_counter_shift(current_setting('test.blind.site')::uuid,'Counter 1',0,shift_id);
  END IF;
  PERFORM set_config('test.blind.shift',shift_id::text,true);
  PERFORM set_config('test.blind.sale',gen_random_uuid()::text,true);
END $$;
DO $$
DECLARE site uuid:=current_setting('test.blind.site')::uuid; product uuid; sale jsonb;
BEGIN
  SELECT id INTO STRICT product FROM public.products WHERE site_id=site AND sku=current_setting('test.blind.sku');
  sale:=public.create_pos_sale_atomic(jsonb_build_object('id',current_setting('test.blind.sale'),
    'site_id',site,'shift_id',current_setting('test.blind.shift'),'payment_method','Cash','amount_tendered',2000,'type','In-Store'),
    jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'entry_method','scanned')));
  ASSERT sale->>'id'=current_setting('test.blind.sale');
  ASSERT (SELECT stock FROM public.products WHERE id=product)=2;
END $$;
RESET ROLE;
SET CONSTRAINTS ALL IMMEDIATE;
DO $$
DECLARE sale uuid:=current_setting('test.blind.sale')::uuid;
BEGIN
  ASSERT EXISTS(SELECT FROM public.sale_items WHERE sale_id=sale AND entry_method='scanned' AND quantity=1), 'Sale line did not persist scanned';
  ASSERT EXISTS(SELECT FROM private.store_performance_events WHERE sale_id=sale AND scanned_items=1 AND manual_lookup_items=0), 'Store performance did not record one scan and zero lookups';
END $$;
ROLLBACK;
SELECT 'PASS: short count blocked until driver and independent supervisor signed; accepted 3, scanned sale deducted 1, recorded 1 scan and 0 lookups' AS result;
