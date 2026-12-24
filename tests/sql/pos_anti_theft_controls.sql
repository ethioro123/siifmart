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
    adjustment uuid := gen_random_uuid();
    drop_id uuid := gen_random_uuid();
    site_number_seed integer := 900000000 + floor(random()*100000000)::integer;
    region text;
    approval uuid;
    void_approval uuid;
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

    PERFORM set_config('request.jwt.claim.sub',cashier::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',cashier)::text,true);
    SET LOCAL ROLE authenticated;
    sale := jsonb_build_object('id',receipt,'site_id',site,'shift_id',counter,
        'payment_method','Cash','amount_tendered',1000,'type','In-Store','sync_origin','offline_queue');
    BEGIN
        PERFORM public.create_pos_sale_atomic(sale,items);
        RAISE EXCEPTION 'Receipt accepted without an open counter';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    saved := public.open_counter_shift(site,'Counter 1',100,counter);
    ASSERT saved->>'cashier_id'=cashier::text;
    ASSERT (public.counter_shift_summary(counter)->>'blind')::boolean;
    BEGIN
        PERFORM public.create_pos_sale_atomic(sale||jsonb_build_object('shift_id',gen_random_uuid()),items);
        RAISE EXCEPTION 'Receipt accepted with a different counter';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    saved := public.create_pos_sale_atomic(sale,items);
    ASSERT saved->>'shift_id'=counter::text AND saved->>'cashier_id'=cashier::text;
    ASSERT public.create_pos_sale_atomic(sale,items)->>'id'=receipt::text;
    ASSERT public.return_sale_lookup(saved->>'receipt_number',site,'ET')->>'id'=receipt::text;
    SELECT id INTO sale_item FROM public.sale_items WHERE sale_id=receipt;
    saved := public.submit_fulfillment_return(cash_return,receipt,site,'ET',
        jsonb_build_array(jsonb_build_object('saleItemId',sale_item,'quantity',1,'reason','Rollback return',
            'condition','New / Sealed','action','Restock')),
        'CASH',NULL,jsonb_build_object('supervisorVerified',true,'hqOtpVerified',true));
    ASSERT saved->>'status'='pending';
    BEGIN
        PERFORM public.decide_fulfillment_return(cash_return,true,'Requester cannot approve');
        RAISE EXCEPTION 'A return requester approved their own refund';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    ASSERT public.consume_pos_drawer_or_void(receipt,'cash_sale');
    ASSERT NOT public.consume_pos_drawer_or_void(receipt,'cash_sale');
    saved := public.request_counter_drop(counter,20,'TEST-BAG','Rollback test',drop_id);
    ASSERT saved->>'status'='pending_supervisor' AND saved->>'supervisor_id' IS NULL;

    approval := public.request_pos_supervisor_approval(site,'no_sale_drawer_kick','change_making',NULL,0);
    void_approval := public.request_pos_supervisor_approval(site,'cart_void','customer_walkout','Test cart',100);
    ASSERT NOT public.consume_pos_drawer_or_void(approval,'no_sale_drawer_kick');
    BEGIN
        PERFORM public.approve_pos_supervisor_request(approval);
        RAISE EXCEPTION 'Cashier approved their own request';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub',other_manager::text,true);
    BEGIN
        PERFORM public.approve_pos_supervisor_request(approval);
        RAISE EXCEPTION 'Approval from another country was accepted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub',manager::text,true);
    ASSERT public.approve_pos_supervisor_request(approval)=approval;
    ASSERT public.approve_pos_supervisor_request(void_approval)=void_approval;
    ASSERT NOT public.consume_pos_drawer_or_void(approval,'no_sale_drawer_kick');
    ASSERT public.approve_counter_drop(drop_id)->>'status'='deposited_in_safe';

    BEGIN
        UPDATE public.products SET stock=8 WHERE id=product;
        RAISE EXCEPTION 'Direct manager stock adjustment was accepted';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    INSERT INTO public.inventory_requests(id,product_id,product_name,product_sku,site_id,country_code,region_code,
       change_type,requested_by,requested_by_employee_id,status,adjustment_type,adjustment_qty,adjustment_reason)
    VALUES(adjustment,product::text,'Test cooking oil','ET-TEST-'||left(product::text,8),site::text,'ET',region,
       'stock_adjustment','POS test manager',manager,'pending','IN',2,'Rollback count evidence');

    PERFORM set_config('request.jwt.claim.sub',operations::text,true);
    ASSERT public.apply_inventory_stock_request(adjustment)->>'saved'='true';
    ASSERT public.apply_inventory_stock_request(adjustment)->>'saved'='true';

    PERFORM set_config('request.jwt.claim.sub',cashier::text,true);
    ASSERT NOT public.consume_pos_drawer_or_void(void_approval,'no_sale_drawer_kick');
    ASSERT public.consume_pos_drawer_or_void(void_approval,'cart_void');
    ASSERT NOT public.consume_pos_drawer_or_void(void_approval,'cart_void');
    ASSERT public.consume_pos_drawer_or_void(approval,'no_sale_drawer_kick');
    ASSERT NOT public.consume_pos_drawer_or_void(approval,'no_sale_drawer_kick');
    saved := public.submit_counter_count(counter,'{"100":1}','Rollback test');
    ASSERT (saved->>'cash_sales')::numeric > 0;
    ASSERT (saved->>'expected_cash')::numeric = 100 + (saved->>'cash_sales')::numeric - 20;
    ASSERT saved->>'status'='Closed';
    ASSERT public.create_pos_sale_atomic(sale,items)->>'id'=receipt::text;
    BEGIN
        PERFORM public.create_pos_sale_atomic(sale||jsonb_build_object('id',gen_random_uuid()),items);
        RAISE EXCEPTION 'A closed drawer accepted another receipt';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    PERFORM set_config('request.jwt.claim.sub',manager::text,true);
    ASSERT public.decide_fulfillment_return(cash_return,true,'Independent return review')->>'status'='approved';
    BEGIN
        PERFORM public.settle_fulfillment_return(cash_return,'CASH','TEST-REF','Rollback test',NULL);
        RAISE EXCEPTION 'A store manager settled a cash refund';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    PERFORM set_config('request.jwt.claim.sub',finance::text,true);
    ASSERT public.settle_fulfillment_return(cash_return,'CASH','TEST-REF','Rollback test',NULL)->>'status'='settled';
    RESET ROLE;
    ASSERT (SELECT stock FROM public.products WHERE id=product)=11;
    ASSERT (SELECT count(*) FROM public.stock_movements
            WHERE product_id=product AND reason LIKE 'Approved adjustment '||adjustment||':%')=1;
    ASSERT (SELECT count(*) FROM public.pos_supervisory_overrides WHERE id=approval AND supervisor_id=manager::text)=1;
    ASSERT (SELECT NOT supervisor_pin_verified AND NOT hq_otp_verified
            FROM public.fulfillment_return_requests WHERE id=cash_return);
END $$;
ROLLBACK;
SELECT 'PASS: supervisor approval, receipt attribution, blind reconciliation and independent stock posting' AS result;
