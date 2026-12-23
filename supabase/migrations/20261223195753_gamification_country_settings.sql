CREATE OR REPLACE FUNCTION private.save_country_bonus_settings(p_country text, p_section text, p_changes jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
    actor public.employees%ROWTYPE;
    config_id constant uuid := '00000000-0000-0000-0000-000000000001';
    market text := upper(trim(p_country));
    keys text[];
    enabled_key text;
    payout_key text;
    key text;
    saved jsonb;
BEGIN
    SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND lower(status) = 'active';
    IF actor.id IS NULL OR lower(actor.role) NOT IN ('group_ceo', 'country_managing_director', 'country_operations_director')
        OR NOT coalesce(public.is_country_in_my_authorized_scope(market), false) THEN
        RAISE EXCEPTION 'Country bonus settings are outside this account scope' USING ERRCODE = '42501';
    END IF;

    CASE p_section
        WHEN 'warehouse' THEN
            enabled_key := 'bonusEnabled';
            payout_key := 'bonusPayoutFrequency';
            keys := ARRAY['bonusTiers','warehousePointsEligibleRoles','warehousePointRules'];
        WHEN 'pos' THEN
            enabled_key := 'posBonusEnabled';
            payout_key := 'posBonusPayoutFrequency';
            keys := ARRAY['posBonusTiers','posRoleDistribution','posPointRules'];
        ELSE
            RAISE EXCEPTION 'Invalid bonus settings section' USING ERRCODE = '22023';
    END CASE;

    IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' OR pg_column_size(p_changes) > 65536
        OR jsonb_typeof(p_changes -> enabled_key) IS DISTINCT FROM 'boolean'
        OR coalesce(p_changes ->> payout_key, '') NOT IN ('weekly','biweekly','monthly') THEN
        RAISE EXCEPTION 'Invalid bonus settings' USING ERRCODE = '22023';
    END IF;
    FOREACH key IN ARRAY keys LOOP
        IF jsonb_typeof(p_changes -> key) IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'Invalid bonus settings list' USING ERRCODE = '22023';
        END IF;
        IF EXISTS (SELECT FROM jsonb_array_elements(p_changes -> key) a WHERE jsonb_typeof(a) <> 'object') THEN
            RAISE EXCEPTION 'Invalid bonus settings entry' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    keys := keys || ARRAY[enabled_key,payout_key];
    IF EXISTS (SELECT FROM jsonb_object_keys(p_changes) k WHERE k <> ALL(keys)) THEN
        RAISE EXCEPTION 'Unexpected bonus settings field' USING ERRCODE = '22023';
    END IF;
    IF p_section = 'warehouse' AND EXISTS (
        SELECT FROM jsonb_array_elements(p_changes -> 'warehousePointRules') r
        WHERE coalesce(r ->> 'points', '') !~ '^[0-9]{1,8}$'
           OR jsonb_typeof(r -> 'enabled') IS DISTINCT FROM 'boolean'
    ) THEN
        RAISE EXCEPTION 'Warehouse rules require nonnegative whole points and an enabled flag' USING ERRCODE = '22023';
    END IF;
    IF p_section = 'pos' THEN
        IF EXISTS (
            SELECT FROM jsonb_array_elements(p_changes -> 'posRoleDistribution') r
            WHERE jsonb_typeof(r -> 'percentage') IS DISTINCT FROM 'number'
        ) THEN
            RAISE EXCEPTION 'Invalid role allocation' USING ERRCODE = '22023';
        END IF;
        IF (SELECT coalesce(sum((r ->> 'percentage')::numeric),0) FROM jsonb_array_elements(p_changes -> 'posRoleDistribution') r) <> 100
            OR EXISTS (SELECT FROM jsonb_array_elements(p_changes -> 'posRoleDistribution') r WHERE (r ->> 'percentage')::numeric NOT BETWEEN 0 AND 100) THEN
            RAISE EXCEPTION 'POS role percentages must total 100' USING ERRCODE = '22023';
        END IF;
    END IF;

    UPDATE public.system_config c
       SET country_configs = jsonb_set(coalesce(c.country_configs,'{}'), ARRAY[market],
               (CASE WHEN jsonb_typeof(c.country_configs -> market) = 'object'
                     THEN c.country_configs -> market ELSE '{}'::jsonb END) || p_changes, true),
           updated_at = now(), updated_by = actor.name
     WHERE c.id = config_id
     RETURNING c.country_configs -> market INTO saved;
    IF saved IS NULL THEN RAISE EXCEPTION 'System settings are unavailable'; END IF;

    INSERT INTO public.system_logs(action, module, user_name, performed_by, country_code, entity_type, details)
    VALUES ('BONUS_SETTINGS_UPDATED', 'Settings', actor.name, actor.id::text, market, 'system_config',
            jsonb_build_object('section', p_section, 'fields', keys)::text);

    RETURN (SELECT jsonb_object_agg(k, saved -> k) FROM unnest(keys) k);
END
$function$;

REVOKE ALL ON FUNCTION private.save_country_bonus_settings(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.save_country_bonus_settings(text,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_country_bonus_settings(p_country text, p_section text, p_changes jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $function$
    SELECT private.save_country_bonus_settings(p_country,p_section,p_changes);
$function$;
REVOKE ALL ON FUNCTION public.save_country_bonus_settings(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_country_bonus_settings(text,text,jsonb) TO authenticated;
