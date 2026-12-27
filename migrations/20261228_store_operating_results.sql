BEGIN;

-- An approved monthly payroll run is the source for labor, including bonuses,
-- before employee deductions. The matching expense is only a payment voucher.
CREATE OR REPLACE FUNCTION private.store_operating_results(
    p_country text, p_site uuid, p_month_offset integer, p_page integer
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    actor_role text;
    home_country text;
    home_site uuid;
    month_start date;
    month_end date;
    from_at timestamptz;
    until_at timestamptz;
    show_profit boolean;
    result jsonb;
BEGIN
    SELECT public.normalize_role(e.role), home.country, e.site_id
    INTO actor_role, home_country, home_site
    FROM public.employees e
    JOIN public.sites home ON home.id = e.site_id
    WHERE e.id = auth.uid() AND lower(e.status) = 'active';

    IF p_country IS NULL OR p_country NOT IN ('KE','ET')
       OR p_month_offset IS NULL OR p_month_offset NOT BETWEEN 0 AND 12
       OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 1000
       OR actor_role IS NULL
       OR (actor_role <> 'group_ceo' AND home_country IS DISTINCT FROM p_country)
       OR actor_role NOT IN (
           'store_manager','assistant_store_manager','area_operations_manager','regional_operations_manager',
           'country_operations_director','country_managing_director','group_ceo','group_cfo',
           'country_finance_director','regional_finance_manager','accountant','auditor','store_operations_auditor',
           'country_compliance_manager','group_cae'
       ) THEN
        RAISE EXCEPTION 'Store financial results are outside your scope' USING ERRCODE = '42501';
    END IF;

    IF p_site IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.sites s WHERE s.id = p_site AND s.type = 'Store' AND s.country = p_country
        AND CASE WHEN actor_role IN ('store_manager','assistant_store_manager','store_operations_auditor')
                 THEN s.id = home_site ELSE private.finance_site_scope(s.id::text, p_country) END
    ) THEN
        RAISE EXCEPTION 'Store financial results are outside your scope' USING ERRCODE = '42501';
    END IF;

    IF p_site IS NULL THEN
        RETURN (
            SELECT jsonb_build_object('stores', coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.name, s.id), '[]'::jsonb))
            FROM (
                SELECT id, name FROM public.sites s
                WHERE s.country = p_country AND s.type = 'Store'
                AND CASE WHEN actor_role IN ('store_manager','assistant_store_manager','store_operations_auditor')
                         THEN s.id = home_site ELSE private.finance_site_scope(s.id::text, p_country) END
                ORDER BY s.name, s.id LIMIT 26 OFFSET p_page * 25
            ) s
        );
    END IF;

    -- Kenya and Ethiopia share UTC+03:00. Use the store calendar, not the device timezone.
    month_start := (date_trunc('month', now() AT TIME ZONE 'Africa/Nairobi')
                    - make_interval(months => p_month_offset))::date;
    month_end := (month_start + interval '1 month')::date;
    from_at := month_start::timestamp AT TIME ZONE 'Africa/Nairobi';
    until_at := least(month_end::timestamp AT TIME ZONE 'Africa/Nairobi', now());
    show_profit := actor_role IN (
        'country_operations_director','country_managing_director','group_ceo','group_cfo',
        'country_finance_director','regional_finance_manager','accountant','auditor',
        'store_operations_auditor','country_compliance_manager','group_cae'
    );

    WITH sold AS MATERIALIZED (
        SELECT s.id, s.total, s.tax
        FROM public.sales s
        WHERE s.site_id = p_site AND s.country_code = p_country AND s.sale_date >= from_at AND s.sale_date < until_at
          AND (s.status IN ('Completed','Partially Refunded') OR (s.status = 'Refunded' AND EXISTS (
              SELECT 1 FROM public.fulfillment_return_requests r
              WHERE r.sale_id = s.id AND r.site_id = p_site AND r.country_code = p_country AND r.status = 'settled'
          )))
    ), sale_totals AS (
        SELECT coalesce(sum(total - coalesce(tax, 0)), 0) AS revenue FROM sold
    ), merchandise AS (
        SELECT coalesce(sum(i.quantity * i.cost_price), 0) AS cost,
               NOT EXISTS (
                   SELECT 1 FROM sold s WHERE NOT EXISTS (
                       SELECT 1 FROM public.sale_items l WHERE l.sale_id = s.id
                   )
               ) AND count(*) FILTER (WHERE i.cost_price IS NULL OR i.cost_price < 0) = 0 AS complete
        FROM sold s JOIN public.sale_items i ON i.sale_id = s.id
    ), refunds AS (
        SELECT coalesce(sum(round(r.refund_amount * (s.total - coalesce(s.tax, 0)) / nullif(s.total, 0), 2)), 0) AS refunded
        FROM public.fulfillment_return_requests r
        JOIN public.sales s ON s.id = r.sale_id AND s.site_id = p_site AND s.country_code = p_country
        WHERE r.site_id = p_site AND r.country_code = p_country AND r.status = 'settled'
          AND r.settled_at >= from_at AND r.settled_at < until_at AND s.status <> 'Cancelled'
    ), expenses AS (
        SELECT coalesce(sum(e.amount) FILTER (WHERE e.status <> 'Pending' AND lower(btrim(e.category)) = 'rent'), 0) AS rent,
               coalesce(sum(e.amount) FILTER (WHERE e.status <> 'Pending' AND lower(btrim(e.category)) <> 'rent'), 0) AS other,
               count(*) FILTER (WHERE e.status = 'Pending') AS pending
        FROM public.expenses e
        WHERE e.site_id = p_site AND e.country_code = p_country
          AND e.expense_date >= month_start AND e.expense_date < month_end
          AND e.expense_date <= (now() AT TIME ZONE 'Africa/Nairobi')::date
          AND lower(btrim(e.category)) <> 'payroll'
          AND NOT EXISTS (SELECT 1 FROM public.payroll_runs r WHERE r.expense_id = e.id::text
                          AND r.site_id = p_site::text AND r.country_code = p_country)
          AND (e.status = 'Pending' OR (e.status IN ('Approved','Paid') AND e.approved_by_id IS NOT NULL
               AND e.approved_at IS NOT NULL AND e.created_by_id IS DISTINCT FROM e.approved_by_id))
    ), labor AS (
        SELECT CASE WHEN count(*) = 1 THEN sum(r.total_gross_salaries + r.total_bonuses) END AS cost
        FROM public.payroll_runs r
        WHERE r.site_id = p_site::text AND r.country_code = p_country
          AND lower(btrim(r.period)) = lower(to_char(month_start, 'FMMonth YYYY'))
          AND r.status IN ('approved','prepared','disbursed')
          AND r.initiated_by_id IS NOT NULL AND r.hr_approved_by_id IS NOT NULL AND r.finance_approved_by_id IS NOT NULL
          AND r.hr_approved_by_id <> r.finance_approved_by_id
          AND r.initiated_by_id NOT IN (r.hr_approved_by_id, r.finance_approved_by_id)
    )
    SELECT jsonb_build_object(
        'month',month_start,'sales',s.revenue - f.refunded,
        'rent',e.rent,'other',e.other,'employee',l.cost,'pending',e.pending
    ) || CASE WHEN show_profit THEN jsonb_build_object(
        'profit', CASE WHEN m.complete THEN s.revenue - f.refunded - m.cost - e.rent - e.other - l.cost END
    ) ELSE '{}'::jsonb END
    INTO result FROM sale_totals s CROSS JOIN merchandise m CROSS JOIN refunds f
    CROSS JOIN expenses e CROSS JOIN labor l;

    RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.store_operating_results(
    p_country text, p_site uuid DEFAULT NULL, p_month_offset integer DEFAULT 0, p_page integer DEFAULT 0
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
RETURN private.store_operating_results(p_country, p_site, p_month_offset, p_page);

REVOKE ALL ON FUNCTION private.store_operating_results(text,uuid,integer,integer),
    public.store_operating_results(text,uuid,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.store_operating_results(text,uuid,integer,integer),
    public.store_operating_results(text,uuid,integer,integer) TO authenticated;

COMMIT;
