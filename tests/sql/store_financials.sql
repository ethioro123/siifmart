BEGIN;
SET LOCAL statement_timeout = '12s';

-- Use existing role assignments. Every amount, voucher and log in this check rolls back.
DO $$
DECLARE
    maker uuid;
    approver uuid;
    store_id uuid;
    other_store uuid;
    store_country text;
BEGIN
    SELECT e.id, s.id, s.country INTO STRICT maker, store_id, store_country
    FROM public.employees e JOIN public.sites s ON s.id = e.site_id
    WHERE e.role = 'store_manager' AND lower(e.status) = 'active' AND s.type = 'Store'
      AND s.country IN ('ET','KE')
    ORDER BY e.id LIMIT 1;
    SELECT id INTO STRICT approver FROM public.employees
    WHERE role = 'group_ceo' AND lower(status) = 'active' ORDER BY id LIMIT 1;
    SELECT id INTO STRICT other_store FROM public.sites
    WHERE id <> store_id AND type = 'Store' AND country = store_country ORDER BY id LIMIT 1;
    PERFORM set_config('test.store_maker', maker::text, true);
    PERFORM set_config('test.store_approver', approver::text, true);
    PERFORM set_config('test.store_id', store_id::text, true);
    PERFORM set_config('test.other_store_id', other_store::text, true);
    PERFORM set_config('test.store_country', store_country, true);
    PERFORM set_config('test.store_rent', gen_random_uuid()::text, true);
    PERFORM set_config('test.store_petty', gen_random_uuid()::text, true);
    INSERT INTO public.petty_cash_accounts(site_id, site_name, country_code, currency, authorized_float, current_balance)
    VALUES (store_id::text,'Test float',store_country,CASE store_country WHEN 'KE' THEN 'KES' ELSE 'ETB' END,500,500)
    ON CONFLICT (site_id,country_code) DO UPDATE SET current_balance = 500;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('test.store_maker'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('test.store_maker'),'role','authenticated')::text, true);

DO $$
DECLARE
    site uuid := current_setting('test.store_id')::uuid;
    country text := current_setting('test.store_country');
    rent_id uuid := current_setting('test.store_rent')::uuid;
    petty_id uuid := current_setting('test.store_petty')::uuid;
    before_result jsonb;
    pending_result jsonb;
    denied boolean := false;
BEGIN
    before_result := public.store_operating_results(country, site);
    ASSERT NOT (before_result ? 'profit'), 'Store manager received restricted profit';
    ASSERT jsonb_array_length(public.store_operating_results(country)->'stores') = 1;

    BEGIN
        PERFORM public.store_operating_results(country, current_setting('test.other_store_id')::uuid);
    EXCEPTION WHEN insufficient_privilege THEN denied := true;
    END;
    ASSERT denied, 'Manager accessed another store';

    denied := false;
    BEGIN
        PERFORM public.store_operating_results(CASE country WHEN 'KE' THEN 'ET' ELSE 'KE' END);
    EXCEPTION WHEN insufficient_privilege THEN denied := true;
    END;
    ASSERT denied, 'Manager accessed another country';

    ASSERT public.submit_store_expense(rent_id, site, country, 'Rent', 'Test monthly rent', 100) = rent_id;
    ASSERT public.submit_store_expense(petty_id, site, country, 'Other', 'Test cleaning supplies', 40, 'Test payee', 'Cleaning_Supplies') = petty_id;
    ASSERT public.submit_store_expense(petty_id, site, country, 'Other', 'Test cleaning supplies', 40, 'Test payee', 'Cleaning_Supplies') = petty_id;

    pending_result := public.store_operating_results(country, site);
    ASSERT (pending_result->>'pending')::integer = (before_result->>'pending')::integer + 2, 'Retry duplicated a request';
    ASSERT pending_result->'rent' = before_result->'rent' AND pending_result->'other' = before_result->'other',
        'Pending spending entered store costs';
    ASSERT (SELECT current_balance FROM public.petty_cash_accounts WHERE site_id = site::text AND country_code = country) = 500,
        'Petty cash debited before approval';
    PERFORM set_config('test.result_before', before_result::text, true);

    denied := false;
    BEGIN
        PERFORM public.decide_expense(rent_id, 'Approved', 'Test maker approval must fail');
    EXCEPTION WHEN OTHERS THEN denied := true;
    END;
    ASSERT denied, 'Maker approved their expense';

    UPDATE public.petty_cash_accounts SET current_balance = 0 WHERE site_id = site::text AND country_code = country;
    ASSERT NOT FOUND, 'Store manager changed the float directly';
END $$;

SELECT set_config('request.jwt.claim.sub', current_setting('test.store_approver'), true);
SELECT set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('test.store_approver'),'role','authenticated')::text, true);

DO $$
DECLARE
    site uuid := current_setting('test.store_id')::uuid;
    country text := current_setting('test.store_country');
    rent_id uuid := current_setting('test.store_rent')::uuid;
    petty_id uuid := current_setting('test.store_petty')::uuid;
    result jsonb;
    before_result jsonb := current_setting('test.result_before')::jsonb;
    denied boolean := false;
BEGIN
    BEGIN
        PERFORM public.settle_expense(petty_id, 'TEST-RECEIPT');
    EXCEPTION WHEN OTHERS THEN denied := true;
    END;
    ASSERT denied, 'Petty cash paid without approval';

    PERFORM public.decide_expense(rent_id, 'Approved', 'Test independent rent approval');
    PERFORM public.decide_expense(petty_id, 'Approved', 'Test independent petty cash approval');
    ASSERT (SELECT current_balance FROM public.petty_cash_accounts WHERE site_id = site::text AND country_code = country) = 500,
        'Approval debited the float before settlement';
    PERFORM public.settle_expense(petty_id, 'TEST-RECEIPT');

    result := public.store_operating_results(country, site);
    ASSERT result ? 'profit', 'Authorized executive cannot read the profit metric';
    ASSERT (result->>'rent')::numeric = (before_result->>'rent')::numeric + 100;
    ASSERT (result->>'other')::numeric = (before_result->>'other')::numeric + 40;
    ASSERT (result->>'pending')::integer = (before_result->>'pending')::integer;
    ASSERT (SELECT current_balance FROM public.petty_cash_accounts WHERE site_id = site::text AND country_code = country) = 460;
    ASSERT (SELECT status FROM public.petty_cash_vouchers WHERE expense_id = petty_id) = 'Approved';
    ASSERT NOT has_function_privilege('anon','public.store_operating_results(text,uuid,integer,integer)','EXECUTE');
END $$;

-- Check the profit calculation with an approved labor cost and its separate payment voucher.
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
DO $$
DECLARE
    site uuid := current_setting('test.store_id')::uuid;
    country text := current_setting('test.store_country');
    maker uuid := current_setting('test.store_maker')::uuid;
    approver uuid := current_setting('test.store_approver')::uuid;
    checker uuid;
    sale_id uuid := gen_random_uuid();
    payroll_voucher uuid := gen_random_uuid();
    payroll_id text := gen_random_uuid()::text;
    business_day date := (date_trunc('month', now() AT TIME ZONE 'Africa/Nairobi') - interval '1 month')::date;
BEGIN
    SELECT id INTO STRICT checker FROM public.employees
    WHERE role = 'country_managing_director' AND lower(status) = 'active' ORDER BY id LIMIT 1;
    INSERT INTO public.sales(id,site_id,country_code,sale_date,subtotal,tax,total,payment_method,status)
    VALUES(sale_id,site,country,(business_day + 4)::timestamp AT TIME ZONE 'Africa/Nairobi',100,20,120,'Cash','Completed');
    INSERT INTO public.sale_items(sale_id,product_name,quantity,price,cost_price)
    VALUES(sale_id,'Test store item',1,100,30);

    PERFORM set_config('siifmart.payroll_command',payroll_id,true);
    INSERT INTO public.expenses(id,site_id,country_code,expense_date,category,description,amount,status,created_by_id,approved_by_id,approved_at)
    VALUES(payroll_voucher,site,country,business_day + 3,'Payroll','Test approved payroll payable',35,'Approved',maker,approver,now());
    INSERT INTO public.payroll_runs(id,period,site_id,country_code,employee_count,total_gross_salaries,total_bonuses,total_deductions,
        total_net_payout,status,initiated_by,initiated_by_role,initiated_by_id,hr_approved_by_id,finance_approved_by_id,expense_id)
    VALUES(payroll_id,to_char(business_day,'FMMonth YYYY'),site::text,country,2,40,5,10,35,'prepared',
        'Test maker','store_manager',maker,checker,approver,payroll_voucher::text);
    PERFORM set_config('siifmart.payroll_command','',true);
END $$;

SELECT set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.store_approver'),'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE result jsonb;
BEGIN
    result := public.store_operating_results(current_setting('test.store_country'),current_setting('test.store_id')::uuid,1);
    ASSERT (result->>'sales')::numeric = 100, 'Sales must exclude tax';
    ASSERT (result->>'employee')::numeric = 45, 'Labor must use gross salaries plus bonuses';
    ASSERT (result->>'profit')::numeric = 25, 'Profit must deduct item costs and labor once';
END $$;

ROLLBACK;
SELECT 'PASS: site and country scope, profit visibility, independent approvals, pending costs, atomic cash settlement, and profit without double-counted payroll' AS result;
