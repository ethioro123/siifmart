-- Extend get_financial_metrics with exact server-side fields so all Financials tabs
-- and role workbenches display live, country-isolated figures instead of truncated client caches
-- or hardcoded placeholder numbers.

CREATE OR REPLACE FUNCTION public.get_financial_metrics(
    p_site_id text DEFAULT NULL::text,
    p_start_date timestamp without time zone DEFAULT NULL::timestamp without time zone,
    p_end_date timestamp without time zone DEFAULT NULL::timestamp without time zone,
    p_country_code text DEFAULT 'ET'::text
)
RETURNS json
LANGUAGE plpgsql
STABLE
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_site_uuid uuid;
    v_country text;
    v_is_admin boolean := false;
    v_total_revenue numeric := 0;
    v_total_cogs numeric := 0;
    v_total_expenses numeric := 0;
    v_total_refunds numeric := 0;
    v_partial_refunds numeric := 0;
    v_net_revenue numeric := 0;
    v_gross_profit numeric := 0;
    v_net_profit numeric := 0;
    v_profit_margin numeric := 0;
    v_total_inventory_value numeric := 0;
    v_total_tax_collected numeric := 0;
    v_total_purchasing_tax numeric := 0;
    v_sales_count integer := 0;
    v_po_count integer := 0;
    v_override_count_period integer := 0;
    v_expense_status_counts json;
    v_expense_breakdown json;
    v_cashflow_data json;
BEGIN
    v_country := UPPER(COALESCE(NULLIF(BTRIM(p_country_code), ''), 'ET'));

    IF p_site_id IS NOT NULL AND p_site_id <> 'All' AND BTRIM(p_site_id) <> '' THEN
        BEGIN
            v_site_uuid := p_site_id::uuid;
            SELECT
                (type IN ('Administration', 'Administrative', 'HQ', 'Headquarters', 'Central Operations', 'Head Office')),
                UPPER(COALESCE(country, v_country))
            INTO v_is_admin, v_country
            FROM public.sites WHERE id = v_site_uuid;
        EXCEPTION WHEN OTHERS THEN
            v_site_uuid := NULL;
        END;
    ELSE
        v_site_uuid := NULL;
    END IF;

    IF v_is_admin IS TRUE THEN
        v_site_uuid := NULL;
    END IF;

    SELECT
        COALESCE(SUM(total), 0),
        COALESCE(SUM(COALESCE(tax, 0)) FILTER (WHERE status <> 'Refunded'), 0),
        COUNT(*) FILTER (WHERE status <> 'Refunded')::integer
    INTO v_total_revenue, v_total_tax_collected, v_sales_count
    FROM public.sales
    WHERE UPPER(country_code) = v_country
      AND (v_site_uuid IS NULL OR site_id = v_site_uuid)
      AND (p_start_date IS NULL OR sale_date >= p_start_date)
      AND (p_end_date IS NULL OR sale_date <= p_end_date)
      AND status <> 'Cancelled';

    SELECT COALESCE(SUM(total), 0) INTO v_total_refunds
    FROM public.sales
    WHERE UPPER(country_code) = v_country
      AND (v_site_uuid IS NULL OR site_id = v_site_uuid)
      AND (p_start_date IS NULL OR sale_date >= p_start_date)
      AND (p_end_date IS NULL OR sale_date <= p_end_date)
      AND status = 'Refunded';

    SELECT COALESCE(SUM(r.refund_amount), 0) INTO v_partial_refunds
    FROM public.fulfillment_return_requests r
    JOIN public.sales s ON s.id = r.sale_id
    WHERE UPPER(r.country_code) = v_country
      AND (v_site_uuid IS NULL OR r.site_id = v_site_uuid)
      AND r.status = 'settled'
      AND s.status NOT IN ('Cancelled', 'Refunded')
      AND (p_start_date IS NULL OR COALESCE(r.settled_at, r.decided_at, r.requested_at) >= p_start_date)
      AND (p_end_date IS NULL OR COALESCE(r.settled_at, r.decided_at, r.requested_at) <= p_end_date);

    v_total_refunds := v_total_refunds + COALESCE(v_partial_refunds, 0);

    SELECT COALESCE(SUM(si.quantity * COALESCE(si.cost_price, 0)), 0) INTO v_total_cogs
    FROM public.sale_items si
    JOIN public.sales s ON s.id = si.sale_id
    WHERE UPPER(s.country_code) = v_country
      AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR s.sale_date >= p_start_date)
      AND (p_end_date IS NULL OR s.sale_date <= p_end_date)
      AND s.status NOT IN ('Cancelled', 'Refunded');

    SELECT COALESCE(SUM(e.amount), 0) INTO v_total_expenses
    FROM public.expenses e
    JOIN public.sites s ON e.site_id = s.id
    WHERE UPPER(s.country) = v_country
      AND e.status IN ('Approved', 'Paid')
      AND (v_site_uuid IS NULL OR e.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR e.expense_date >= p_start_date::date)
      AND (p_end_date IS NULL OR e.expense_date <= p_end_date::date);

    SELECT json_build_object(
        'pending', COUNT(*) FILTER (WHERE e.status = 'Pending')::integer,
        'approved_or_paid', COUNT(*) FILTER (WHERE e.status IN ('Approved', 'Paid'))::integer,
        'voided', COUNT(*) FILTER (WHERE e.status = 'Voided')::integer,
        'rejected', COUNT(*) FILTER (WHERE e.status = 'Rejected')::integer
    ) INTO v_expense_status_counts
    FROM public.expenses e
    JOIN public.sites s ON e.site_id = s.id
    WHERE UPPER(s.country) = v_country
      AND (v_site_uuid IS NULL OR e.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR e.expense_date >= p_start_date::date)
      AND (p_end_date IS NULL OR e.expense_date <= p_end_date::date);

    SELECT COALESCE(SUM(GREATEST(COALESCE(p.stock, 0), 0) * COALESCE(p.cost_price, 0)), 0)
    INTO v_total_inventory_value
    FROM public.products p
    JOIN public.sites s ON s.id = p.site_id
    WHERE UPPER(s.country) = v_country
      AND (v_site_uuid IS NULL OR p.site_id = v_site_uuid)
      AND LOWER(COALESCE(p.status, '')) <> 'archived';

    SELECT
        COALESCE(SUM(COALESCE(po.tax_amount, 0)), 0),
        COUNT(*)::integer
    INTO v_total_purchasing_tax, v_po_count
    FROM public.purchase_orders po
    WHERE UPPER(po.country_code) = v_country
      AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) >= p_start_date)
      AND (p_end_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) <= p_end_date)
      AND po.status IN ('Approved', 'Ordered', 'Partially Received', 'Received', 'Completed');

    SELECT COUNT(*)::integer INTO v_override_count_period
    FROM public.pos_supervisory_overrides ov
    WHERE UPPER(ov.country_code) = v_country
      AND (v_site_uuid IS NULL OR ov.site_id = v_site_uuid::text)
      AND (p_start_date IS NULL OR ov.created_at >= p_start_date)
      AND (p_end_date IS NULL OR ov.created_at <= p_end_date);

    v_net_revenue := GREATEST(0, v_total_revenue - v_total_refunds);
    v_gross_profit := v_net_revenue - v_total_cogs;
    v_net_profit := v_gross_profit - v_total_expenses;
    v_profit_margin := CASE WHEN v_net_revenue > 0 THEN ROUND((v_net_profit / v_net_revenue) * 100, 1) ELSE 0 END;

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_expense_breakdown
    FROM (
        SELECT e.category AS name, SUM(e.amount) AS value
        FROM public.expenses e
        JOIN public.sites s ON e.site_id = s.id
        WHERE UPPER(s.country) = v_country
          AND e.status IN ('Approved', 'Paid')
          AND (v_site_uuid IS NULL OR e.site_id = v_site_uuid)
          AND (p_start_date IS NULL OR e.expense_date >= p_start_date::date)
          AND (p_end_date IS NULL OR e.expense_date <= p_end_date::date)
        GROUP BY e.category ORDER BY value DESC
    ) t;

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_cashflow_data
    FROM (
        WITH date_series AS (
            SELECT generate_series(
                date_trunc('week', COALESCE(
                    p_start_date,
                    (SELECT MIN(sale_date) FROM public.sales WHERE UPPER(country_code) = v_country),
                    NOW() - INTERVAL '90 days'
                )),
                date_trunc('week', COALESCE(p_end_date, NOW())),
                '1 week'::interval
            ) AS week_start
        ),
        sales_agg AS (
            SELECT date_trunc('week', sale_date) AS week, SUM(total) AS income
            FROM public.sales
            WHERE UPPER(country_code) = v_country
              AND (v_site_uuid IS NULL OR site_id = v_site_uuid)
              AND (p_start_date IS NULL OR sale_date >= p_start_date)
              AND (p_end_date IS NULL OR sale_date <= p_end_date)
              AND status NOT IN ('Cancelled', 'Refunded')
            GROUP BY 1
        ),
        expenses_agg AS (
            SELECT date_trunc('week', e.expense_date::timestamp) AS week, SUM(e.amount) AS expense
            FROM public.expenses e
            JOIN public.sites s ON e.site_id = s.id
            WHERE UPPER(s.country) = v_country
              AND e.status IN ('Approved', 'Paid')
              AND (v_site_uuid IS NULL OR e.site_id = v_site_uuid)
              AND (p_start_date IS NULL OR e.expense_date >= p_start_date::date)
              AND (p_end_date IS NULL OR e.expense_date <= p_end_date::date)
            GROUP BY 1
        )
        SELECT
            to_char(ds.week_start, 'YYYY-MM-DD') AS name,
            COALESCE(s.income, 0) AS income,
            COALESCE(e.expense, 0) AS expense
        FROM date_series ds
        LEFT JOIN sales_agg s ON s.week = ds.week_start
        LEFT JOIN expenses_agg e ON e.week = ds.week_start
        ORDER BY ds.week_start
    ) t;

    RETURN json_build_object(
        'total_revenue', v_total_revenue,
        'total_cogs', v_total_cogs,
        'gross_profit', v_gross_profit,
        'total_expenses', v_total_expenses,
        'total_refunds', v_total_refunds,
        'net_profit', v_net_profit,
        'profit_margin', v_profit_margin,
        'total_inventory_value', v_total_inventory_value,
        'total_tax_collected', v_total_tax_collected,
        'total_purchasing_tax', v_total_purchasing_tax,
        'sales_count', v_sales_count,
        'po_count', v_po_count,
        'override_count_period', v_override_count_period,
        'expense_status_counts', v_expense_status_counts,
        'expense_breakdown', v_expense_breakdown,
        'cashflow_data', v_cashflow_data
    );
END;
$function$;
