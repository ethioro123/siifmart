-- Fix inventory metrics accuracy: drop broken duplicate overloads, enforce strict country isolation,
-- use recorded cost_price (no 0.7 fallback), effective retail price, product-level min_stock,
-- aligned ABC thresholds (A > 8%, B > 2%), and real WMS cycle time (no hardcoded '14m').

DROP FUNCTION IF EXISTS public.get_inventory_metrics(uuid);
DROP FUNCTION IF EXISTS public.get_inventory_metrics(text);

CREATE OR REPLACE FUNCTION public.get_inventory_metrics(
    p_site_id text DEFAULT NULL::text,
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
    v_total_count integer := 0;
    v_total_value_cost numeric := 0;
    v_total_value_retail numeric := 0;
    v_low_stock_count integer := 0;
    v_out_of_stock_count integer := 0;
    v_active_alerts integer := 0;
    v_category_stats json;
    v_abc_stats json;
    v_dead_stock_value numeric := 0;
    v_30d_cogs numeric := 0;
    v_stock_turnover_rate numeric := 0;
    v_total_revenue numeric := 0;
    v_net_profit numeric := 0;
    v_profit_margin numeric := 0;
    v_active_orders_count integer := 0;
    v_inbound_po_count integer := 0;
    v_avg_cycle_time text := '0m';
    v_return_rate numeric := 0;
    v_total_returned_value numeric := 0;
    v_sales_by_category json;
    v_top_products json;
    v_site_performance json;
BEGIN
    v_country := UPPER(NULLIF(BTRIM(p_country_code), ''));

    IF p_site_id IS NOT NULL AND p_site_id <> 'All' AND BTRIM(p_site_id) <> '' THEN
        BEGIN
            v_site_uuid := p_site_id::uuid;
            SELECT
                (s.type IN ('Administration', 'Administrative', 'HQ', 'Headquarters', 'Central Operations', 'Head Office')),
                COALESCE(v_country, UPPER(NULLIF(BTRIM(s.country), '')))
            INTO v_is_admin, v_country
            FROM public.sites s
            WHERE s.id = v_site_uuid;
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

    SELECT
        COUNT(*)::integer,
        COALESCE(SUM(GREATEST(COALESCE(p.stock, 0), 0) * COALESCE(p.cost_price, 0)), 0),
        COALESCE(SUM(
            GREATEST(COALESCE(p.stock, 0), 0) *
            CASE WHEN COALESCE(p.is_on_sale, false) AND COALESCE(p.sale_price, 0) > 0 THEN p.sale_price ELSE COALESCE(p.price, 0) END
        ), 0),
        COUNT(*) FILTER (
            WHERE p.stock > 0
              AND (LOWER(COALESCE(p.status, '')) = 'low_stock' OR p.stock <= COALESCE(NULLIF(p.min_stock, 0), 10))
        )::integer,
        COUNT(*) FILTER (
            WHERE COALESCE(p.stock, 0) <= 0 OR LOWER(COALESCE(p.status, '')) = 'out_of_stock'
        )::integer
    INTO v_total_count, v_total_value_cost, v_total_value_retail, v_low_stock_count, v_out_of_stock_count
    FROM public.products p
    JOIN public.sites s ON s.id = p.site_id
    WHERE UPPER(s.country) = v_country
      AND (v_site_uuid IS NULL OR p.site_id = v_site_uuid)
      AND LOWER(COALESCE(p.status, '')) <> 'archived';

    v_active_alerts := v_low_stock_count + v_out_of_stock_count;

    SELECT COALESCE(SUM(GREATEST(COALESCE(p.stock, 0), 0) * COALESCE(p.cost_price, 0)), 0)
    INTO v_dead_stock_value
    FROM public.products p
    JOIN public.sites s ON s.id = p.site_id
    WHERE UPPER(s.country) = v_country
      AND (v_site_uuid IS NULL OR p.site_id = v_site_uuid)
      AND LOWER(COALESCE(p.status, '')) <> 'archived'
      AND p.stock > 0
      AND NOT EXISTS (
          SELECT 1 FROM public.stock_movements sm
          WHERE sm.product_id = p.id AND sm.created_at > (NOW() - INTERVAL '90 days')
      );

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_category_stats
    FROM (
        SELECT
            COALESCE(NULLIF(p.category, ''), 'General') AS name,
            SUM(GREATEST(COALESCE(p.stock, 0), 0) *
                CASE WHEN COALESCE(p.is_on_sale, false) AND COALESCE(p.sale_price, 0) > 0 THEN p.sale_price ELSE COALESCE(p.price, 0) END
            ) AS value
        FROM public.products p
        JOIN public.sites s ON s.id = p.site_id
        WHERE UPPER(s.country) = v_country
          AND (v_site_uuid IS NULL OR p.site_id = v_site_uuid)
          AND LOWER(COALESCE(p.status, '')) <> 'archived'
        GROUP BY 1 ORDER BY value DESC LIMIT 6
    ) t;

    WITH ranked_products AS (
        SELECT
            GREATEST(COALESCE(p.stock, 0), 0) *
            CASE WHEN COALESCE(p.is_on_sale, false) AND COALESCE(p.sale_price, 0) > 0 THEN p.sale_price ELSE COALESCE(p.price, 0) END AS val,
            SUM(GREATEST(COALESCE(p.stock, 0), 0) *
                CASE WHEN COALESCE(p.is_on_sale, false) AND COALESCE(p.sale_price, 0) > 0 THEN p.sale_price ELSE COALESCE(p.price, 0) END
            ) OVER () AS total_val
        FROM public.products p
        JOIN public.sites s ON s.id = p.site_id
        WHERE UPPER(s.country) = v_country
          AND (v_site_uuid IS NULL OR p.site_id = v_site_uuid)
          AND LOWER(COALESCE(p.status, '')) <> 'archived'
    ),
    stats AS (
        SELECT
            COUNT(*) FILTER (WHERE total_val > 0 AND val / total_val > 0.08)::integer AS count_a,
            COUNT(*) FILTER (WHERE total_val > 0 AND val / total_val <= 0.08 AND val / total_val > 0.02)::integer AS count_b,
            COUNT(*) FILTER (WHERE total_val <= 0 OR val / total_val <= 0.02)::integer AS count_c
        FROM ranked_products
    )
    SELECT json_build_array(
        json_build_object('name', 'Class A (Vital)', 'value', COALESCE(count_a, 0)),
        json_build_object('name', 'Class B (Important)', 'value', COALESCE(count_b, 0)),
        json_build_object('name', 'Class C (Standard)', 'value', COALESCE(count_c, 0))
    ) INTO v_abc_stats FROM stats;

    SELECT COALESCE(SUM(s.total), 0) INTO v_total_revenue
    FROM public.sales s
    WHERE UPPER(s.country_code) = v_country
      AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
      AND s.status NOT IN ('Cancelled', 'Refunded');

    SELECT COALESCE(SUM(si.quantity * COALESCE(si.cost_price, 0)), 0) INTO v_30d_cogs
    FROM public.sale_items si
    JOIN public.sales s ON s.id = si.sale_id
    WHERE UPPER(s.country_code) = v_country
      AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
      AND s.status NOT IN ('Cancelled', 'Refunded')
      AND s.sale_date > (NOW() - INTERVAL '30 days');

    v_stock_turnover_rate := CASE WHEN v_total_value_cost > 0 THEN ROUND(((v_30d_cogs * 12) / v_total_value_cost)::numeric, 1) ELSE 0 END;

    SELECT COUNT(*)::integer INTO v_active_orders_count
    FROM public.sales s
    WHERE UPPER(s.country_code) = v_country
      AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
      AND s.status NOT IN ('Completed', 'Cancelled', 'Refunded');

    WITH returns_agg AS (
        SELECT
            COUNT(*) AS total_sales,
            COUNT(*) FILTER (WHERE s.status = 'Refunded') AS returned_sales,
            SUM(s.total) FILTER (WHERE s.status = 'Refunded') AS returned_val
        FROM public.sales s
        WHERE UPPER(s.country_code) = v_country
          AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
          AND s.status <> 'Cancelled'
    )
    SELECT
        CASE WHEN total_sales > 0 THEN ROUND((returned_sales::numeric / total_sales) * 100, 1) ELSE 0 END,
        COALESCE(returned_val, 0)
    INTO v_return_rate, v_total_returned_value FROM returns_agg;

    SELECT COALESCE(SUM(si.quantity * (si.price - COALESCE(si.cost_price, 0))), 0) INTO v_net_profit
    FROM public.sale_items si
    JOIN public.sales s ON s.id = si.sale_id
    WHERE UPPER(s.country_code) = v_country
      AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
      AND s.status NOT IN ('Cancelled', 'Refunded');

    v_profit_margin := CASE WHEN v_total_revenue > 0 THEN ROUND((v_net_profit / v_total_revenue) * 100, 1) ELSE 0 END;

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_site_performance
    FROM (
        SELECT st.name, SUM(s.total) AS revenue, COUNT(*) AS transactions
        FROM public.sales s
        JOIN public.sites st ON s.site_id = st.id
        WHERE UPPER(s.country_code) = v_country
          AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
          AND s.status NOT IN ('Cancelled', 'Refunded')
          AND st.type NOT IN ('Administration', 'HQ', 'Administrative', 'Headquarters', 'Central Operations', 'Head Office')
        GROUP BY st.name ORDER BY revenue DESC LIMIT 10
    ) t;

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_sales_by_category
    FROM (
        SELECT COALESCE(NULLIF(p.category, ''), 'General') AS name, SUM(si.price * si.quantity) AS value
        FROM public.sale_items si
        JOIN public.sales s ON si.sale_id = s.id
        JOIN public.products p ON si.product_id = p.id
        WHERE UPPER(s.country_code) = v_country
          AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
          AND s.status NOT IN ('Cancelled', 'Refunded')
        GROUP BY 1 ORDER BY value DESC LIMIT 6
    ) t;

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_top_products
    FROM (
        SELECT si.product_name AS name, SUM(si.price * si.quantity) AS sales, SUM(si.quantity) AS count
        FROM public.sale_items si
        JOIN public.sales s ON si.sale_id = s.id
        WHERE UPPER(s.country_code) = v_country
          AND (v_site_uuid IS NULL OR s.site_id = v_site_uuid)
          AND s.status NOT IN ('Cancelled', 'Refunded')
        GROUP BY si.product_name ORDER BY sales DESC LIMIT 5
    ) t;

    SELECT COUNT(*)::integer INTO v_inbound_po_count
    FROM public.purchase_orders po
    WHERE UPPER(po.country_code) = v_country
      AND (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
      AND UPPER(po.status) IN ('APPROVED', 'ORDERED', 'IN TRANSIT', 'IN_TRANSIT', 'PARTIALLY RECEIVED');

    SELECT COALESCE(
        (AVG(GREATEST(0, EXTRACT(EPOCH FROM (COALESCE(j.completed_at, j.updated_at) - j.created_at)))) / 60)::integer || 'm',
        '0m'
    ) INTO v_avg_cycle_time
    FROM public.wms_jobs j
    WHERE UPPER(j.country_code) = v_country
      AND (v_site_uuid IS NULL OR j.site_id = v_site_uuid)
      AND UPPER(j.status) = 'COMPLETED';

    RETURN json_build_object(
        'total_count', v_total_count,
        'total_value_cost', v_total_value_cost,
        'total_value_retail', v_total_value_retail,
        'active_alerts', v_active_alerts,
        'low_stock_count', v_low_stock_count,
        'out_of_stock_count', v_out_of_stock_count,
        'category_stats', v_category_stats,
        'abc_stats', v_abc_stats,
        'dead_stock_value', v_dead_stock_value,
        'stock_turnover_rate', v_stock_turnover_rate,
        'total_revenue', v_total_revenue,
        'net_profit', v_net_profit,
        'profit_margin', v_profit_margin,
        'active_orders', v_active_orders_count,
        'return_rate', v_return_rate,
        'total_returned_value', v_total_returned_value,
        'inbound_pos', v_inbound_po_count,
        'avg_cycle_time', v_avg_cycle_time,
        'site_performance', v_site_performance,
        'sales_by_category', v_sales_by_category,
        'top_products', v_top_products
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_inventory_metrics(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inventory_metrics(text, text) TO authenticated, service_role;
