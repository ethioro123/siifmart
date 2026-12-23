CREATE OR REPLACE FUNCTION private.start_wms_count_session(p_site_id uuid, p_count_type text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, pg_temp
AS $function$
DECLARE
    v_employee_id uuid := public.get_my_employee_id();
    v_role text := lower(trim(coalesce(public.get_my_role(), '')));
    v_country text;
    v_strategy text;
    v_session_id uuid;
BEGIN
    IF auth.uid() IS NULL OR v_employee_id IS NULL OR NOT private.has_active_operational_employee() THEN
        RAISE EXCEPTION 'An authenticated employee profile is required';
    END IF;
    IF v_role NOT IN (
        'group_ceo', 'ceo', 'super_admin', 'admin',
        'country_managing_director', 'country_operations_director', 'country_supply_chain_director',
        'regional_operations_manager', 'regional_supply_chain_manager', 'area_operations_manager',
        'warehouse_manager', 'warehouse_operations_manager', 'inventory_manager', 'store_manager',
        'operations_manager', 'inventory_control_supervisor', 'inventory_controller',
        'returns_waste_supervisor', 'inventory_specialist', 'stock_counter', 'stock_clerk'
    ) THEN
        RAISE EXCEPTION 'This employee role cannot start a count session';
    END IF;
    IF p_count_type IS NULL OR p_count_type NOT IN ('Cycle', 'Spot') THEN
        RAISE EXCEPTION 'Invalid count type';
    END IF;

    SELECT upper(s.country) INTO v_country
      FROM public.sites s
     WHERE s.id = p_site_id AND lower(coalesce(s.status, 'active')) = 'active';
    IF v_country IS NULL OR NOT public.is_site_in_my_authorized_scope(p_site_id::text, v_country) THEN
        RAISE EXCEPTION 'The count site is outside this employee scope';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(p_site_id::text, 0));

    SELECT id INTO v_session_id FROM public.wms_count_sessions
     WHERE site_id = p_site_id AND status = 'Active'
     ORDER BY created_at DESC LIMIT 1;
    IF v_session_id IS NOT NULL THEN RETURN v_session_id; END IF;

    INSERT INTO public.wms_count_sessions(site_id, country_code, count_type, created_by)
    VALUES (p_site_id, v_country, p_count_type, v_employee_id)
    RETURNING id INTO v_session_id;

    IF p_count_type = 'Cycle' THEN
        SELECT lower(c.country_configs -> v_country ->> 'cycleCountStrategy')
          INTO v_strategy
          FROM public.system_config c
         WHERE c.id = '00000000-0000-0000-0000-000000000001';
    END IF;

    IF p_count_type = 'Cycle' AND v_strategy = 'random' THEN
        INSERT INTO public.wms_count_items(session_id, product_id, product_name, product_sku, location, expected_qty)
        SELECT v_session_id, p.id, p.name, p.sku, p.location, p.stock
          FROM public.products p
         WHERE p.site_id = p_site_id AND lower(coalesce(p.status, 'active')) = 'active'
         ORDER BY random() LIMIT 10;
    ELSIF p_count_type = 'Cycle' THEN
        INSERT INTO public.wms_count_items(session_id, product_id, product_name, product_sku, location, expected_qty)
        SELECT v_session_id, p.id, p.name, p.sku, p.location, p.stock
          FROM public.products p
         WHERE p.site_id = p_site_id AND lower(coalesce(p.status, 'active')) = 'active'
           AND coalesce(p.location, '') ILIKE 'A%'
         ORDER BY p.location, p.sku LIMIT 10;
    ELSE
        INSERT INTO public.wms_count_items(session_id, product_id, product_name, product_sku, location, expected_qty)
        SELECT v_session_id, p.id, p.name, p.sku, p.location, p.stock
          FROM public.products p
         WHERE p.site_id = p_site_id AND lower(coalesce(p.status, 'active')) = 'active'
         ORDER BY random() LIMIT 5;
    END IF;

    IF NOT FOUND THEN
        DELETE FROM public.wms_count_sessions WHERE id = v_session_id;
        RAISE EXCEPTION 'No active products are available for this count';
    END IF;
    RETURN v_session_id;
END;
$function$;

REVOKE ALL ON FUNCTION private.start_wms_count_session(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.start_wms_count_session(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.start_wms_count_session(p_site_id uuid, p_count_type text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL OR NOT private.has_active_operational_employee() THEN
        RAISE EXCEPTION 'An authenticated active employee is required' USING ERRCODE='42501';
    END IF;
    RETURN private.start_wms_count_session(p_site_id,p_count_type);
END
$function$;
REVOKE ALL ON FUNCTION public.start_wms_count_session(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.start_wms_count_session(uuid,text) TO authenticated;
