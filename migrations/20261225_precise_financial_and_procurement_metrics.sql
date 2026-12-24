-- Fix financial & procurement metrics accuracy:
-- Financial: add COGS, Gross Profit, settled partial returns, and exact Monday weekly cashflow joins.
-- Procurement: enforce country isolation, real retail potential revenue, chronological trend, sign-off count.

DROP FUNCTION IF EXISTS public.get_procurement_metrics(text, timestamp without time zone, timestamp without time zone);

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

    SELECT COALESCE(SUM(total), 0) INTO v_total_revenue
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
        'expense_breakdown', v_expense_breakdown,
        'cashflow_data', v_cashflow_data
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_procurement_metrics(
    p_site_id text DEFAULT NULL::text,
    p_start_date timestamp without time zone DEFAULT NULL::timestamp without time zone,
    p_end_date timestamp without time zone DEFAULT NULL::timestamp without time zone,
    p_country_code text DEFAULT NULL::text
)
RETURNS json
LANGUAGE plpgsql
STABLE
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_site_uuid uuid := NULL;
    v_country text := NULL;
    v_is_admin boolean := false;
    v_total_spend numeric := 0;
    v_open_po_count integer := 0;
    v_pending_value numeric := 0;
    v_pending_signoffs integer := 0;
    v_potential_revenue numeric := 0;
    v_category_spend json;
    v_trend_data json;
BEGIN
    v_country := UPPER(NULLIF(BTRIM(p_country_code), ''));

    IF p_site_id IS NOT NULL AND p_site_id <> 'All' AND BTRIM(p_site_id) <> '' THEN
        BEGIN
            v_site_uuid := p_site_id::uuid;
            SELECT
                (s.type IN ('Administration', 'Administrative', 'HQ', 'Headquarters', 'Central Operations', 'Head Office')),
                COALESCE(v_country, UPPER(NULLIF(BTRIM(s.country), '')))
            INTO v_is_admin, v_country
            FROM public.sites s WHERE s.id = v_site_uuid;
            IF v_is_admin IS TRUE THEN
                v_site_uuid := NULL;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_site_uuid := NULL;
        END;
    END IF;

    IF v_country IS NULL THEN
        BEGIN
            v_country := UPPER(NULLIF(BTRIM(public.get_my_country_code()), ''));
        EXCEPTION WHEN OTHERS THEN
            v_country := NULL;
        END;
    END IF;
    v_country := COALESCE(v_country, 'ET');

    SELECT COALESCE(SUM(po.total_amount), 0) INTO v_total_spend
    FROM public.purchase_orders po
    WHERE UPPER(po.country_code) = v_country
      AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) >= p_start_date)
      AND (p_end_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) <= p_end_date)
      AND po.status NOT IN ('Cancelled', 'Rejected');

    SELECT COUNT(*)::integer, COALESCE(SUM(po.total_amount), 0)
    INTO v_open_po_count, v_pending_value
    FROM public.purchase_orders po
    WHERE UPPER(po.country_code) = v_country
      AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) >= p_start_date)
      AND (p_end_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) <= p_end_date)
      AND po.status IN ('Pending', 'Approved', 'Ordered', 'In Transit', 'Partially Received');

    SELECT COUNT(*)::integer INTO v_pending_signoffs
    FROM public.purchase_orders po
    WHERE UPPER(po.country_code) = v_country
      AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
      AND po.status IN ('Draft', 'Pending');

    SELECT COALESCE(SUM(
        pi.quantity * COALESCE(NULLIF(pi.retail_price, 0), NULLIF(p.price, 0), pi.unit_cost, 0)
    ), 0) INTO v_potential_revenue
    FROM public.po_items pi
    JOIN public.purchase_orders po ON pi.po_id = po.id
    LEFT JOIN public.products p ON pi.product_id = p.id
    WHERE UPPER(po.country_code) = v_country
      AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
      AND (p_start_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) >= p_start_date)
      AND (p_end_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) <= p_end_date)
      AND po.status NOT IN ('Cancelled', 'Rejected');

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_category_spend
    FROM (
        SELECT
            COALESCE(NULLIF(pi.category, ''), NULLIF(p.category, ''), 'General') AS name,
            SUM(pi.total_cost) AS value
        FROM public.po_items pi
        JOIN public.purchase_orders po ON pi.po_id = po.id
        LEFT JOIN public.products p ON pi.product_id = p.id
        WHERE UPPER(po.country_code) = v_country
          AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
          AND (p_start_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) >= p_start_date)
          AND (p_end_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) <= p_end_date)
          AND po.status NOT IN ('Cancelled', 'Rejected')
        GROUP BY 1 ORDER BY value DESC LIMIT 6
    ) t;

    SELECT COALESCE(json_agg(t ORDER BY t.month_bucket ASC), '[]'::json) INTO v_trend_data
    FROM (
        SELECT
            date_trunc('month', COALESCE(po.order_date::timestamp, po.created_at)) AS month_bucket,
            to_char(date_trunc('month', COALESCE(po.order_date::timestamp, po.created_at)), 'Mon') AS name,
            SUM(po.total_amount) AS spend
        FROM public.purchase_orders po
        WHERE UPPER(po.country_code) = v_country
          AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
          AND (p_start_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) >= p_start_date)
          AND (p_end_date IS NULL OR COALESCE(po.order_date::timestamp, po.created_at) <= p_end_date)
          AND po.status NOT IN ('Cancelled', 'Rejected')
        GROUP BY 1 ORDER BY 1 ASC LIMIT 12
    ) t;

    RETURN json_build_object(
        'totalSpend', v_total_spend,
        'openPO', v_open_po_count,
        'pendingValue', v_pending_value,
        'pendingSignOffs', v_pending_signoffs,
        'potentialRevenue', v_potential_revenue,
        'categoryData', v_category_spend,
        'trendData', v_trend_data
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_procurement_metrics(text, timestamp without time zone, timestamp without time zone, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_procurement_metrics(text, timestamp without time zone, timestamp without time zone, text) TO authenticated, service_role;
