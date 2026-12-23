CREATE OR REPLACE FUNCTION public.get_settings_archive_report(
    p_country text, p_site uuid, p_start date, p_end date, p_report text
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $function$
DECLARE
    market text := upper(trim(p_country));
    actor_role text := lower(coalesce(public.get_my_role(), ''));
    timezone_name text;
    sales_total numeric;
    expense_total numeric;
    sales_count bigint;
    orders_total numeric;
    pending_total numeric;
    pending_count bigint;
    orders_count bigint;
    trading_start timestamptz;
    trading_end timestamptz;
BEGIN
    IF auth.uid() IS NULL OR NOT coalesce(public.is_country_in_my_authorized_scope(market), false)
        OR actor_role NOT IN ('group_ceo','country_managing_director','country_operations_director','country_finance_director')
        OR (p_site IS NOT NULL AND NOT coalesce(public.is_site_in_my_authorized_scope(p_site::text, market), false))
        OR (p_site IS NULL AND actor_role NOT IN ('group_ceo','country_managing_director','country_finance_director')) THEN
        RAISE EXCEPTION 'Archive report is outside this account scope' USING ERRCODE = '42501';
    END IF;
    IF p_report = 'Financials' AND actor_role NOT IN ('group_ceo','country_managing_director','country_finance_director') THEN
        RAISE EXCEPTION 'Financial archive requires finance authority' USING ERRCODE = '42501';
    END IF;
    IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start OR p_end - p_start > 366
        OR p_report IS NULL OR p_report NOT IN ('Financials','Procurement','Operations') THEN
        RAISE EXCEPTION 'Invalid archive report period or type' USING ERRCODE = '22023';
    END IF;

    timezone_name := CASE market WHEN 'ET' THEN 'Africa/Addis_Ababa' WHEN 'KE' THEN 'Africa/Nairobi' END;
    IF timezone_name IS NULL THEN RAISE EXCEPTION 'This country has no archive reporting timezone'; END IF;
    trading_start := p_start::timestamp AT TIME ZONE timezone_name;
    trading_end := p_end::timestamp AT TIME ZONE timezone_name;

    IF p_report = 'Procurement' THEN
        SELECT coalesce(sum(o.total_amount),0), count(*),
               coalesce(sum(o.total_amount) FILTER (WHERE o.status = 'Pending'),0),
               count(*) FILTER (WHERE o.status = 'Pending')
          INTO orders_total, orders_count, pending_total, pending_count
          FROM public.purchase_orders o
         WHERE o.country_code = market AND (p_site IS NULL OR o.site_id = p_site)
           AND o.order_date >= p_start AND o.order_date < p_end
           AND o.status NOT IN ('Draft','Cancelled','Rejected')
           AND (o.currency IS NULL OR o.currency = CASE market WHEN 'ET' THEN 'ETB' ELSE 'KES' END);
        RETURN jsonb_build_object('orderValue',orders_total,'orderCount',orders_count,
            'pendingOrderCount',pending_count,'pendingOrderValue',pending_total);
    END IF;

    SELECT coalesce(sum(s.total),0), count(*) INTO sales_total,sales_count FROM public.sales s
     WHERE s.country_code = market AND (p_site IS NULL OR s.site_id = p_site)
       AND s.sale_date >= trading_start AND s.sale_date < trading_end
       AND s.status NOT IN ('Cancelled','Voided','Refunded')
       AND (s.currency IS NULL OR s.currency = CASE market WHEN 'ET' THEN 'ETB' ELSE 'KES' END);

    IF p_report = 'Operations' THEN
        RETURN jsonb_build_object('recordedSales',sales_total,'transactionCount',sales_count,
            'averageTicket',CASE WHEN sales_count = 0 THEN 0 ELSE sales_total/sales_count END);
    END IF;

    SELECT coalesce(sum(e.amount),0) INTO expense_total FROM public.expenses e
     WHERE e.country_code = market AND (p_site IS NULL OR e.site_id = p_site)
       AND e.expense_date >= p_start AND e.expense_date < p_end
       AND e.status IN ('Accepted','Approved','Paid');
    RETURN jsonb_build_object('recordedSales',sales_total,'transactionCount',sales_count,
        'approvedAndPaidExpenses',expense_total);
END
$function$;
REVOKE ALL ON FUNCTION public.get_settings_archive_report(text,uuid,date,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_settings_archive_report(text,uuid,date,date,text) TO authenticated;
