BEGIN;

ALTER TABLE public.petty_cash_vouchers
    ADD COLUMN IF NOT EXISTS expense_id uuid UNIQUE REFERENCES public.expenses(id);

-- These records are written by the approved workflows. Keep the existing read policies.
DROP POLICY IF EXISTS petty_cash_vouchers_write_finance ON public.petty_cash_vouchers;
DROP POLICY IF EXISTS petty_cash_accounts_write_finance ON public.petty_cash_accounts;
DROP POLICY IF EXISTS petty_cash_replenishments_write_finan ON public.petty_cash_replenishments;
CREATE POLICY petty_cash_replenishments_submit ON public.petty_cash_replenishments
    FOR INSERT TO authenticated WITH CHECK (
        status = 'Requested' AND requested_by_id = (SELECT auth.uid()) AND amount_requested > 0
        AND approved_by_id IS NULL AND approved_by_name IS NULL AND approved_at IS NULL AND bank_reference IS NULL
        AND public.normalize_role(public.get_my_role()) IN (
            'store_manager','group_ceo','group_cfo','country_managing_director',
            'country_finance_director','regional_finance_manager','country_operations_director'
        )
        AND private.finance_site_scope(site_id, country_code)
    );

-- The previous application used this separate balance mutation after inserting a voucher.
DO $$
DECLARE fn regprocedure;
BEGIN
    FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p
              WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'decrement_petty_cash_balance'
    LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    END LOOP;
END $$;

CREATE OR REPLACE FUNCTION private.submit_store_expense(
    p_request uuid, p_site uuid, p_country text, p_category text, p_description text, p_amount numeric,
    p_payee text, p_petty_category text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    actor public.employees%ROWTYPE;
    site public.sites%ROWTYPE;
    actor_role text;
    actor_country text;
    expense_category text;
    expense_description text;
    payee text := nullif(btrim(p_payee), '');
    cleaned_description text := btrim(p_description);
    expense_day date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
    voucher_number text := 'PCV-' || upper(replace(p_request::text, '-', ''));
BEGIN
    SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND lower(status) = 'active';
    SELECT * INTO site FROM public.sites WHERE id = p_site AND type = 'Store' AND country = p_country;
    SELECT country INTO actor_country FROM public.sites WHERE id = actor.site_id;
    actor_role := public.normalize_role(actor.role);
    IF actor.id IS NULL OR site.id IS NULL OR p_country NOT IN ('ET','KE')
       OR (actor_role <> 'group_ceo' AND actor_country IS DISTINCT FROM p_country)
       OR NOT coalesce(CASE
           WHEN actor_role IN ('store_manager','assistant_store_manager') THEN actor.site_id = p_site
           WHEN actor_role IN ('group_ceo','group_cfo','country_managing_director','country_finance_director',
                               'country_operations_director','regional_finance_manager','regional_operations_manager',
                               'accountant','treasury_officer') THEN private.finance_site_scope(p_site::text,p_country)
           ELSE false END, false) THEN
        RAISE EXCEPTION 'Expense submission is outside your scope' USING ERRCODE = '42501';
    END IF;
    IF p_request IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 999999999999
       OR p_amount <> round(p_amount, 2) OR cleaned_description IS NULL
       OR length(cleaned_description) NOT BETWEEN 5 AND 750 THEN
        RAISE EXCEPTION 'Enter a positive amount and describe the expense';
    END IF;

    IF p_petty_category IS NULL THEN
        IF p_category IS NULL OR p_category NOT IN ('Rent','Utilities','Maintenance','Other') THEN
            RAISE EXCEPTION 'Choose a valid store expense category';
        END IF;
        expense_category := p_category;
        expense_description := cleaned_description;
    ELSE
        IF payee IS NULL OR length(payee) > 120 OR p_petty_category NOT IN (
            'Local_Transit','Cleaning_Supplies','Emergency_Repair','Staff_Refreshment','Other'
        ) THEN RAISE EXCEPTION 'Enter a petty cash category and payee'; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.petty_cash_accounts a WHERE a.site_id = p_site::text AND a.country_code = p_country) THEN
            RAISE EXCEPTION 'Petty cash is unavailable for this store';
        END IF;
        expense_category := 'Other';
        expense_description := 'Petty cash ' || voucher_number || ' · ' || payee || ' · ' || cleaned_description;
    END IF;

    INSERT INTO public.expenses(id,site_id,country_code,expense_date,category,description,amount,status,created_by_id,created_by_name)
    VALUES(p_request,p_site,p_country,expense_day,expense_category,expense_description,p_amount,'Pending',actor.id,actor.name)
    ON CONFLICT (id) DO NOTHING;
    IF NOT FOUND THEN
        IF NOT EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = p_request AND e.site_id = p_site
            AND e.country_code = p_country AND e.created_by_id = actor.id AND e.category = expense_category
            AND e.description = expense_description AND e.amount = p_amount)
           OR (p_petty_category IS NOT NULL AND NOT EXISTS (
               SELECT 1 FROM public.petty_cash_vouchers v WHERE v.expense_id = p_request AND v.category = p_petty_category
           )) THEN
            RAISE EXCEPTION 'This request reference is already in use';
        END IF;
        RETURN p_request;
    END IF;

    IF p_petty_category IS NOT NULL THEN
        INSERT INTO public.petty_cash_vouchers(voucher_number,site_id,country_code,voucher_date,category,description,
            amount,receipt_attached,paid_to,created_by_id,created_by_name,status,expense_id)
        VALUES(voucher_number,p_site::text,p_country,expense_day,p_petty_category,cleaned_description,
            p_amount,false,payee,actor.id,actor.name,'Draft',p_request);
    END IF;

    INSERT INTO public.system_logs(user_name,action,module,details,site_id,country_code)
    VALUES(actor.name,'EXPENSE_REQUESTED','Financials',
           jsonb_build_object('expense_id',p_request,'amount',p_amount,'petty_cash',p_petty_category IS NOT NULL)::text,
           p_site,p_country);
    RETURN p_request;
END $$;

CREATE OR REPLACE FUNCTION public.submit_store_expense(
    p_request uuid, p_site uuid, p_country text, p_category text, p_description text, p_amount numeric,
    p_payee text DEFAULT NULL, p_petty_category text DEFAULT NULL
) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path = ''
RETURN private.submit_store_expense(p_request,p_site,p_country,p_category,p_description,p_amount,p_payee,p_petty_category);

REVOKE ALL ON FUNCTION private.submit_store_expense(uuid,uuid,text,text,text,numeric,text,text),
    public.submit_store_expense(uuid,uuid,text,text,text,numeric,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.submit_store_expense(uuid,uuid,text,text,text,numeric,text,text),
    public.submit_store_expense(uuid,uuid,text,text,text,numeric,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.apply_store_spending_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE voucher public.petty_cash_vouchers%ROWTYPE;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.category = 'Payroll' AND (
            NEW.status <> 'Approved' OR nullif(current_setting('siifmart.payroll_command', true), '') IS NULL
        ) THEN
            RAISE EXCEPTION 'Submit payroll through its dual approval workflow' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.category = 'Payroll' AND (OLD.category IS DISTINCT FROM NEW.category
        OR (OLD.status = 'Pending' AND NEW.status = 'Approved')) THEN
        RAISE EXCEPTION 'Submit payroll through its dual approval workflow' USING ERRCODE = '42501';
    END IF;

    IF EXISTS (SELECT 1 FROM public.payroll_runs r WHERE r.expense_id = OLD.id::text
               AND r.site_id = OLD.site_id::text AND r.country_code = OLD.country_code)
       AND NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status <> 'Paid' OR nullif(current_setting('siifmart.payroll_command', true), '') IS NULL THEN
            RAISE EXCEPTION 'Use the payroll workflow for this expense' USING ERRCODE = '42501';
        END IF;
    END IF;

    SELECT * INTO voucher FROM public.petty_cash_vouchers WHERE expense_id = OLD.id FOR UPDATE;
    IF NOT FOUND THEN RETURN NEW; END IF;
    IF ROW(NEW.amount, NEW.category, NEW.expense_date, NEW.description)
       IS DISTINCT FROM ROW(OLD.amount, OLD.category, OLD.expense_date, OLD.description) THEN
        RAISE EXCEPTION 'Petty cash request evidence cannot be edited';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;

    IF NEW.status = 'Paid' THEN
        IF OLD.status <> 'Approved' OR voucher.status <> 'Draft' OR auth.uid() IS NULL
           OR auth.uid() = OLD.created_by_id OR OLD.approved_by_id IS NULL OR OLD.approved_at IS NULL
           OR OLD.approved_by_id = OLD.created_by_id OR OLD.amount <> voucher.amount
           OR OLD.site_id::text <> voucher.site_id OR OLD.country_code <> voucher.country_code THEN
            RAISE EXCEPTION 'Approved petty cash evidence and an independent settlement recorder are required';
        END IF;
        UPDATE public.petty_cash_accounts
        SET current_balance = current_balance - voucher.amount
        WHERE site_id = voucher.site_id AND country_code = voucher.country_code AND current_balance >= voucher.amount;
        IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient petty cash funds for settlement'; END IF;
        UPDATE public.petty_cash_vouchers SET status = 'Approved' WHERE id = voucher.id;
    ELSIF NEW.status IN ('Rejected','Voided') THEN
        IF OLD.status = 'Paid' THEN RAISE EXCEPTION 'Settled petty cash must be reconciled before any correction'; END IF;
        UPDATE public.petty_cash_vouchers SET status = 'Voided' WHERE id = voucher.id;
    END IF;
    RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION private.apply_store_spending_transition() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER store_spending_transition BEFORE INSERT OR UPDATE ON public.expenses
    FOR EACH ROW EXECUTE FUNCTION private.apply_store_spending_transition();

COMMIT;
