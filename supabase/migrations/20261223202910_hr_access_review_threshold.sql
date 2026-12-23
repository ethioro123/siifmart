CREATE OR REPLACE FUNCTION private.read_access_review_threshold(p_country text)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE threshold integer;
BEGIN
    IF auth.uid() IS NULL OR NOT private.has_active_operational_employee()
        OR NOT coalesce(public.is_country_in_my_authorized_scope(upper(p_country)),false)
        OR lower(coalesce(public.get_my_role(),'')) NOT IN (
            'group_ceo','country_managing_director','country_hr_director','regional_hr_manager','hr_generalist',
            'country_compliance_manager','regional_compliance_manager'
        ) THEN
        RAISE EXCEPTION 'Access review policy is outside this account scope' USING ERRCODE='42501';
    END IF;
    SELECT dormant_account_threshold_days INTO threshold
      FROM public.hr_country_policies WHERE country_code=upper(p_country);
    IF threshold IS NULL OR threshold < 0 THEN RAISE EXCEPTION 'Access review threshold unavailable'; END IF;
    RETURN threshold;
END
$function$;
REVOKE ALL ON FUNCTION private.read_access_review_threshold(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.read_access_review_threshold(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.read_access_review_threshold(p_country text)
RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $function$
    SELECT private.read_access_review_threshold(p_country);
$function$;
REVOKE ALL ON FUNCTION public.read_access_review_threshold(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_access_review_threshold(text) TO authenticated;
