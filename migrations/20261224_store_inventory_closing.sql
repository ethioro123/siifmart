CREATE TABLE private.store_inventory_closings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id uuid NOT NULL REFERENCES public.sites(id),
    country_code text NOT NULL CHECK (country_code IN ('ET', 'KE')),
    business_date date NOT NULL,
    started_at timestamptz NOT NULL,
    started_by uuid NOT NULL REFERENCES public.employees(id),
    status text NOT NULL DEFAULT 'counting' CHECK (status IN ('counting', 'completed', 'cancelled')),
    ended_at timestamptz,
    ended_by uuid REFERENCES public.employees(id)
);
CREATE UNIQUE INDEX store_inventory_closings_day ON private.store_inventory_closings(site_id, country_code, business_date)
    WHERE status <> 'cancelled';
CREATE UNIQUE INDEX store_inventory_closings_active ON private.store_inventory_closings(site_id, country_code)
    WHERE status = 'counting';

CREATE TABLE private.store_inventory_closing_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    closing_id uuid NOT NULL REFERENCES private.store_inventory_closings(id),
    sku text,
    name text NOT NULL,
    sold_qty numeric NOT NULL,
    expected_qty numeric,
    first_qty numeric,
    first_by uuid REFERENCES public.employees(id),
    first_at timestamptz,
    recount_qty numeric,
    recount_by uuid REFERENCES public.employees(id),
    recount_at timestamptz,
    CHECK (first_by IS NULL OR recount_by IS DISTINCT FROM first_by)
);
CREATE INDEX store_inventory_closing_items_page ON private.store_inventory_closing_items(closing_id, sku, name, id);
ALTER TABLE private.store_inventory_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.store_inventory_closing_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.store_inventory_closings, private.store_inventory_closing_items FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.store_inventory_closing_access(p_site uuid, p_country text, p_manage boolean)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    actor public.employees%ROWTYPE;
    role_name text;
BEGIN
    SELECT * INTO actor FROM public.employees
    WHERE id = public.get_my_employee_id() AND lower(status) = 'active';
    role_name := public.normalize_role(actor.role);
    IF auth.uid() IS NULL OR actor.id IS NULL
       OR NOT coalesce(public.is_country_in_my_authorized_scope(p_country), false)
       OR NOT coalesce(public.is_site_in_my_authorized_scope(p_site::text, p_country), false)
       OR NOT EXISTS (SELECT 1 FROM public.sites s WHERE s.id = p_site AND s.country = p_country
                      AND s.type IN ('Store', 'Dark Store') AND lower(s.status) = 'active')
       OR (role_name IS DISTINCT FROM 'group_ceo' AND NOT coalesce(role_name IN (
           'country_operations_director', 'store_manager', 'inventory_manager', 'inventory_control_supervisor'
       ), false) AND (p_manage OR NOT coalesce(role_name IN ('inventory_controller', 'stock_counter', 'inventory_specialist', 'stock_clerk'), false))) THEN
        RAISE EXCEPTION 'Store closing access denied' USING ERRCODE = '42501';
    END IF;
    RETURN actor.id;
END;
$$;

CREATE FUNCTION private.store_inventory_closing_read(p_site uuid, p_country text, p_date date, p_page integer, p_shortages boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    actor uuid := private.store_inventory_closing_access(p_site, p_country, false);
    closing private.store_inventory_closings%ROWTYPE;
    manager boolean;
    entries jsonb;
    remaining integer;
    total integer;
    page integer := greatest(0, least(coalesce(p_page, 0), 100000));
BEGIN
    SELECT public.normalize_role(e.role) IN ('group_ceo', 'country_operations_director', 'store_manager',
        'inventory_manager', 'inventory_control_supervisor') INTO manager FROM public.employees e WHERE e.id = actor;
    SELECT * INTO closing FROM private.store_inventory_closings c
    WHERE c.site_id = p_site AND c.country_code = p_country AND c.business_date = p_date AND c.status <> 'cancelled';
    IF closing.id IS NULL THEN
        RETURN jsonb_build_object('status', 'none', 'canManage', manager, 'activeDate',
            (SELECT c.business_date FROM private.store_inventory_closings c WHERE c.site_id = p_site
             AND c.country_code = p_country AND c.status = 'counting'));
    END IF;
    IF closing.status = 'completed' AND NOT manager THEN
        RETURN jsonb_build_object('status', 'restricted', 'canManage', false);
    END IF;

    SELECT count(*) FILTER (WHERE i.expected_qty IS NOT NULL AND
               (i.first_qty IS NULL OR (i.first_qty <> i.expected_qty AND i.recount_qty IS NULL))),
           count(*) FILTER (WHERE NOT p_shortages OR closing.status <> 'completed'
               OR i.expected_qty > coalesce(i.recount_qty, i.first_qty))
    INTO remaining, total FROM private.store_inventory_closing_items i WHERE i.closing_id = closing.id;

    SELECT coalesce(jsonb_agg(row.data ORDER BY row.sku, row.name, row.id), '[]'::jsonb) INTO entries
    FROM (
        SELECT i.sku, i.name, i.id, jsonb_build_object(
            'id', i.id, 'sku', i.sku, 'name', i.name,
            'sold', CASE WHEN closing.status = 'completed' THEN i.sold_qty END,
            'expected', CASE WHEN closing.status = 'completed' THEN i.expected_qty END,
            'counted', CASE WHEN closing.status = 'completed' THEN coalesce(i.recount_qty, i.first_qty) END,
            'shortage', CASE WHEN closing.status = 'completed' AND i.expected_qty IS NOT NULL
                THEN greatest(i.expected_qty - coalesce(i.recount_qty, i.first_qty), 0) END,
            'countState', CASE WHEN closing.status = 'completed' OR i.expected_qty IS NULL THEN 'none'
                WHEN i.first_qty IS NULL THEN 'first'
                WHEN i.recount_qty IS NOT NULL OR i.first_qty = i.expected_qty THEN 'saved'
                WHEN i.first_by = actor THEN 'waiting' ELSE 'recount' END
        ) AS data
        FROM private.store_inventory_closing_items i WHERE i.closing_id = closing.id
          AND (closing.status = 'completed' OR i.expected_qty IS NOT NULL)
          AND (NOT p_shortages OR closing.status <> 'completed' OR i.expected_qty > coalesce(i.recount_qty, i.first_qty))
        ORDER BY i.sku, i.name, i.id OFFSET page::bigint * 25 LIMIT 25
    ) row;
    IF closing.status = 'counting' THEN
        SELECT count(*) INTO total FROM private.store_inventory_closing_items i
        WHERE i.closing_id = closing.id AND i.expected_qty IS NOT NULL;
    END IF;
    RETURN jsonb_build_object('status', closing.status, 'id', closing.id, 'canManage', manager,
        'startedAt', closing.started_at, 'remaining', remaining, 'hasMore', (page::bigint + 1) * 25 < total, 'items', entries);
END;
$$;

CREATE FUNCTION private.store_inventory_closing_sales(p_site uuid, p_country text, p_date date, p_cutoff timestamptz)
RETURNS TABLE (sku text, name text, quantity numeric) LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT p.sku::text, min(si.product_name)::text, sum(si.quantity)
    FROM public.sales s JOIN public.sale_items si ON si.sale_id = s.id
    LEFT JOIN public.products p ON p.id = si.product_id AND p.site_id = p_site
    WHERE s.site_id = p_site AND s.country_code = p_country
      AND s.sale_date >= (p_date::timestamp AT TIME ZONE 'Africa/Nairobi') AND s.sale_date <= p_cutoff
      AND lower(s.status) IN ('completed', 'partially refunded', 'refunded')
    GROUP BY p.sku, CASE WHEN p.sku IS NULL THEN si.product_name::text END;
$$;
REVOKE ALL ON FUNCTION private.store_inventory_closing_sales(uuid, text, date, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.store_inventory_closing_write(
    p_site uuid, p_country text, p_date date, p_action text, p_closing uuid, p_item uuid, p_quantity numeric
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    actor uuid := private.store_inventory_closing_access(p_site, p_country, p_action IS DISTINCT FROM 'count');
    closing private.store_inventory_closings%ROWTYPE;
    item private.store_inventory_closing_items%ROWTYPE;
    cutoff timestamptz;
BEGIN
    IF p_date IS NULL OR p_action IS NULL OR p_action NOT IN ('start', 'count', 'finish', 'cancel') THEN
        RAISE EXCEPTION 'Invalid store closing command' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('store-close:' || p_site::text, 0));
    SELECT * INTO closing FROM private.store_inventory_closings c
    WHERE c.site_id = p_site AND c.country_code = p_country AND c.business_date = p_date AND c.status <> 'cancelled';

    IF p_action = 'start' THEN
        IF closing.id IS NOT NULL THEN RETURN 'saved'; END IF;
        IF p_date <> (clock_timestamp() AT TIME ZONE 'Africa/Nairobi')::date THEN RETURN 'todayOnly'; END IF;
        IF EXISTS (SELECT 1 FROM private.store_inventory_closings c
                   WHERE c.site_id = p_site AND c.country_code = p_country AND c.status = 'counting') THEN RETURN 'previousOpen'; END IF;
        IF EXISTS (SELECT 1 FROM public.shifts s WHERE s.site_id = p_site AND s.country_code = p_country
                   AND lower(s.status) = 'open') THEN RETURN 'openShifts'; END IF;
        cutoff := clock_timestamp();
        INSERT INTO private.store_inventory_closings(site_id, country_code, business_date, started_at, started_by)
        VALUES (p_site, p_country, p_date, cutoff, actor) RETURNING * INTO closing;
        -- Materialize the sale totals and stock balances from one database snapshot.
        WITH stock AS (
            SELECT p.sku::text AS sku, min(p.name)::text AS name, sum(coalesce(p.stock, 0)) AS expected
            FROM public.products p WHERE p.site_id = p_site
              AND (coalesce(p.stock, 0) <> 0 OR lower(coalesce(p.status, 'active')) NOT IN ('inactive', 'archived', 'deleted'))
            GROUP BY p.sku
        )
        INSERT INTO private.store_inventory_closing_items(closing_id, sku, name, sold_qty, expected_qty)
        SELECT closing.id, coalesce(stock.sku, sold.sku), coalesce(stock.name, sold.name), coalesce(sold.quantity, 0),
               coalesce(stock.expected, CASE WHEN sold.sku IS NOT NULL THEN 0 END)
        FROM stock FULL JOIN private.store_inventory_closing_sales(p_site, p_country, p_date, cutoff) sold
            ON sold.sku = stock.sku;
        RETURN 'saved';
    END IF;

    IF closing.id IS NULL OR closing.id IS DISTINCT FROM p_closing THEN RETURN 'closed'; END IF;
    IF closing.status = 'completed' AND p_action = 'finish' THEN RETURN 'saved'; END IF;
    IF closing.status <> 'counting' THEN RETURN 'closed'; END IF;

    IF p_action = 'count' THEN
        IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 1000000000 OR round(p_quantity, 4) <> p_quantity THEN
            RETURN 'invalidCount';
        END IF;
        SELECT * INTO item FROM private.store_inventory_closing_items i
        WHERE i.id = p_item AND i.closing_id = closing.id AND i.expected_qty IS NOT NULL;
        IF item.id IS NULL THEN RETURN 'closed'; END IF;
        IF item.first_qty IS NULL THEN
            UPDATE private.store_inventory_closing_items SET first_qty = p_quantity, first_by = actor, first_at = clock_timestamp()
            WHERE id = item.id;
        ELSIF (item.first_by = actor AND item.first_qty = p_quantity)
           OR (item.recount_by = actor AND item.recount_qty = p_quantity) THEN
            RETURN 'saved';
        ELSIF item.first_qty <> item.expected_qty AND item.recount_qty IS NULL AND item.first_by <> actor THEN
            UPDATE private.store_inventory_closing_items SET recount_qty = p_quantity, recount_by = actor, recount_at = clock_timestamp()
            WHERE id = item.id;
        ELSE
            RETURN 'countLocked';
        END IF;
        RETURN 'saved';
    END IF;

    IF p_action = 'finish' THEN
        IF EXISTS (SELECT 1 FROM private.store_inventory_closing_items i WHERE i.closing_id = closing.id
                   AND i.expected_qty IS NOT NULL AND (i.first_qty IS NULL OR (i.first_qty <> i.expected_qty AND i.recount_qty IS NULL))) THEN
            RETURN 'countsPending';
        END IF;
        IF EXISTS (SELECT 1 FROM public.shifts s WHERE s.site_id = p_site AND s.country_code = p_country AND lower(s.status) = 'open')
           OR EXISTS (SELECT 1 FROM public.stock_movements m WHERE m.site_id = p_site AND m.created_at >= closing.started_at)
           OR EXISTS (
               SELECT 1 FROM (
                   SELECT p.sku, sum(coalesce(p.stock, 0)) AS quantity FROM public.products p WHERE p.site_id = p_site
                   GROUP BY p.sku
               ) current_stock FULL JOIN (
                   SELECT i.sku, i.expected_qty FROM private.store_inventory_closing_items i
                   WHERE i.closing_id = closing.id AND i.expected_qty IS NOT NULL
               ) snapshot ON snapshot.sku = current_stock.sku
               WHERE coalesce(current_stock.quantity, 0) <> coalesce(snapshot.expected_qty, 0)
           )
           OR EXISTS (
               SELECT 1 FROM (
                   SELECT sold.sku, CASE WHEN sold.sku IS NULL THEN sold.name END AS unmatched_name, sold.quantity
                   FROM private.store_inventory_closing_sales(p_site, p_country, p_date, clock_timestamp()) sold
                   UNION ALL
                   SELECT i.sku, CASE WHEN i.sku IS NULL THEN i.name END, -i.sold_qty
                   FROM private.store_inventory_closing_items i WHERE i.closing_id = closing.id
               ) changes GROUP BY changes.sku, changes.unmatched_name HAVING sum(changes.quantity) <> 0
           )
           OR EXISTS (SELECT 1 FROM public.sales s WHERE s.site_id = p_site AND s.country_code = p_country
                      AND s.sale_date >= (p_date::timestamp AT TIME ZONE 'Africa/Nairobi')
                      AND greatest(s.created_at, s.updated_at) >= closing.started_at) THEN
            RETURN 'changed';
        END IF;
    END IF;

    UPDATE private.store_inventory_closings SET status = CASE WHEN p_action = 'finish' THEN 'completed' ELSE 'cancelled' END,
        ended_at = clock_timestamp(), ended_by = actor WHERE id = closing.id;
    RETURN 'saved';
END;
$$;

CREATE FUNCTION public.get_store_inventory_closing(p_site uuid, p_country text, p_date date, p_page integer, p_shortages boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
    SELECT private.store_inventory_closing_read(p_site, p_country, p_date, p_page, coalesce(p_shortages, false));
$$;
CREATE FUNCTION public.write_store_inventory_closing(
    p_site uuid, p_country text, p_date date, p_action text, p_closing uuid, p_item uuid, p_quantity numeric
) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
    SELECT private.store_inventory_closing_write(p_site, p_country, p_date, p_action, p_closing, p_item, p_quantity);
$$;

REVOKE ALL ON FUNCTION private.store_inventory_closing_access(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.store_inventory_closing_read(uuid, text, date, integer, boolean),
    private.store_inventory_closing_write(uuid, text, date, text, uuid, uuid, numeric),
    public.get_store_inventory_closing(uuid, text, date, integer, boolean),
    public.write_store_inventory_closing(uuid, text, date, text, uuid, uuid, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.store_inventory_closing_read(uuid, text, date, integer, boolean),
    private.store_inventory_closing_write(uuid, text, date, text, uuid, uuid, numeric),
    public.get_store_inventory_closing(uuid, text, date, integer, boolean),
    public.write_store_inventory_closing(uuid, text, date, text, uuid, uuid, numeric) TO authenticated;
