-- Store performance derives from completed receipts and settled returns.
CREATE TABLE IF NOT EXISTS private.store_performance_events (
    source_type text NOT NULL CHECK (source_type IN ('sale','return')),
    source_id uuid NOT NULL,
    sale_id uuid NOT NULL REFERENCES public.sales(id),
    site_id uuid NOT NULL REFERENCES public.sites(id),
    country_code text NOT NULL CHECK (country_code IN ('ET','KE')),
    reference text NOT NULL,
    eligible_profit numeric NOT NULL,
    profit_per_point integer NOT NULL CHECK (profit_per_point>0),
    commission_per_point integer NOT NULL CHECK (commission_per_point>=0),
    manager_share integer NOT NULL CHECK (manager_share BETWEEN 0 AND 100),
    points integer NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (source_type,source_id)
);
ALTER TABLE private.store_performance_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.store_performance_events FROM PUBLIC,anon,authenticated;
CREATE INDEX IF NOT EXISTS store_performance_site_period_idx
    ON private.store_performance_events(site_id,country_code,recorded_at DESC);
CREATE INDEX IF NOT EXISTS store_performance_sale_idx
    ON private.store_performance_events(sale_id);

CREATE OR REPLACE FUNCTION private.record_store_sale_performance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE config jsonb; item_cost numeric; profit numeric; divisor integer; sale public.sales%ROWTYPE;
BEGIN
    SELECT * INTO sale FROM public.sales WHERE id=NEW.id;
    IF sale.status IS DISTINCT FROM 'Completed' OR sale.fulfillment_status IS DISTINCT FROM 'Delivered'
       OR sale.shift_id IS NULL OR sale.cashier_id IS NULL OR NOT private.workplace_points_enabled(sale.site_id)
       OR NOT EXISTS (
           SELECT 1 FROM public.sites s JOIN public.employees e ON e.site_id=s.id
           JOIN public.shifts h ON h.site_id=s.id
           WHERE s.id=sale.site_id AND s.type='Store' AND s.country=sale.country_code
             AND h.id=sale.shift_id AND h.country_code=sale.country_code AND h.cashier_id=e.id
             AND e.id=sale.cashier_id AND lower(e.status)='active'
       ) THEN RETURN NULL; END IF;
    SELECT sum(cost_price*quantity) INTO item_cost FROM public.sale_items WHERE sale_id=sale.id
    HAVING count(*)>0 AND bool_and(product_id IS NOT NULL AND cost_price>0);
    IF item_cost IS NULL THEN RETURN NULL; END IF;

    SELECT country_configs->sale.country_code INTO config FROM public.system_config
    WHERE id='00000000-0000-0000-0000-000000000001';
    divisor:=coalesce((config->>'storeProfitPerPoint')::integer,100);
    profit:=greatest(0,coalesce(sale.total,0)-coalesce(sale.tax,0)-coalesce(sale.rounding_adjustment,0)-item_cost);
    INSERT INTO private.store_performance_events(source_type,source_id,sale_id,site_id,country_code,
        reference,eligible_profit,profit_per_point,commission_per_point,manager_share,points)
    VALUES('sale',sale.id,sale.id,sale.site_id,sale.country_code,coalesce(sale.receipt_number,sale.id::text),
        profit,divisor,coalesce((config->>'storeCommissionPerPoint')::integer,0),
        coalesce((config->>'storeManagerShare')::integer,35),least(floor(profit/divisor),2147483647)::integer)
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.record_store_sale_performance() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS record_store_sale_performance ON public.sales;
CREATE CONSTRAINT TRIGGER record_store_sale_performance
AFTER INSERT OR UPDATE OF fulfillment_status ON public.sales DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION private.record_store_sale_performance();

CREATE OR REPLACE FUNCTION private.reverse_store_return_performance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE original private.store_performance_events%ROWTYPE; refund_profit numeric;
    previous_reversal numeric; previous_points bigint; next_points integer; sale_total numeric;
BEGIN
    IF NEW.status IS DISTINCT FROM 'settled' OR OLD.status='settled' THEN RETURN NEW; END IF;
    SELECT * INTO original FROM private.store_performance_events
    WHERE source_type='sale' AND source_id=NEW.sale_id AND site_id=NEW.site_id AND country_code=NEW.country_code FOR UPDATE;
    IF NOT FOUND THEN RETURN NEW; END IF;
    SELECT total INTO sale_total FROM public.sales WHERE id=original.sale_id;
    SELECT coalesce(-sum(eligible_profit),0),coalesce(-sum(points),0) INTO previous_reversal,previous_points
    FROM private.store_performance_events WHERE sale_id=original.sale_id AND source_type='return';
    refund_profit:=least(greatest(0,original.eligible_profit-previous_reversal),
         round(original.eligible_profit*coalesce(NEW.refund_amount/nullif(sale_total,0),0),2));
    next_points:=greatest(0,original.points-floor(greatest(0,original.eligible_profit-previous_reversal-refund_profit)/original.profit_per_point))::integer;
    INSERT INTO private.store_performance_events(source_type,source_id,sale_id,site_id,country_code,reference,
        eligible_profit,profit_per_point,commission_per_point,manager_share,points)
    VALUES('return',NEW.id,original.sale_id,original.site_id,original.country_code,original.reference,-refund_profit,
        original.profit_per_point,original.commission_per_point,original.manager_share,-(next_points-previous_points)::integer)
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.reverse_store_return_performance() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS reverse_store_return_performance ON public.fulfillment_return_requests;
CREATE TRIGGER reverse_store_return_performance AFTER UPDATE OF status ON public.fulfillment_return_requests
FOR EACH ROW EXECUTE FUNCTION private.reverse_store_return_performance();

CREATE OR REPLACE FUNCTION private.read_store_performance(p_site uuid,p_country text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; month_start timestamptz; enabled boolean;
BEGIN
    SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
    IF actor.id IS NULL OR NOT public.is_site_in_my_authorized_scope(p_site::text,p_country)
       OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id=p_site AND country=p_country AND type='Store')
       OR NOT (public.get_my_role() IN ('group_ceo','country_managing_director','country_operations_director',
            'country_finance_director','regional_operations_manager','regional_finance_manager','area_operations_manager')
         OR (actor.site_id=p_site AND public.get_my_role() IN ('store_manager','assistant_store_manager','shift_supervisor')))
    THEN RAISE EXCEPTION 'Store performance is outside this account scope' USING ERRCODE='42501'; END IF;
    enabled:=private.workplace_points_enabled(p_site);
    month_start:=date_trunc('month',now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi';
    RETURN (
        SELECT jsonb_build_object('enabled',enabled,
            'points',coalesce(sum(p.points),0),
            'profit',coalesce(sum(p.eligible_profit),0),
            'managerEstimate',greatest(0,round(coalesce(sum(p.points::numeric*p.commission_per_point*p.manager_share/100),0))),
            'teamEstimate',greatest(0,round(coalesce(sum(p.points::numeric*p.commission_per_point*(100-p.manager_share)/100),0))),
            'counterReviews',(SELECT count(*) FROM public.shifts h WHERE h.site_id=p_site AND h.country_code=p_country
                AND h.count_submitted_at IS NOT NULL AND h.status IN ('Closed','Flagged') AND h.variance_flagged),
            'stockCountOpen',EXISTS(SELECT 1 FROM private.store_inventory_closings c
                WHERE c.site_id=p_site AND c.country_code=p_country AND c.status='counting'),
            'rows',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.recorded_at DESC) FROM (
                SELECT source_type,reference,eligible_profit,profit_per_point,points,recorded_at
                FROM private.store_performance_events
                WHERE site_id=p_site AND country_code=p_country ORDER BY recorded_at DESC,source_id LIMIT 25
            ) r),'[]'::jsonb))
        FROM private.store_performance_events p
        WHERE p.site_id=p_site AND p.country_code=p_country AND p.recorded_at>=month_start
    );
END $$;
REVOKE ALL ON FUNCTION private.read_store_performance(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.read_store_performance(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.read_store_performance(p_site uuid,p_country text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
    SELECT private.read_store_performance(p_site,p_country)
$$;
REVOKE ALL ON FUNCTION public.read_store_performance(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_store_performance(uuid,text) TO authenticated;
