-- Fix warehouse, area manager, and regional operating summary metrics accuracy:
-- Warehouse: remove fake '+12%' trend, compute true pick accuracy from completed PICK lines,
-- scope picks to site_id only, include PARTIALLY RECEIVED inbound POs, use completed_at.
-- Area manager: fix site_id text=uuid crash, month_total filter, and PO spend statuses.
-- Regional summary: exclude archived products, use effective retail price & product min_stock.

CREATE OR REPLACE FUNCTION public.get_warehouse_metrics(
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
    v_flow_data json;
    v_fast_movers json;
    v_job_stats json;
    v_job_type_breakdown json;
    v_zone_data json;
    v_inbound_pos integer := 0;
    v_active_alerts integer := 0;
    v_pick_accuracy text := '—';
BEGIN
    IF p_site_id IS NOT NULL AND p_site_id <> 'All' AND BTRIM(p_site_id) <> '' THEN
        BEGIN
            v_site_uuid := p_site_id::uuid;
        EXCEPTION WHEN OTHERS THEN
            v_site_uuid := NULL;
        END;
    END IF;

    IF p_country_code IS NOT NULL AND BTRIM(p_country_code) <> '' THEN
        v_country := UPPER(BTRIM(p_country_code));
    ELSIF v_site_uuid IS NOT NULL THEN
        SELECT UPPER(country) INTO v_country FROM public.sites WHERE id = v_site_uuid LIMIT 1;
    END IF;
    v_country := COALESCE(v_country, 'ET');

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_zone_data
    FROM (
        SELECT wz.id, wz.name, wz.capacity, wz.occupied, wz.type, wz.temperature
        FROM public.warehouse_zones wz
        JOIN public.sites s ON s.id = wz.site_id
        WHERE (v_site_uuid IS NULL OR wz.site_id = v_site_uuid)
          AND UPPER(s.country) = v_country
        ORDER BY wz.name ASC
    ) t;

    SELECT COUNT(*)::integer INTO v_inbound_pos
    FROM public.purchase_orders po
    WHERE (v_site_uuid IS NULL OR po.site_id = v_site_uuid)
      AND UPPER(po.country_code) = v_country
      AND UPPER(po.status) IN ('ORDERED', 'IN TRANSIT', 'IN_TRANSIT', 'PENDING', 'APPROVED', 'PARTIALLY RECEIVED');

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_flow_data
    FROM (
        SELECT
            to_char(date_trunc('day', COALESCE(sm.movement_date, sm.created_at)), 'YYYY-MM-DD') AS date,
            to_char(date_trunc('day', COALESCE(sm.movement_date, sm.created_at)), 'Dy') AS name,
            COUNT(*) FILTER (WHERE UPPER(sm.type) IN ('IN', 'RETURN', 'TRANSFER_IN', 'ADJUSTMENT_UP')) AS inbound,
            COUNT(*) FILTER (WHERE UPPER(sm.type) IN ('OUT', 'SALE', 'TRANSFER_OUT', 'ADJUSTMENT_DOWN')) AS outbound
        FROM public.stock_movements sm
        JOIN public.sites s ON s.id = sm.site_id
        WHERE (v_site_uuid IS NULL OR sm.site_id = v_site_uuid)
          AND UPPER(s.country) = v_country
          AND (p_start_date IS NULL OR COALESCE(sm.movement_date, sm.created_at) >= p_start_date)
          AND (p_end_date IS NULL OR COALESCE(sm.movement_date, sm.created_at) <= p_end_date)
        GROUP BY 1, 2 ORDER BY 1
    ) t;

    SELECT COALESCE(json_agg(t), '[]'::json) INTO v_fast_movers
    FROM (
        SELECT COALESCE(sm.product_name, 'Unknown') AS name, COALESCE(SUM(sm.quantity), 0) AS moved, NULL::text AS trend
        FROM public.stock_movements sm
        JOIN public.sites s ON s.id = sm.site_id
        WHERE (v_site_uuid IS NULL OR sm.site_id = v_site_uuid)
          AND UPPER(s.country) = v_country
          AND (p_start_date IS NULL OR COALESCE(sm.movement_date, sm.created_at) >= p_start_date)
          AND (p_end_date IS NULL OR COALESCE(sm.movement_date, sm.created_at) <= p_end_date)
          AND UPPER(sm.type) IN ('OUT', 'SALE', 'TRANSFER_OUT')
        GROUP BY 1 ORDER BY moved DESC LIMIT 5
    ) t;

    SELECT COALESCE(
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE COALESCE(item->>'status', '') <> 'Short') / NULLIF(COUNT(*), 0),
            1
        )::text || '%',
        '—'
    ) INTO v_pick_accuracy
    FROM public.wms_jobs j
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(j.line_items, '[]'::jsonb)) AS item
    WHERE (v_site_uuid IS NULL OR j.site_id = v_site_uuid)
      AND UPPER(j.country_code) = v_country
      AND UPPER(j.type) = 'PICK'
      AND UPPER(j.status) = 'COMPLETED'
      AND (p_start_date IS NULL OR COALESCE(j.completed_at, j.updated_at) >= p_start_date)
      AND (p_end_date IS NULL OR COALESCE(j.completed_at, j.updated_at) <= p_end_date);

    SELECT json_build_object(
        'total', COUNT(*),
        'completed', COUNT(*) FILTER (
            WHERE UPPER(status) = 'COMPLETED'
              AND (p_start_date IS NULL OR COALESCE(completed_at, updated_at) >= p_start_date)
              AND (p_end_date IS NULL OR COALESCE(completed_at, updated_at) <= p_end_date)
        ),
        'active', COUNT(*) FILTER (WHERE UPPER(status) NOT IN ('COMPLETED', 'CANCELLED')),
        'pending_picks', COUNT(*) FILTER (
            WHERE (v_site_uuid IS NULL OR site_id = v_site_uuid)
              AND UPPER(type) = 'PICK'
              AND UPPER(status) NOT IN ('COMPLETED', 'CANCELLED')
        ),
        'critical_picks', COUNT(*) FILTER (
            WHERE (v_site_uuid IS NULL OR site_id = v_site_uuid)
              AND UPPER(type) = 'PICK'
              AND UPPER(priority) IN ('CRITICAL', 'HIGH')
              AND UPPER(status) NOT IN ('COMPLETED', 'CANCELLED')
        ),
        'pick_accuracy', v_pick_accuracy,
        'avg_cycle_time', COALESCE(
            (AVG(GREATEST(0, EXTRACT(EPOCH FROM (COALESCE(completed_at, updated_at) - created_at))))
             FILTER (
                 WHERE UPPER(status) = 'COMPLETED'
                   AND (p_start_date IS NULL OR COALESCE(completed_at, updated_at) >= p_start_date)
                   AND (p_end_date IS NULL OR COALESCE(completed_at, updated_at) <= p_end_date)
             ) / 60)::integer || 'm',
            '0m'
        )
    ) INTO v_job_stats
    FROM public.wms_jobs
    WHERE (v_site_uuid IS NULL OR site_id = v_site_uuid OR dest_site_id = v_site_uuid)
      AND UPPER(country_code) = v_country;

    SELECT COALESCE(json_object_agg(UPPER(type), job_count), '{}'::json) INTO v_job_type_breakdown
    FROM (
        SELECT type, COUNT(*) AS job_count
        FROM public.wms_jobs
        WHERE (v_site_uuid IS NULL OR site_id = v_site_uuid OR dest_site_id = v_site_uuid)
          AND UPPER(country_code) = v_country
          AND UPPER(status) NOT IN ('COMPLETED', 'CANCELLED')
        GROUP BY type
    ) t;

    SELECT COUNT(*)::integer INTO v_active_alerts
    FROM public.wms_jobs
    WHERE (v_site_uuid IS NULL OR site_id = v_site_uuid OR dest_site_id = v_site_uuid)
      AND UPPER(country_code) = v_country
      AND (UPPER(priority) = 'CRITICAL' OR has_discrepancy = true)
      AND UPPER(status) NOT IN ('COMPLETED', 'CANCELLED');

    RETURN json_build_object(
        'flow_data', v_flow_data,
        'fast_movers', v_fast_movers,
        'job_stats', v_job_stats,
        'queue_breakdown', v_job_type_breakdown,
        'zone_data', v_zone_data,
        'inbound_pos', v_inbound_pos,
        'active_alerts', v_active_alerts
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_area_store_metrics()
RETURNS TABLE(
    site_id uuid, today_sales_total numeric, today_sales_count bigint,
    monthly_sales_total numeric, monthly_po_spend numeric, open_register_count bigint,
    staff_count bigint, pending_po_count bigint, escalated_po_count bigint,
    overrides_24h bigint, sales_24h bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    actor public.employees%ROWTYPE;
    home public.sites%ROWTYPE;
    local_timezone text;
    day_start timestamptz;
    day_end timestamptz;
    month_start timestamptz;
    month_date date;
BEGIN
    SELECT * INTO actor FROM public.employees WHERE id = auth.uid();
    SELECT * INTO home FROM public.sites WHERE id = actor.site_id;
    IF actor.id IS NULL OR public.normalize_role(actor.role) <> 'area_operations_manager'
       OR lower(coalesce(actor.status, 'active')) <> 'active' OR home.id IS NULL THEN
        RAISE EXCEPTION 'Active Area Manager required' USING ERRCODE = '42501';
    END IF;

    local_timezone := CASE upper(home.country)
        WHEN 'ET' THEN 'Africa/Addis_Ababa' WHEN 'KE' THEN 'Africa/Nairobi'
        WHEN 'UG' THEN 'Africa/Kampala' WHEN 'RW' THEN 'Africa/Kigali'
        WHEN 'TZ' THEN 'Africa/Dar_es_Salaam' ELSE 'UTC'
    END;
    day_start := date_trunc('day', now() AT TIME ZONE local_timezone) AT TIME ZONE local_timezone;
    day_end := day_start + interval '1 day';
    month_start := date_trunc('month', now() AT TIME ZONE local_timezone) AT TIME ZONE local_timezone;
    month_date := (month_start AT TIME ZONE local_timezone)::date;

    RETURN QUERY
    SELECT store.id,
           coalesce(sales.today_total, 0), coalesce(sales.today_count, 0),
           coalesce(sales.month_total, 0), coalesce(orders.month_spend, 0),
           coalesce(registers.open_count, 0), coalesce(workforce.staff_count, 0),
           coalesce(orders.pending_count, 0), coalesce(orders.escalated_count, 0),
           coalesce(overrides.override_count, 0), coalesce(sales.rolling_count, 0)
    FROM public.sites store
    LEFT JOIN public.regions region ON region.code = store.region_code
      AND upper(region.country) = upper(store.country)
    LEFT JOIN LATERAL (
        SELECT coalesce(sum(s.total) FILTER (WHERE s.created_at >= day_start AND s.created_at < day_end), 0) AS today_total,
               count(*) FILTER (WHERE s.created_at >= day_start AND s.created_at < day_end) AS today_count,
               coalesce(sum(s.total) FILTER (WHERE s.created_at >= month_start), 0) AS month_total,
               count(*) FILTER (WHERE s.created_at >= now() - interval '24 hours') AS rolling_count
        FROM public.sales s
        WHERE s.site_id = store.id AND upper(s.country_code) = upper(store.country)
          AND s.status = 'Completed' AND s.created_at >= least(month_start, now() - interval '24 hours')
    ) sales ON true
    LEFT JOIN LATERAL (
        SELECT coalesce(sum(po.total_amount) FILTER (
                   WHERE coalesce(po.order_date, (po.created_at AT TIME ZONE local_timezone)::date) >= month_date
                     AND po.status IN ('Approved', 'Ordered', 'Partially Received', 'Received', 'Completed')), 0) AS month_spend,
               count(*) FILTER (WHERE po.status IN ('Draft', 'Pending')
                   AND po.total_amount <= coalesce(region.autonomous_po_limit, 0)) AS pending_count,
               count(*) FILTER (WHERE po.status IN ('Draft', 'Pending')
                   AND po.total_amount > coalesce(region.autonomous_po_limit, 0)) AS escalated_count
        FROM public.purchase_orders po
        WHERE po.site_id = store.id AND upper(po.country_code) = upper(store.country)
          AND (coalesce(po.order_date, (po.created_at AT TIME ZONE local_timezone)::date) >= month_date
               OR po.status IN ('Draft', 'Pending'))
    ) orders ON true
    LEFT JOIN LATERAL (
        SELECT count(*) AS open_count FROM public.shifts shift
        WHERE shift.site_id = store.id AND upper(shift.country_code) = upper(store.country) AND shift.status = 'Open'
    ) registers ON true
    LEFT JOIN LATERAL (
        SELECT count(*) AS staff_count FROM public.employees employee
        WHERE employee.site_id = store.id AND lower(coalesce(employee.status, 'active')) = 'active'
    ) workforce ON true
    LEFT JOIN LATERAL (
        SELECT count(*) AS override_count FROM public.pos_supervisory_overrides override_event
        WHERE override_event.site_id = store.id::text
          AND upper(override_event.country_code) = upper(store.country)
          AND override_event.created_at >= now() - interval '24 hours'
    ) overrides ON true
    WHERE store.area_manager_id = actor.id AND store.type = 'Store'
      AND upper(store.country) = upper(home.country)
      AND store.region_code = coalesce(actor.region_code, home.region_code);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_regional_operating_summary(p_region_code text, p_country_code text)
RETURNS TABLE(
    site_id uuid, today_sales_total numeric, today_sales_count bigint,
    monthly_sales_total numeric, monthly_po_spend numeric, open_register_count bigint,
    staff_count bigint, pending_po_count bigint, escalated_po_count bigint,
    variance_shift_count bigint, pending_picks bigint, in_progress_packs bigint,
    pending_receives bigint, overrides_24h bigint, sales_24h bigint,
    inventory_value numeric, low_stock_count bigint, out_of_stock_count bigint,
    optimal_stock_count bigint, total_skus bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    actor public.employees%ROWTYPE; home public.sites%ROWTYPE;
    business_timezone text; day_start timestamptz; day_end timestamptz;
    month_start timestamptz; month_date date;
BEGIN
    IF auth.uid() IS NULL OR nullif(btrim(p_region_code),'') IS NULL
       OR upper(coalesce(p_country_code,'')) !~ '^[A-Z]{2}$' THEN
        RAISE EXCEPTION 'Authenticated regional scope required' USING ERRCODE='42501';
    END IF;
    SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,''))='active';
    SELECT * INTO home FROM public.sites WHERE id=actor.site_id;
    IF actor.id IS NULL OR (home.id IS NULL AND public.normalize_role(actor.role) <> 'group_ceo') THEN
        RAISE EXCEPTION 'Active employee facility required' USING ERRCODE='42501';
    END IF;
    IF public.normalize_role(actor.role) <> 'group_ceo'
       AND upper(home.country) IS DISTINCT FROM upper(p_country_code) THEN
        RAISE EXCEPTION 'Regional summary is outside employee country' USING ERRCODE='42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.regions r WHERE r.code=p_region_code
      AND upper(r.country)=upper(p_country_code)) THEN
        RAISE EXCEPTION 'Region is unavailable in this country' USING ERRCODE='22023';
    END IF;

    business_timezone := CASE upper(p_country_code)
        WHEN 'ET' THEN 'Africa/Addis_Ababa' WHEN 'KE' THEN 'Africa/Nairobi'
        WHEN 'UG' THEN 'Africa/Kampala' WHEN 'RW' THEN 'Africa/Kigali'
        WHEN 'TZ' THEN 'Africa/Dar_es_Salaam' ELSE 'UTC' END;
    day_start := date_trunc('day', now() AT TIME ZONE business_timezone) AT TIME ZONE business_timezone;
    day_end := (date_trunc('day', now() AT TIME ZONE business_timezone) + interval '1 day') AT TIME ZONE business_timezone;
    month_start := date_trunc('month', now() AT TIME ZONE business_timezone) AT TIME ZONE business_timezone;
    month_date := (month_start AT TIME ZONE business_timezone)::date;

    RETURN QUERY
    SELECT site.id,
      coalesce(sales.today_total,0), coalesce(sales.today_count,0),
      coalesce(sales.month_total,0), coalesce(orders.month_spend,0),
      coalesce(registers.open_count,0), coalesce(workforce.staff_count,0),
      coalesce(orders.pending_count,0), coalesce(orders.escalated_count,0),
      coalesce(registers.variance_count,0), coalesce(jobs.pending_picks,0),
      coalesce(jobs.in_progress_packs,0), coalesce(jobs.pending_receives,0),
      coalesce(overrides.override_count,0), coalesce(sales.rolling_count,0),
      coalesce(inventory.inventory_value,0), coalesce(inventory.low_count,0),
      coalesce(inventory.out_count,0), coalesce(inventory.optimal_count,0),
      coalesce(inventory.sku_count,0)
    FROM public.sites site
    JOIN public.regions region ON region.code=site.region_code AND upper(region.country)=upper(site.country)
    LEFT JOIN LATERAL (
      SELECT coalesce(sum(s.total) FILTER (WHERE s.created_at>=day_start AND s.created_at<day_end),0) today_total,
        count(*) FILTER (WHERE s.created_at>=day_start AND s.created_at<day_end) today_count,
        coalesce(sum(s.total) FILTER (WHERE s.created_at>=month_start),0) month_total,
        count(*) FILTER (WHERE s.created_at>=now()-interval '24 hours') rolling_count
      FROM public.sales s WHERE s.site_id=site.id AND upper(s.country_code)=upper(site.country)
        AND s.status='Completed' AND s.created_at>=least(month_start,now()-interval '24 hours')
    ) sales ON true
    LEFT JOIN LATERAL (
      SELECT coalesce(sum(po.total_amount) FILTER (
          WHERE po.order_date>=month_date AND po.status IN ('Approved','Ordered','Partially Received','Received','Completed')),0) month_spend,
        count(*) FILTER (WHERE po.status='Pending' AND po.total_amount<=region.autonomous_po_limit) pending_count,
        count(*) FILTER (WHERE po.status='Pending' AND po.total_amount>region.autonomous_po_limit) escalated_count
      FROM public.purchase_orders po WHERE po.site_id=site.id
        AND upper(po.country_code)=upper(site.country)
        AND (po.order_date>=month_date OR po.status='Pending')
    ) orders ON true
    LEFT JOIN LATERAL (
      SELECT count(*) FILTER (WHERE shift.status='Open') open_count,
        count(*) FILTER (WHERE shift.status='Flagged' OR shift.reconciliation_status='Discrepancy_Flagged' OR coalesce(shift.variance,0)<>0) variance_count
      FROM public.shifts shift WHERE shift.site_id=site.id AND upper(shift.country_code)=upper(site.country)
    ) registers ON true
    LEFT JOIN LATERAL (
      SELECT count(*) staff_count FROM public.employees e WHERE e.site_id=site.id AND lower(coalesce(e.status,'active'))='active'
    ) workforce ON true
    LEFT JOIN LATERAL (
      SELECT count(*) FILTER (WHERE job.type='PICK' AND job.status IN ('Pending','Assigned')) pending_picks,
        count(*) FILTER (WHERE job.type='PACK' AND job.status='In-Progress') in_progress_packs,
        count(*) FILTER (WHERE job.type='RECEIVE' AND job.status IN ('Pending','Assigned','In-Progress')) pending_receives
      FROM public.wms_jobs job WHERE job.site_id=site.id AND upper(job.country_code)=upper(site.country)
        AND job.status NOT IN ('Completed','Cancelled')
    ) jobs ON true
    LEFT JOIN LATERAL (
      SELECT count(*) override_count FROM public.pos_supervisory_overrides ov
      WHERE ov.site_id=site.id::text AND upper(ov.country_code)=upper(site.country)
        AND ov.created_at>=now()-interval '24 hours'
    ) overrides ON true
    LEFT JOIN LATERAL (
      SELECT round(coalesce(sum(greatest(coalesce(p.stock,0),0) *
          CASE WHEN coalesce(p.is_on_sale,false) AND coalesce(p.sale_price,0)>0 THEN p.sale_price ELSE coalesce(p.price,0) END),0)) inventory_value,
        count(*) FILTER (WHERE p.stock>0 AND (lower(coalesce(p.status,''))='low_stock' OR p.stock<=coalesce(nullif(p.min_stock,0),10))) low_count,
        count(*) FILTER (WHERE coalesce(p.stock,0)<=0 OR lower(coalesce(p.status,''))='out_of_stock') out_count,
        count(*) FILTER (WHERE p.stock>coalesce(nullif(p.min_stock,0),10) AND lower(coalesce(p.status,'')) NOT IN ('out_of_stock','low_stock')) optimal_count,
        count(*) sku_count
      FROM public.products p WHERE p.site_id=site.id AND lower(coalesce(p.status,''))<>'archived'
    ) inventory ON true
    WHERE site.region_code=p_region_code AND upper(site.country)=upper(p_country_code)
      AND public.is_site_in_my_authorized_scope(site.id::text,site.country::text);
END;
$function$;
