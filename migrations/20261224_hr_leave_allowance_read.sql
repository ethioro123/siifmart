-- Expose only the country-specific allowance reference, including to staff
-- who are not authorized to edit the complete workforce policy.
CREATE OR REPLACE FUNCTION private.read_country_leave_allowances(p_country text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE result jsonb;
BEGIN
    IF auth.uid() IS NULL OR NOT private.has_active_operational_employee()
        OR NOT coalesce(public.is_country_in_my_authorized_scope(upper(p_country)),false) THEN
        RAISE EXCEPTION 'Workforce policy is outside this account scope' USING ERRCODE = '42501';
    END IF;
    SELECT jsonb_build_object(
        'countryCode', country_code,
        'annualLeaveDays', annual_leave_days,
        'sickLeaveDays', sick_leave_days,
        'maxCarryOverDays', carry_over_max_days
    ) INTO result FROM public.hr_country_policies WHERE country_code = upper(p_country);
    IF result IS NULL THEN RAISE EXCEPTION 'Leave allowance configuration unavailable'; END IF;
    RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION private.read_country_leave_allowances(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.read_country_leave_allowances(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.read_country_leave_allowances(p_country text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $function$
    SELECT private.read_country_leave_allowances(p_country);
$function$;
REVOKE ALL ON FUNCTION public.read_country_leave_allowances(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_country_leave_allowances(text) TO authenticated;
