-- 1. Move Abdalla Mohammed (ET-SIIF0040, country_managing_director) from
--    Adama Regional Administration (ADA) to Central Operations (ET-HQ).
-- 2. Enforce at the database level that Corporate HQ directorate roles
--    (group_* executives and country_* directors) can never be assigned to a
--    regional site (region_code IS NOT NULL) or regional scope.

UPDATE public.employees
SET site_id = 'bb0425bc-3119-449a-a685-b871e552bee0',
    scope_level = 'HQ',
    region_code = NULL,
    updated_at = now()
WHERE id = '497bda37-154c-4fcd-8b7d-58bbd65cef74'
  AND code = 'ET-SIIF0040'
  AND role = 'country_managing_director'
  AND site_id = 'a1111111-1111-4000-8000-000000000020';

CREATE OR REPLACE FUNCTION public.guard_hq_directorate_site_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
    v_role text := public.normalize_role(NEW.role);
    v_site_region text;
    v_site_code text;
    v_site_name text;
BEGIN
    IF v_role = ANY (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
        'country_managing_director', 'country_operations_director', 'country_finance_director',
        'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
        'country_technology_director', 'country_compliance_manager'
    ]) THEN
        IF NEW.site_id IS NOT NULL THEN
            SELECT s.region_code, s.code, s.name
              INTO v_site_region, v_site_code, v_site_name
              FROM public.sites s
             WHERE s.id = NEW.site_id;

            IF nullif(btrim(coalesce(v_site_region, '')), '') IS NOT NULL THEN
                RAISE EXCEPTION 'Corporate HQ directorate role "%" cannot be assigned to regional site "% (%)"',
                    v_role, coalesce(v_site_name, v_site_code, NEW.site_id::text), v_site_region
                    USING ERRCODE = '22023';
            END IF;
        END IF;

        IF nullif(btrim(coalesce(NEW.region_code, '')), '') IS NOT NULL THEN
            RAISE EXCEPTION 'Corporate HQ directorate role "%" cannot carry a regional code ("%")',
                v_role, NEW.region_code
                USING ERRCODE = '22023';
        END IF;

        IF upper(coalesce(NEW.scope_level, 'HQ')) = 'REGIONAL' THEN
            RAISE EXCEPTION 'Corporate HQ directorate role "%" must use HQ scope, not REGIONAL',
                v_role
                USING ERRCODE = '22023';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS guard_hq_directorate_site_scope ON public.employees;
CREATE TRIGGER guard_hq_directorate_site_scope
    BEFORE INSERT OR UPDATE OF role, site_id, region_code, scope_level
    ON public.employees
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_hq_directorate_site_scope();
