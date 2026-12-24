-- Run inside a transaction and roll back all fixtures and transactions.
BEGIN;
SET LOCAL statement_timeout='20s';
DO $$
DECLARE
    site uuid := gen_random_uuid();
    other_site uuid := gen_random_uuid();
    cashier uuid := gen_random_uuid();
    manager uuid := gen_random_uuid();
    other_manager uuid := gen_random_uuid();
    operations uuid := gen_random_uuid();
    finance uuid := gen_random_uuid();
    product uuid := gen_random_uuid();
    counter uuid := gen_random_uuid();
    receipt uuid := gen_random_uuid();
    cash_return uuid := gen_random_uuid();
    sale_item uuid;
    executive uuid;
    warehouse uuid := gen_random_uuid();
    dc uuid := gen_random_uuid();
    hq uuid := gen_random_uuid();
    dc_worker uuid := gen_random_uuid();
    dc_job uuid := gen_random_uuid();
    warehouse_worker uuid := gen_random_uuid();
    warehouse_job uuid := gen_random_uuid();
    site_number_seed integer := 900000000 + floor(random()*100000000)::integer;
    region text;
    saved jsonb;
    sale jsonb;
    items jsonb := jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1));
BEGIN
    PERFORM set_config('request.jwt.claim.sub','',true);
    PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
    SELECT code INTO region FROM public.regions WHERE country='ET' AND code ~ '^[A-Za-z]{3}$' ORDER BY code LIMIT 1;
    INSERT INTO public.sites(id,code,name,country,currency,type,status,terminal_count,site_number,region_code)
    VALUES (site,'ET-TEST-'||left(site::text,8),'POS test store','ET','ETB','Store','Active',1,site_number_seed,
            region),
           (other_site,'KE-TEST-'||left(other_site::text,8),'Other POS test store','KE','KES','Store','Active',1,site_number_seed+1,
            (SELECT code FROM public.regions WHERE country='KE' AND code ~ '^[A-Za-z]{3}$' ORDER BY code LIMIT 1));
    INSERT INTO public.employees(id,name,email,role,status,site_id,job_title,join_date) VALUES
      (cashier,'POS test cashier',cashier||'@example.invalid','cashier','Active',site,'Cashier',current_date),
      (manager,'POS test manager',manager||'@example.invalid','store_manager','Active',site,'Store Manager',current_date),
      (other_manager,'POS test other manager',other_manager||'@example.invalid','store_manager','Active',other_site,'Store Manager',current_date),
      (operations,'POS test operations',operations||'@example.invalid','regional_operations_manager','Active',site,'Regional Operations Manager',current_date),
      (finance,'POS test finance',finance||'@example.invalid','regional_finance_manager','Active',site,'Regional Finance Manager',current_date);
    INSERT INTO public.products(id,site_id,sku,name,category,stock,price,cost_price,status,approval_status)
    VALUES(product,site,'ET-TEST-'||left(product::text,8),'Test cooking oil','Food',10,100,60,'active','approved');

    SELECT id INTO executive FROM public.employees WHERE role='group_ceo' AND lower(status)='active' LIMIT 1;
    ASSERT executive IS NOT NULL;
    INSERT INTO public.sites(id,code,name,country,currency,type,status,site_number)
    VALUES (warehouse,'ET-WH-'||left(warehouse::text,8),'Points warehouse','ET','ETB','Warehouse','Active',site_number_seed+2),
           (dc,'ET-DC-'||left(dc::text,8),'Points distribution center','ET','ETB','Distribution Center','Active',site_number_seed+3),
           (hq,'ET-HQ-'||left(hq::text,8),'Points administration','ET','ETB','Administration','Active',site_number_seed+4);
    INSERT INTO public.employees(id,name,email,role,status,site_id,job_title,join_date)
    VALUES (dc_worker,'Points picker',dc_worker||'@example.invalid','picker','Active',dc,'Picker',current_date),
           (warehouse_worker,'Points warehouse picker',warehouse_worker||'@example.invalid','picker','Active',warehouse,'Picker',current_date);
    PERFORM set_config('request.jwt.claim.sub',executive::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',executive)::text,true);
    SET LOCAL ROLE authenticated;
    PERFORM public.save_country_bonus_settings('ET','store','{"posBonusEnabled":true,"storeProfitPerPoint":10,"storeCommissionPerPoint":5,"storeManagerShare":35}');
    PERFORM public.save_country_bonus_settings('ET','participation','{"bonusEnabled":false}');
    PERFORM public.save_country_bonus_settings('ET','participation','{"dcPointsEnabled":true}');
    PERFORM public.save_country_bonus_settings('KE','participation','{"posBonusEnabled":false}');
    RESET ROLE;
    ASSERT private.workplace_points_enabled(site);
    ASSERT NOT private.workplace_points_enabled(other_site);
    ASSERT NOT private.workplace_points_enabled(warehouse);
    ASSERT private.workplace_points_enabled(dc);
    ASSERT NOT private.workplace_points_enabled(hq);
    PERFORM set_config('request.jwt.claim.sub','',true);
    PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
    INSERT INTO public.wms_jobs(id,type,priority,items_count,country_code,site_id,assigned_to,completed_by,status,completed_at,line_items)
    VALUES(dc_job,'PICK','Normal',1,'ET',dc,dc_worker::text,dc_worker::text,'Completed',clock_timestamp(),'[{"status":"Picked","pickedQty":1}]'),
          (warehouse_job,'PICK','Normal',1,'ET',warehouse,warehouse_worker::text,warehouse_worker::text,'Completed',clock_timestamp(),'[{"status":"Picked","pickedQty":1}]');
    PERFORM set_config('request.jwt.claim.sub',executive::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',executive)::text,true);
    SET LOCAL ROLE authenticated;
    saved := public.award_completed_warehouse_job(dc_job);
    ASSERT (saved->>'total_points')::integer>0;
    ASSERT public.award_completed_warehouse_job(dc_job)=saved;
    ASSERT public.award_completed_warehouse_job(warehouse_job) IS NULL;
    RESET ROLE;
    BEGIN
        INSERT INTO public.points_transactions(employee_id,points,type,description)
        VALUES(manager::text,10,'BONUS','Rollback test');
        RAISE EXCEPTION 'A store manager received warehouse worker points';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;

    PERFORM set_config('request.jwt.claim.sub',cashier::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',cashier)::text,true);
    SET LOCAL ROLE authenticated;
    BEGIN
        PERFORM public.save_country_bonus_settings('ET','participation','{"posBonusEnabled":false}');
        RAISE EXCEPTION 'Cashier changed the workplace points policy';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    PERFORM public.open_counter_shift(site,'Counter 1',100,counter);
    sale := jsonb_build_object('id',receipt,'site_id',site,'shift_id',counter,'payment_method','Cash','amount_tendered',1000,'type','In-Store');
    saved := public.create_pos_sale_atomic(sale,items);
    ASSERT public.create_pos_sale_atomic(sale,items)->>'id'=receipt::text;
    RESET ROLE;
    SET CONSTRAINTS ALL IMMEDIATE;
    ASSERT (SELECT count(*) FROM private.store_performance_events WHERE sale_id=receipt)=1;
    ASSERT (SELECT points FROM private.store_performance_events WHERE sale_id=receipt)>0;
    PERFORM set_config('request.jwt.claim.sub',manager::text,true);
    SET LOCAL ROLE authenticated;
    saved := public.read_store_performance(site,'ET');
    ASSERT (saved->>'points')::integer>0 AND (saved->>'managerEstimate')::numeric>0;
    BEGIN
        PERFORM public.read_store_performance(other_site,'KE');
        RAISE EXCEPTION 'Manager read performance across countries';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    RESET ROLE;
    PERFORM set_config('request.jwt.claim.sub',cashier::text,true);
    SET LOCAL ROLE authenticated;
    SELECT id INTO sale_item FROM public.sale_items WHERE sale_id=receipt;
    saved := public.submit_fulfillment_return(cash_return,receipt,site,'ET',
        jsonb_build_array(jsonb_build_object('saleItemId',sale_item,'quantity',1,'reason','Rollback points return',
            'condition','Damaged','action','Discard')),'CASH',NULL,NULL);
    ASSERT saved->>'status'='pending';
    PERFORM set_config('request.jwt.claim.sub',manager::text,true);
    ASSERT public.decide_fulfillment_return(cash_return,true,'Independent review of test return')->>'status'='approved';
    PERFORM set_config('request.jwt.claim.sub',finance::text,true);
    ASSERT public.settle_fulfillment_return(cash_return,'CASH','TEST-RETURN',NULL,NULL)->>'status'='settled';
    saved:=public.read_store_performance(site,'ET');
    ASSERT (saved->>'points')::integer=0 AND jsonb_array_length(saved->'rows')=2;
    RESET ROLE;
END $$;
ROLLBACK;
SELECT 'PASS: workplace controls, scoped settings, verified receipt points and return reversals' AS result;
