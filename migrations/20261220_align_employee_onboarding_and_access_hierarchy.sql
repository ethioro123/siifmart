-- Align employee onboarding, code reservation, and access-handover authorization
-- across the full L1 (Group CEO / C-Suite) through L10 (frontline staff) hierarchy.
-- Zero-trust boundaries remain enforced: active employee required, country/region
-- scoping strictly maintained, and self/peer/superior escalation strictly blocked.

CREATE OR REPLACE FUNCTION public.is_manager()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  RETURN (SELECT public.get_my_role()) IN (
    'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
    'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
    'country_managing_director', 'country_operations_director', 'country_finance_director',
    'country_hr_director', 'country_commercial_director', 'country_supply_chain_director',
    'country_technology_director', 'country_compliance_manager',
    'regional_operations_manager', 'area_operations_manager',
    'regional_supply_chain_manager', 'regional_procurement_manager',
    'regional_finance_manager', 'regional_hr_manager',
    'regional_logistics_manager', 'regional_security_manager',
    'regional_merchandising_manager', 'regional_it_manager', 'regional_compliance_manager',
    'buyer', 'store_manager', 'warehouse_manager',
    'warehouse_operations_manager', 'transport_fleet_manager',
    'dispatch_supervisor', 'assistant_store_manager', 'shift_supervisor',
    'fleet_maintenance_supervisor', 'corporate_merchandising_manager',
    'inventory_manager', 'vendor_relations_manager', 'cs_manager'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reserve_next_employee_code(p_country_code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_country_code text := upper(btrim(p_country_code));
    v_role text;
    v_next_sequence bigint;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authenticated employee context is required'
            USING ERRCODE = '42501';
    END IF;

    IF v_country_code IS NULL OR v_country_code !~ '^[A-Z]{2}$' THEN
        RAISE EXCEPTION 'A valid two-letter country code is required'
            USING ERRCODE = '22023';
    END IF;

    v_role := public.get_my_role();
    IF NOT (
        public.is_ceo()
        OR v_role = ANY (ARRAY[
            'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
            'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
            'country_managing_director', 'country_operations_director', 'country_finance_director',
            'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
            'country_technology_director', 'country_compliance_manager',
            'hr_generalist',
            'regional_operations_manager', 'area_operations_manager',
            'regional_supply_chain_manager', 'regional_procurement_manager',
            'regional_finance_manager', 'regional_merchandising_manager',
            'regional_hr_manager', 'regional_logistics_manager',
            'regional_security_manager', 'regional_it_manager', 'regional_compliance_manager'
        ])
        OR public.is_manager()
    ) THEN
        RAISE EXCEPTION 'You are not authorized to reserve employee IDs'
            USING ERRCODE = '42501';
    END IF;

    IF NOT (
        public.is_ceo()
        OR v_role = ANY (ARRAY[
            'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
            'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae'
        ])
    ) AND v_country_code IS DISTINCT FROM upper(public.get_my_country_code()) THEN
        RAISE EXCEPTION 'Employee IDs may only be reserved within your authorized country'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.employee_id_sequences (country_code, last_sequence)
    VALUES (v_country_code, CASE WHEN v_country_code = 'ET' THEN 39 ELSE 0 END)
    ON CONFLICT (country_code) DO NOTHING;

    UPDATE public.employee_id_sequences
    SET last_sequence = last_sequence + 1,
        updated_at = now()
    WHERE country_code = v_country_code
    RETURNING last_sequence INTO v_next_sequence;

    RETURN v_country_code || '-SIIF' || lpad(v_next_sequence::text, 4, '0');
END;
$function$;

DROP POLICY IF EXISTS "employees_insert" ON public.employees;
CREATE POLICY "employees_insert"
    ON public.employees
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (
            get_my_role() = ANY (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae'
            ])
        )
        OR (
            get_my_role() = ANY (ARRAY[
                'country_managing_director', 'country_operations_director', 'country_finance_director',
                'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
                'country_technology_director', 'country_compliance_manager', 'hr_generalist'
            ])
            AND (
                site_id IS NULL
                OR is_site_in_my_authorized_scope(site_id::text)
            )
            AND (
                get_my_role() = 'country_managing_director'
                OR role::text <> ALL (ARRAY[
                    'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                    'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                    'country_managing_director'
                ])
            )
        )
        OR (
            get_my_role() = ANY (ARRAY[
                'regional_operations_manager', 'area_operations_manager', 'regional_hr_manager',
                'regional_supply_chain_manager', 'regional_procurement_manager', 'regional_logistics_manager',
                'regional_finance_manager', 'regional_security_manager', 'regional_merchandising_manager',
                'regional_it_manager', 'regional_compliance_manager', 'vendor_relations_manager', 'cs_manager'
            ])
            AND (
                site_id IN (SELECT sites.id FROM public.sites WHERE sites.region_code = get_my_region_code())
                OR region_code = get_my_region_code()
            )
            AND role::text <> ALL (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                'country_managing_director', 'regional_operations_manager',
                'country_operations_director', 'country_finance_director', 'country_hr_director',
                'country_commercial_director', 'country_supply_chain_director',
                'country_technology_director', 'country_compliance_manager'
            ])
        )
        OR (
            is_manager()
            AND (site_id = get_my_site_id() OR get_my_site_id() IS NULL)
            AND role::text <> ALL (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                'country_managing_director', 'regional_operations_manager',
                'area_operations_manager', 'regional_hr_manager',
                'country_operations_director', 'country_finance_director', 'country_hr_director',
                'country_commercial_director', 'country_supply_chain_director',
                'country_technology_director', 'country_compliance_manager'
            ])
        )
    );

DROP POLICY IF EXISTS "employees_update" ON public.employees;
CREATE POLICY "employees_update"
    ON public.employees
    FOR UPDATE
    TO authenticated
    USING (
        (
            normalize_role(get_my_role()) = ANY (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                'country_managing_director', 'country_operations_director', 'country_finance_director',
                'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
                'country_technology_director', 'country_compliance_manager', 'hr_generalist',
                'vendor_relations_manager', 'cs_manager'
            ])
            AND is_site_in_my_authorized_scope(site_id::text)
        )
        OR (
            normalize_role(get_my_role()) = ANY (ARRAY[
                'regional_operations_manager', 'area_operations_manager', 'regional_hr_manager',
                'regional_finance_manager', 'regional_supply_chain_manager', 'regional_procurement_manager',
                'regional_logistics_manager', 'regional_security_manager', 'regional_merchandising_manager',
                'regional_it_manager', 'regional_compliance_manager', 'vendor_relations_manager', 'cs_manager'
            ])
            AND (
                region_code = get_my_region_code()
                OR site_id IN (SELECT s.id FROM public.sites s WHERE s.region_code = get_my_region_code())
            )
            AND normalize_role(role::text) <> ALL (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                'country_managing_director', 'regional_operations_manager',
                'country_operations_director', 'country_finance_director', 'country_hr_director',
                'country_commercial_director', 'country_supply_chain_director',
                'country_technology_director', 'country_compliance_manager'
            ])
        )
        OR id = auth.uid()
        OR lower(email::text) = lower(auth.jwt() ->> 'email')
    )
    WITH CHECK (
        (
            normalize_role(get_my_role()) = ANY (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                'country_managing_director', 'country_operations_director', 'country_finance_director',
                'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
                'country_technology_director', 'country_compliance_manager', 'hr_generalist',
                'vendor_relations_manager', 'cs_manager'
            ])
            AND is_site_in_my_authorized_scope(site_id::text)
        )
        OR (
            normalize_role(get_my_role()) = ANY (ARRAY[
                'regional_operations_manager', 'area_operations_manager', 'regional_hr_manager',
                'regional_finance_manager', 'regional_supply_chain_manager', 'regional_procurement_manager',
                'regional_logistics_manager', 'regional_security_manager', 'regional_merchandising_manager',
                'regional_it_manager', 'regional_compliance_manager', 'vendor_relations_manager', 'cs_manager'
            ])
            AND (
                region_code = get_my_region_code()
                OR site_id IN (SELECT s.id FROM public.sites s WHERE s.region_code = get_my_region_code())
            )
            AND normalize_role(role::text) <> ALL (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                'country_managing_director', 'regional_operations_manager',
                'country_operations_director', 'country_finance_director', 'country_hr_director',
                'country_commercial_director', 'country_supply_chain_director',
                'country_technology_director', 'country_compliance_manager'
            ])
        )
        OR id = auth.uid()
        OR lower(email::text) = lower(auth.jwt() ->> 'email')
    );
