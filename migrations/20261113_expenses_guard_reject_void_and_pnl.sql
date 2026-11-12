-- Migration: Harden expenses state machine ('Paid'/'Voided' trigger guard + settle_expense/void_expense RPCs)
-- and filter P&L metrics in get_financial_metrics() strictly to Approved/Paid expenses.

BEGIN;

-- 1. Align expenses_update_lead RLS with executive/country roles checked by guard_expense_review()
DROP POLICY IF EXISTS expenses_update_lead ON public.expenses;
CREATE POLICY expenses_update_lead ON public.expenses
FOR UPDATE TO public
USING (
  lower(public.get_my_role()) = ANY (ARRAY[
    'group_ceo'::text,
    'group_cfo'::text,
    'country_managing_director'::text,
    'country_finance_director'::text,
    'country_operations_director'::text,
    'cfo'::text,
    'regional_finance_manager'::text,
    'regional_operations_manager'::text,
    'area_operations_manager'::text
  ])
  AND private.finance_site_scope(site_id::text, country_code::text)
)
WITH CHECK (
  lower(public.get_my_role()) = ANY (ARRAY[
    'group_ceo'::text,
    'group_cfo'::text,
    'country_managing_director'::text,
    'country_finance_director'::text,
    'country_operations_director'::text,
    'cfo'::text,
    'regional_finance_manager'::text,
    'regional_operations_manager'::text,
    'area_operations_manager'::text
  ])
  AND private.finance_site_scope(site_id::text, country_code::text)
);

-- 2. Harden guard_expense_review() to govern ALL transitions (Approved, Rejected, Paid, Voided) & immutability
CREATE OR REPLACE FUNCTION public.guard_expense_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  actor public.employees%ROWTYPE;
  actor_role text;
  regional_limit numeric;
  country_limit numeric;
BEGIN
  IF (auth.jwt()->>'role') = 'service_role'
     OR (auth.uid() IS NULL AND session_user IN ('postgres', 'supabase_admin')) THEN
    RETURN NEW;
  END IF;

  SELECT *
    INTO actor
    FROM public.employees
   WHERE id = auth.uid() AND lower(coalesce(status, 'active')) = 'active'
   LIMIT 1;

  IF NOT FOUND OR actor.id IS NULL THEN
    RAISE EXCEPTION 'Active reviewer required';
  END IF;

  actor_role := public.normalize_role(actor.role);

  IF NEW.created_by_id IS DISTINCT FROM OLD.created_by_id
     OR NEW.site_id IS DISTINCT FROM OLD.site_id
     OR NEW.country_code IS DISTINCT FROM OLD.country_code THEN
    RAISE EXCEPTION 'Expense evidence cannot change during review';
  END IF;

  -- Non-status edits
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    IF OLD.status <> 'Pending'
       AND coalesce(pg_catalog.current_setting('siifmart.payroll_command', true), '') = '' THEN
      IF NEW.amount IS DISTINCT FROM OLD.amount
         OR NEW.category IS DISTINCT FROM OLD.category
         OR NEW.description IS DISTINCT FROM OLD.description
         OR NEW.expense_date IS DISTINCT FROM OLD.expense_date
         OR NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id
         OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
         OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
         OR NEW.payment_ref IS DISTINCT FROM OLD.payment_ref
         OR NEW.void_reason IS DISTINCT FROM OLD.void_reason
         OR NEW.voided_by_id IS DISTINCT FROM OLD.voided_by_id
         OR NEW.voided_by_name IS DISTINCT FROM OLD.voided_by_name
         OR NEW.voided_at IS DISTINCT FROM OLD.voided_at THEN
        RAISE EXCEPTION 'Only pending expenses may be edited before review';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- Status transition: Pending -> Approved | Rejected (must come from decide_expense)
  IF NEW.status IN ('Approved', 'Rejected') THEN
    IF actor_role NOT IN (
         'group_ceo', 'group_cfo', 'cfo', 'country_managing_director',
         'country_finance_director', 'country_operations_director',
         'regional_finance_manager', 'regional_operations_manager'
       )
       OR NOT public.is_site_in_my_authorized_scope(OLD.site_id::text, OLD.country_code) THEN
      RAISE EXCEPTION 'Expense review denied';
    END IF;

    IF OLD.status <> 'Pending' THEN
      RAISE EXCEPTION 'Expense is no longer pending';
    END IF;

    IF OLD.created_by_id = actor.id
       OR lower(trim(coalesce(OLD.created_by_name, ''))) = lower(trim(actor.name)) THEN
      RAISE EXCEPTION 'Independent reviewer required';
    END IF;

    IF NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.expense_date IS DISTINCT FROM OLD.expense_date THEN
      RAISE EXCEPTION 'Expense evidence cannot change during review';
    END IF;

    SELECT COALESCE(r.autonomous_expense_limit, c.expense_regional_limit), c.expense_country_limit
      INTO regional_limit, country_limit
      FROM public.country_governance_limits c
      LEFT JOIN public.regions r
        ON r.code = OLD.region_code AND upper(r.country) = upper(OLD.country_code)
     WHERE upper(c.country_code) = upper(OLD.country_code);

    IF regional_limit IS NULL OR country_limit IS NULL THEN
      RAISE EXCEPTION 'Expense limits are unavailable';
    END IF;

    IF coalesce(OLD.escalated_to_ceo, false) OR OLD.amount > country_limit THEN
      IF actor_role NOT IN ('group_ceo', 'group_cfo', 'cfo') THEN
        RAISE EXCEPTION 'Group Finance or CEO required';
      END IF;
    ELSIF actor_role IN ('regional_finance_manager', 'regional_operations_manager') THEN
      IF OLD.amount > regional_limit THEN
        RAISE EXCEPTION 'Country sign-off required';
      END IF;
    END IF;

    IF coalesce(pg_catalog.current_setting('siifmart.expense_review_reason', true), '') = '' THEN
      RAISE EXCEPTION 'Use the expense decision function with a reason';
    END IF;

    IF NEW.status = 'Approved' THEN
      NEW.approved_by_id := actor.id;
      NEW.approved_by := actor.name;
      NEW.approved_at := now();
    END IF;

    NEW.updated_at := now();

    INSERT INTO public.system_logs(user_name, action, module, details, site_id, country_code)
    VALUES (
      actor.name,
      'EXPENSE_' || upper(NEW.status),
      'Financials',
      jsonb_build_object(
        'expense_id', OLD.id,
        'amount', OLD.amount,
        'reason', pg_catalog.current_setting('siifmart.expense_review_reason', true)
      )::text,
      OLD.site_id,
      OLD.country_code
    );

    RETURN NEW;
  END IF;

  -- Status transition: Approved -> Paid (must come from settle_expense or payroll_command)
  IF NEW.status = 'Paid' THEN
    IF OLD.status <> 'Approved' THEN
      RAISE EXCEPTION 'Only approved expenses can be settled as Paid';
    END IF;

    IF NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.expense_date IS DISTINCT FROM OLD.expense_date
       OR NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
      RAISE EXCEPTION 'Expense evidence cannot change during settlement';
    END IF;

    IF coalesce(pg_catalog.current_setting('siifmart.payroll_command', true), '') = '' THEN
      IF coalesce(pg_catalog.current_setting('siifmart.expense_settlement_ref', true), '') = ''
         OR length(btrim(coalesce(NEW.payment_ref, ''))) < 4 THEN
        RAISE EXCEPTION 'Use settle_expense with a valid payment reference (min 4 characters)';
      END IF;

      IF actor_role NOT IN (
           'group_ceo', 'group_cfo', 'cfo', 'country_managing_director',
           'country_finance_director', 'regional_finance_manager',
           'treasury_officer', 'accountant'
         )
         OR NOT private.finance_site_scope(OLD.site_id::text, OLD.country_code) THEN
        RAISE EXCEPTION 'Expense settlement denied for this role or facility';
      END IF;

      NEW.payment_ref := btrim(NEW.payment_ref);

      INSERT INTO public.system_logs(user_name, action, module, details, site_id, country_code)
      VALUES (
        actor.name,
        'EXPENSE_SETTLED',
        'Financials',
        jsonb_build_object(
          'expense_id', OLD.id,
          'amount', OLD.amount,
          'payment_ref', NEW.payment_ref
        )::text,
        OLD.site_id,
        OLD.country_code
      );
    END IF;

    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- Status transition: Pending|Approved|Paid -> Voided (must come from void_expense)
  IF NEW.status = 'Voided' THEN
    IF OLD.status IN ('Voided', 'Rejected') THEN
      RAISE EXCEPTION 'Expense cannot be voided from current status (%)', OLD.status;
    END IF;

    IF NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.expense_date IS DISTINCT FROM OLD.expense_date
       OR NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
      RAISE EXCEPTION 'Expense evidence cannot change during void';
    END IF;

    IF coalesce(pg_catalog.current_setting('siifmart.expense_void_reason', true), '') = ''
       OR length(btrim(coalesce(NEW.void_reason, ''))) < 5 THEN
      RAISE EXCEPTION 'Use void_expense with a mandatory reason (min 5 characters)';
    END IF;

    IF actor_role NOT IN (
         'group_ceo', 'group_cfo', 'cfo', 'country_managing_director',
         'country_finance_director', 'country_operations_director',
         'regional_finance_manager', 'regional_operations_manager'
       )
       OR NOT private.finance_site_scope(OLD.site_id::text, OLD.country_code) THEN
      RAISE EXCEPTION 'Expense void denied for this role or facility';
    END IF;

    IF OLD.status = 'Paid'
       AND actor_role NOT IN ('group_ceo', 'group_cfo', 'cfo', 'country_managing_director', 'country_finance_director') THEN
      RAISE EXCEPTION 'Executive or Country Finance authorization required to void a Paid expense';
    END IF;

    NEW.void_reason := btrim(NEW.void_reason);
    NEW.voided_by_id := actor.id;
    NEW.voided_by_name := actor.name;
    NEW.voided_at := now();
    NEW.updated_at := now();

    INSERT INTO public.system_logs(user_name, action, module, details, site_id, country_code)
    VALUES (
      actor.name,
      'EXPENSE_VOIDED',
      'Financials',
      jsonb_build_object(
        'expense_id', OLD.id,
        'amount', OLD.amount,
        'previous_status', OLD.status,
        'reason', NEW.void_reason
      )::text,
      OLD.site_id,
      OLD.country_code
    );

    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid expense status transition from % to %', OLD.status, NEW.status;
END;
$function$;

-- 3. Atomic expense settlement RPC (Approved -> Paid)
CREATE OR REPLACE FUNCTION public.settle_expense(p_expense_id uuid, p_payment_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor public.employees%ROWTYPE;
  actor_role text;
  exp public.expenses%ROWTYPE;
  result public.expenses%ROWTYPE;
  clean_ref text;
BEGIN
  clean_ref := btrim(coalesce(p_payment_ref, ''));
  IF auth.uid() IS NULL OR length(clean_ref) < 4 THEN
    RAISE EXCEPTION 'Signed-in settlement and valid payment reference (min 4 characters) required';
  END IF;

  SELECT *
    INTO actor
    FROM public.employees
   WHERE id = auth.uid() AND lower(coalesce(status, 'active')) = 'active'
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active finance actor required';
  END IF;

  actor_role := public.normalize_role(actor.role);
  IF actor_role NOT IN (
    'group_ceo', 'group_cfo', 'cfo', 'country_managing_director',
    'country_finance_director', 'regional_finance_manager',
    'treasury_officer', 'accountant'
  ) THEN
    RAISE EXCEPTION 'Expense settlement denied for role';
  END IF;

  SELECT * INTO exp FROM public.expenses WHERE id = p_expense_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense not found';
  END IF;
  IF NOT private.finance_site_scope(exp.site_id::text, exp.country_code) THEN
    RAISE EXCEPTION 'Expense settlement denied outside authorized scope';
  END IF;
  IF exp.status <> 'Approved' THEN
    RAISE EXCEPTION 'Only approved expenses can be settled as Paid';
  END IF;

  PERFORM pg_catalog.set_config('siifmart.expense_settlement_ref', clean_ref, true);
  UPDATE public.expenses
     SET status = 'Paid',
         payment_ref = clean_ref
   WHERE id = p_expense_id
     AND status = 'Approved'
   RETURNING * INTO result;
  PERFORM pg_catalog.set_config('siifmart.expense_settlement_ref', '', true);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense is unavailable or not approved';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'expense_id', result.id,
    'status', result.status,
    'payment_ref', result.payment_ref
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.settle_expense(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_expense(uuid, text) TO authenticated;

-- 4. Atomic soft-void RPC (SECURITY INVOKER, enforces mandatory reason >= 5 chars + guard trigger)
CREATE OR REPLACE FUNCTION public.void_expense(p_expense_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  result public.expenses%ROWTYPE;
  clean_reason text;
BEGIN
  clean_reason := btrim(coalesce(p_reason, ''));
  IF auth.uid() IS NULL OR length(clean_reason) < 5 THEN
    RAISE EXCEPTION 'Signed-in actor and mandatory void reason (min 5 characters) required';
  END IF;

  PERFORM set_config('siifmart.expense_void_reason', clean_reason, true);
  UPDATE public.expenses
     SET status = 'Voided',
         void_reason = clean_reason
   WHERE id = p_expense_id
     AND status IN ('Draft', 'Pending', 'Approved', 'Paid', 'Overdue')
   RETURNING * INTO result;
  PERFORM set_config('siifmart.expense_void_reason', '', true);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense is unavailable or cannot be voided';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'expense_id', result.id,
    'status', result.status,
    'void_reason', result.void_reason
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.void_expense(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_expense(uuid, text) TO authenticated;

-- 5. Filter P&L metrics in get_financial_metrics strictly to Approved & Paid expenses
CREATE OR REPLACE FUNCTION public.get_financial_metrics(
  p_site_id text DEFAULT NULL::text,
  p_start_date timestamp without time zone DEFAULT NULL::timestamp without time zone,
  p_end_date timestamp without time zone DEFAULT NULL::timestamp without time zone,
  p_country_code text DEFAULT 'ET'::text
)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_site_uuid UUID;
    v_country TEXT;
    v_is_admin BOOLEAN := FALSE;
    v_total_revenue NUMERIC := 0;
    v_total_expenses NUMERIC := 0;
    v_total_refunds NUMERIC := 0;
    v_net_profit NUMERIC := 0;
    v_profit_margin NUMERIC := 0;
    v_expense_breakdown JSON;
    v_cashflow_data JSON;
BEGIN
    v_country := UPPER(COALESCE(NULLIF(TRIM(p_country_code), ''), 'ET'));

    IF p_site_id IS NOT NULL AND p_site_id != 'All' AND p_site_id != '' THEN
        BEGIN
            v_site_uuid := p_site_id::UUID;
            SELECT
                (type IN ('Administration', 'Administrative', 'HQ', 'Headquarters', 'Central Operations', 'Head Office')),
                UPPER(COALESCE(country, v_country))
            INTO v_is_admin, v_country
            FROM sites
            WHERE id = v_site_uuid;
        EXCEPTION WHEN OTHERS THEN
            v_site_uuid := NULL;
        END;
    ELSE
        v_site_uuid := NULL;
    END IF;

    IF v_is_admin IS TRUE THEN
        v_site_uuid := NULL;
    END IF;

    -- REVENUE (Country-Isolated)
    SELECT COALESCE(SUM(total), 0) INTO v_total_revenue
    FROM sales
    WHERE country_code = v_country
      AND (v_site_uuid IS NULL OR site_id = v_site_uuid)
      AND (p_start_date IS NULL OR sale_date >= p_start_date)
      AND (p_end_date IS NULL OR sale_date <= p_end_date)
      AND status != 'Cancelled';

    -- REFUNDS (Country-Isolated)
    SELECT COALESCE(SUM(total), 0) INTO v_total_refunds
    FROM sales
    WHERE country_code = v_country
      AND (v_site_uuid IS NULL OR site_id = v_site_uuid)
      AND (p_start_date IS NULL OR sale_date >= p_start_date)
      AND (p_end_date IS NULL OR sale_date <= p_end_date)
      AND status = 'Refunded';

    -- EXPENSES (Country-Isolated & Strictly Recognized Approved/Paid OpEx only)
    SELECT COALESCE(SUM(e.amount), 0) INTO v_total_expenses
    FROM expenses e
    JOIN sites s ON e.site_id = s.id
    WHERE s.country = v_country
      AND e.status IN ('Approved', 'Paid')
      AND (v_site_uuid IS NULL OR e.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR e.expense_date >= p_start_date::date)
      AND (p_end_date IS NULL OR e.expense_date <= p_end_date::date);

    v_net_profit := v_total_revenue - v_total_refunds - v_total_expenses;
    IF v_total_revenue > 0 THEN
        v_profit_margin := ROUND((v_net_profit / v_total_revenue) * 100, 1);
    ELSE
        v_profit_margin := 0;
    END IF;

    -- EXPENSE BREAKDOWN (Country-Isolated & Approved/Paid only)
    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_expense_breakdown FROM (
        SELECT e.category as name, SUM(e.amount) as value
        FROM expenses e
        JOIN sites s ON e.site_id = s.id
        WHERE s.country = v_country
          AND e.status IN ('Approved', 'Paid')
          AND (v_site_uuid IS NULL OR e.site_id = v_site_uuid)
          AND (p_start_date IS NULL OR e.expense_date >= p_start_date::date)
          AND (p_end_date IS NULL OR e.expense_date <= p_end_date::date)
        GROUP BY e.category
        ORDER BY value DESC
    ) t;

    -- CASHFLOW TREND (Weekly series, Country-Isolated & Approved/Paid expenses only)
    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_cashflow_data FROM (
        WITH date_series AS (
            SELECT generate_series(
                COALESCE(p_start_date, (SELECT MIN(sale_date) FROM sales WHERE country_code = v_country), NOW() - interval '90 days'),
                COALESCE(p_end_date, NOW()),
                '1 week'::interval
            ) as week_start
        ),
        sales_agg AS (
            SELECT date_trunc('week', sale_date) as week, SUM(total) as income
            FROM sales
            WHERE country_code = v_country
              AND (v_site_uuid IS NULL OR site_id = v_site_uuid)
              AND (p_start_date IS NULL OR sale_date >= p_start_date)
              AND (p_end_date IS NULL OR sale_date <= p_end_date)
              AND status != 'Cancelled'
            GROUP BY 1
        ),
        expenses_agg AS (
            SELECT date_trunc('week', e.expense_date::timestamp) as week, SUM(e.amount) as expense
            FROM expenses e
            JOIN sites s ON e.site_id = s.id
            WHERE s.country = v_country
              AND e.status IN ('Approved', 'Paid')
              AND (v_site_uuid IS NULL OR e.site_id = v_site_uuid)
              AND (p_start_date IS NULL OR e.expense_date >= p_start_date::date)
              AND (p_end_date IS NULL OR e.expense_date <= p_end_date::date)
            GROUP BY 1
        )
        SELECT
            to_char(ds.week_start, 'YYYY-MM-DD') as name,
            COALESCE(s.income, 0) as income,
            COALESCE(e.expense, 0) as expense
        FROM date_series ds
        LEFT JOIN sales_agg s ON s.week = ds.week_start
        LEFT JOIN expenses_agg e ON e.week = ds.week_start
        ORDER BY ds.week_start
    ) t;

    RETURN json_build_object(
        'total_revenue', v_total_revenue,
        'total_expenses', v_total_expenses,
        'total_refunds', v_total_refunds,
        'net_profit', v_net_profit,
        'profit_margin', v_profit_margin,
        'expense_breakdown', v_expense_breakdown,
        'cashflow_data', v_cashflow_data
    );
END;
$function$;

COMMIT;
