-- Close privilege-escalation gaps in employees_insert and enforce_employee_update_privileges()
-- so non-CEO actors (including Country Managing Directors) can never insert or promote
-- any account to Group Executive (group_*) or peer Country Managing Director roles.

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
            AND (
                get_my_role() = 'group_ceo'
                OR role::text <> ALL (ARRAY[
                    'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                    'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae'
                ])
            )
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
            AND role::text <> ALL (ARRAY[
                'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
                'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
                'country_managing_director'
            ])
            AND (
                get_my_role() = 'country_managing_director'
                OR role::text <> ALL (ARRAY[
                    'country_operations_director', 'country_finance_director',
                    'country_commercial_director', 'country_supply_chain_director',
                    'country_hr_director', 'country_technology_director', 'country_compliance_manager'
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

CREATE OR REPLACE FUNCTION public.enforce_employee_update_privileges()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
    v_calling_uid UUID;
    v_calling_role TEXT;
    v_is_self BOOLEAN;
    v_is_ceo BOOLEAN;
    v_is_admin BOOLEAN;
    v_is_hr_leadership BOOLEAN;
    v_my_region TEXT;
    v_my_site UUID;
BEGIN
    v_calling_uid := auth.uid();

    IF v_calling_uid IS NULL THEN
        RETURN NEW;
    END IF;

    v_calling_role := public.normalize_role(public.get_my_role());
    v_is_ceo := (v_calling_role = 'group_ceo');
    v_is_admin := (v_calling_role IN ('group_ceo', 'country_managing_director'));
    v_is_hr_leadership := (v_calling_role IN ('country_hr_director'));
    v_my_region := public.get_my_region_code();
    v_my_site := public.get_my_site_id();

    v_is_self := (v_calling_uid = OLD.id OR LOWER(auth.jwt() ->> 'email') = LOWER(OLD.email));

    IF v_is_self AND NOT v_is_ceo THEN
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff are strictly prohibited from modifying their own access role.';
        END IF;

        IF NEW.salary IS DISTINCT FROM OLD.salary THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff are strictly prohibited from modifying their own compensation.';
        END IF;

        IF NEW.status IS DISTINCT FROM OLD.status THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff are strictly prohibited from altering their own employment status.';
        END IF;

        IF NEW.site_id IS DISTINCT FROM OLD.site_id THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff cannot change their own workplace assignment.';
        END IF;

        IF NEW.region_code IS DISTINCT FROM OLD.region_code THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff cannot alter their own regional territory.';
        END IF;

        IF NEW.scope_level IS DISTINCT FROM OLD.scope_level THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff cannot alter their own governance scope.';
        END IF;

        IF NEW.department IS DISTINCT FROM OLD.department THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff cannot modify their department assignment.';
        END IF;

        IF NEW.code IS DISTINCT FROM OLD.code THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff cannot modify their employee identification code.';
        END IF;

        IF NEW.quota_status IS DISTINCT FROM OLD.quota_status OR NEW.quota_approved_by IS DISTINCT FROM OLD.quota_approved_by THEN
            RAISE EXCEPTION 'Security Policy Violation: Staff cannot modify headcount quota records.';
        END IF;
    END IF;

    IF NOT v_is_ceo AND (OLD.role IS DISTINCT FROM NEW.role) THEN
        IF public.normalize_role(NEW.role) = ANY (ARRAY[
            'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
            'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
            'country_managing_director'
        ]) THEN
            RAISE EXCEPTION 'Security Policy Violation: Only the Group CEO can assign executive or Country Managing Director roles.';
        END IF;
    END IF;

    IF NOT v_is_admin AND NOT v_is_hr_leadership THEN
        IF public.normalize_role(NEW.role) = ANY (ARRAY[
            'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
            'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
            'country_managing_director', 'country_operations_director', 'country_finance_director',
            'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
            'country_technology_director', 'country_compliance_manager', 'auditor'
        ]) AND (OLD.role IS DISTINCT FROM NEW.role) THEN
            RAISE EXCEPTION 'Security Policy Violation: Only Executive Administration or HR Leadership can assign corporate HQ roles.';
        END IF;

        IF v_calling_role IN ('regional_operations_manager', 'regional_hr_manager') THEN
            IF NEW.region_code IS DISTINCT FROM OLD.region_code AND NEW.region_code IS DISTINCT FROM v_my_region THEN
                RAISE EXCEPTION 'Security Policy Violation: Regional managers cannot reassign staff to a foreign region.';
            END IF;

            IF NEW.site_id IS DISTINCT FROM OLD.site_id AND NEW.site_id IS NOT NULL THEN
                IF NOT EXISTS (
                    SELECT 1 FROM public.sites
                    WHERE id = NEW.site_id AND (region_code = v_my_region OR v_my_region IS NULL)
                ) THEN
                    RAISE EXCEPTION 'Security Policy Violation: Assigned workplace must reside within your regional boundary.';
                END IF;
            END IF;
        END IF;

        IF public.is_manager() AND v_calling_role NOT IN ('regional_operations_manager', 'regional_hr_manager') THEN
            IF NEW.site_id IS DISTINCT FROM OLD.site_id AND NEW.site_id IS DISTINCT FROM v_my_site THEN
                RAISE EXCEPTION 'Security Policy Violation: Site managers cannot transfer staff to external facilities.';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;
