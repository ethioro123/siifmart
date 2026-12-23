-- Run via psql in an empty local store_closing_test database. Everything rolls back.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
    IF current_database() <> 'store_closing_test' OR to_regclass('public.products') IS NOT NULL THEN
        RAISE EXCEPTION 'An empty isolated store_closing_test database is required';
    END IF;
END $$;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA private;
GRANT USAGE ON SCHEMA auth, private TO authenticated;
CREATE TABLE public.sites(id uuid PRIMARY KEY, country text, type text, status text);
CREATE TABLE public.employees(id uuid PRIMARY KEY, site_id uuid, role text, status text);
CREATE TABLE public.products(id uuid PRIMARY KEY, site_id uuid, sku text NOT NULL, name text, stock numeric, status text);
CREATE TABLE public.sales(id uuid PRIMARY KEY, site_id uuid, country_code text, sale_date timestamptz, status text, created_at timestamptz, updated_at timestamptz);
CREATE TABLE public.sale_items(sale_id uuid, product_id uuid, product_name text, quantity numeric);
CREATE TABLE public.shifts(id uuid, site_id uuid, country_code text, status text);
CREATE TABLE public.stock_movements(site_id uuid, created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.normalize_role(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lower($1) $$;
CREATE FUNCTION public.get_my_employee_id() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT auth.uid() $$;
CREATE FUNCTION public.is_country_in_my_authorized_scope(text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM public.employees e JOIN public.sites s ON s.id=e.site_id WHERE e.id=auth.uid() AND s.country=$1) $$;
CREATE FUNCTION public.is_site_in_my_authorized_scope(text,text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM public.employees e JOIN public.sites s ON s.id=e.site_id WHERE e.id=auth.uid() AND s.id::text=$1 AND s.country=$2) $$;

\ir ../../migrations/20261224_store_inventory_closing.sql
DO $$
DECLARE
    store constant uuid := gen_random_uuid();
    other_store constant uuid := gen_random_uuid();
    kenya constant uuid := gen_random_uuid();
    manager constant uuid := gen_random_uuid();
    counter constant uuid := gen_random_uuid();
    second_counter constant uuid := gen_random_uuid();
    item constant uuid := gen_random_uuid();
    other_lot constant uuid := gen_random_uuid();
    receipt constant uuid := gen_random_uuid();
    day constant date := (clock_timestamp() AT TIME ZONE 'Africa/Nairobi')::date;
    sale_time constant timestamptz := day::timestamp AT TIME ZONE 'Africa/Nairobi';
    report jsonb;
    closing uuid;
    line uuid;
    result text;
BEGIN
    INSERT INTO public.sites(id,country,type,status) VALUES (store,'ET','Store','active'), (other_store,'ET','Store','active'), (kenya,'KE','Store','active');
    INSERT INTO public.employees(id,site_id,role,status) VALUES (manager,store,'store_manager','active'),
        (counter,store,'stock_counter','active'), (second_counter,store,'stock_counter','active');
    INSERT INTO public.products(id,site_id,sku,name,stock,status) VALUES
        (item,store,'ET-OIL','Cooking oil',20,'active'), (other_lot,store,'ET-OIL','Cooking oil',2,'active'),
        (gen_random_uuid(),other_store,'ET-OIL','Cooking oil',100,'active');
    INSERT INTO public.sales(id,site_id,country_code,sale_date,status,created_at,updated_at)
    VALUES (receipt,store,'ET',sale_time,'Completed',sale_time,sale_time);
    INSERT INTO public.sale_items(sale_id,product_id,product_name,quantity) VALUES
        (receipt,item,'Cooking oil',7), (receipt,other_lot,'Cooking oil',1), (receipt,NULL,'Delivery fee',1);
    PERFORM set_config('request.jwt.claim.sub', manager::text, true);
    INSERT INTO public.shifts(id,site_id,country_code,status) VALUES (gen_random_uuid(),store,'ET','Open');
    SET LOCAL ROLE authenticated;
    result := public.write_store_inventory_closing(store,'ET',day,'start',NULL,NULL,NULL);
    IF result <> 'openShifts' THEN RAISE EXCEPTION 'Open POS shift was ignored'; END IF;
    RESET ROLE;
    UPDATE public.shifts SET status='Closed' WHERE site_id=store;
    SET LOCAL ROLE authenticated;
    IF public.write_store_inventory_closing(store,'ET',day,'start',NULL,NULL,NULL) <> 'saved' THEN RAISE EXCEPTION 'Start failed'; END IF;
    report := public.get_store_inventory_closing(store,'ET',day,0,false);
    closing := (report->>'id')::uuid;
    line := (report->'items'->0->>'id')::uuid;
    IF jsonb_array_length(report->'items') <> 1 OR report->'items'->0->>'expected' IS NOT NULL
        OR report->'items'->0->>'sold' IS NOT NULL OR report->'items'->0->>'counted' IS NOT NULL THEN
        RAISE EXCEPTION 'Active closing exposed stock or sale evidence';
    END IF;
    PERFORM set_config('request.jwt.claim.sub', counter::text, true);
    IF public.write_store_inventory_closing(store,'ET',day,'count',closing,line,20) <> 'saved' THEN RAISE EXCEPTION 'First count failed'; END IF;
    IF public.write_store_inventory_closing(store,'ET',day,'count',closing,line,21) <> 'countLocked' THEN RAISE EXCEPTION 'First count changed'; END IF;
    BEGIN
        PERFORM public.get_store_inventory_closing(other_store,'ET',day,0,false);
        RAISE EXCEPTION 'Other store report was reachable';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_store_inventory_closing(kenya,'KE',day,0,false);
        RAISE EXCEPTION 'Other country report was reachable';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    PERFORM set_config('request.jwt.claim.sub', manager::text, true);
    IF public.write_store_inventory_closing(store,'ET',day,'finish',closing,NULL,NULL) <> 'countsPending' THEN RAISE EXCEPTION 'Finished without recount'; END IF;
    PERFORM set_config('request.jwt.claim.sub', second_counter::text, true);
    IF public.write_store_inventory_closing(store,'ET',day,'count',closing,line,20) <> 'saved' THEN RAISE EXCEPTION 'Independent recount failed'; END IF;
    PERFORM set_config('request.jwt.claim.sub', manager::text, true);
    RESET ROLE;
    INSERT INTO public.stock_movements(site_id,created_at) VALUES (store,clock_timestamp());
    SET LOCAL ROLE authenticated;
    IF public.write_store_inventory_closing(store,'ET',day,'finish',closing,NULL,NULL) <> 'changed' THEN RAISE EXCEPTION 'Ignored stock movement'; END IF;
    RESET ROLE;
    DELETE FROM public.stock_movements WHERE site_id=store;
    INSERT INTO public.sale_items(sale_id,product_id,product_name,quantity) VALUES (receipt,NULL,'Late sale line',1);
    SET LOCAL ROLE authenticated;
    IF public.write_store_inventory_closing(store,'ET',day,'finish',closing,NULL,NULL) <> 'changed' THEN RAISE EXCEPTION 'Ignored a late sale line'; END IF;
    RESET ROLE;
    DELETE FROM public.sale_items WHERE sale_id=receipt AND product_name='Late sale line';
    SET LOCAL ROLE authenticated;
    IF public.write_store_inventory_closing(store,'ET',day,'finish',closing,NULL,NULL) <> 'saved' THEN RAISE EXCEPTION 'Finalize failed'; END IF;
    report := public.get_store_inventory_closing(store,'ET',day,0,true);
    IF report->>'status' <> 'completed' OR jsonb_array_length(report->'items') <> 1 OR
       NOT (report->'items'->0 @> '{"sold":8,"expected":22,"counted":20,"shortage":2}'::jsonb) THEN
        RAISE EXCEPTION 'Incorrect sold, stock, count or shortage: %', report;
    END IF;
    report := public.get_store_inventory_closing(store,'ET',day,0,false);
    IF jsonb_array_length(report->'items') <> 2 THEN RAISE EXCEPTION 'Missing non-stock sale'; END IF;
    PERFORM set_config('request.jwt.claim.sub', counter::text, true);
    IF public.get_store_inventory_closing(store,'ET',day,0,false)->>'status' <> 'restricted' THEN RAISE EXCEPTION 'Counter could read final report'; END IF;
    RESET ROLE;
    IF (SELECT sum(stock) FROM public.products WHERE site_id=store) <> 22 THEN RAISE EXCEPTION 'Closing changed stock'; END IF;
END;
$$;
ROLLBACK;
