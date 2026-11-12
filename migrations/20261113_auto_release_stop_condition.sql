-- Enforce release stop-condition auto-pause on heartbeat sync failure rate breach

CREATE OR REPLACE FUNCTION public.report_terminal_heartbeat(
    p_terminal_key text,
    p_site_id uuid,
    p_platform text DEFAULT 'web',
    p_app_version text DEFAULT '0.0.0',
    p_schema_version integer DEFAULT 4,
    p_pending_sync_count integer DEFAULT 0,
    p_failed_sync_count integer DEFAULT 0,
    p_last_sync_error text DEFAULT NULL,
    p_last_synced_at timestamptz DEFAULT NULL,
    p_device_label text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $$
DECLARE
    v_actor_id uuid;
    v_site public.sites%ROWTYPE;
    v_country text;
    v_key text;
    v_platform text;
    v_version text;
    v_schema integer;
    v_pending integer;
    v_failed integer;
    v_error text;
    v_label text;
    v_terminal public.app_terminals%ROWTYPE;
    v_policy public.app_release_policies%ROWTYPE;
    v_policy_found boolean := false;
    v_total_recent integer := 0;
    v_failed_recent integer := 0;
    v_error_rate numeric(5, 2) := 0;
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authenticated session required';
    END IF;

    v_key := left(NULLIF(btrim(p_terminal_key), ''), 120);
    IF v_key IS NULL THEN
        RAISE EXCEPTION 'Terminal key is required';
    END IF;

    SELECT * INTO v_site
    FROM public.sites
    WHERE id = p_site_id
    LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Site not found';
    END IF;

    v_country := upper(COALESCE(NULLIF(v_site.country, ''), 'ET'));
    IF v_country NOT IN ('ET', 'KE') THEN
        RAISE EXCEPTION 'Unsupported site country boundary';
    END IF;

    IF NOT public.is_site_in_my_authorized_scope(v_site.id::text, v_country) THEN
        RAISE EXCEPTION 'Terminal site is outside the authenticated employee scope';
    END IF;

    v_platform := CASE
        WHEN lower(COALESCE(p_platform, '')) IN ('web', 'windows', 'macos', 'linux', 'android', 'ios')
            THEN lower(p_platform)
        ELSE 'web'
    END;
    v_version := COALESCE(left(NULLIF(btrim(p_app_version), ''), 40), '0.0.0');
    v_schema := GREATEST(1, LEAST(COALESCE(p_schema_version, 4), 1000));
    v_pending := GREATEST(0, COALESCE(p_pending_sync_count, 0));
    v_failed := GREATEST(0, COALESCE(p_failed_sync_count, 0));
    v_error := left(NULLIF(btrim(p_last_sync_error), ''), 500);
    v_label := left(NULLIF(btrim(p_device_label), ''), 120);

    INSERT INTO public.app_terminals (
        terminal_key,
        site_id,
        country_code,
        platform,
        app_version,
        schema_version,
        release_channel,
        pending_sync_count,
        failed_sync_count,
        last_sync_error,
        last_synced_at,
        last_heartbeat_at,
        status,
        last_actor_id,
        device_label
    ) VALUES (
        v_key,
        v_site.id,
        v_country,
        v_platform,
        v_version,
        v_schema,
        'stable',
        v_pending,
        v_failed,
        v_error,
        p_last_synced_at,
        now(),
        'active',
        v_actor_id,
        v_label
    )
    ON CONFLICT (terminal_key) DO UPDATE SET
        site_id = EXCLUDED.site_id,
        country_code = EXCLUDED.country_code,
        platform = EXCLUDED.platform,
        app_version = EXCLUDED.app_version,
        schema_version = EXCLUDED.schema_version,
        pending_sync_count = EXCLUDED.pending_sync_count,
        failed_sync_count = EXCLUDED.failed_sync_count,
        last_sync_error = EXCLUDED.last_sync_error,
        last_synced_at = COALESCE(EXCLUDED.last_synced_at, public.app_terminals.last_synced_at),
        last_heartbeat_at = now(),
        last_actor_id = v_actor_id,
        device_label = COALESCE(EXCLUDED.device_label, public.app_terminals.device_label),
        updated_at = now()
    RETURNING * INTO v_terminal;

    SELECT * INTO v_policy
    FROM public.app_release_policies
    WHERE country_code = v_terminal.country_code
      AND release_channel = v_terminal.release_channel
    LIMIT 1;
    v_policy_found := FOUND;

    -- Auto-pause rollout when recent active fleet failure rate breaches channel stop-condition threshold
    IF v_policy_found AND NOT v_policy.rollout_paused THEN
        SELECT
            count(*)::integer,
            count(*) FILTER (WHERE t.failed_sync_count > 0)::integer
        INTO v_total_recent, v_failed_recent
        FROM public.app_terminals t
        WHERE t.country_code = v_terminal.country_code
          AND t.release_channel = v_terminal.release_channel
          AND t.status <> 'revoked'
          AND t.last_heartbeat_at >= now() - interval '24 hours';

        IF v_total_recent >= 3 THEN
            v_error_rate := round((v_failed_recent::numeric / v_total_recent::numeric) * 100, 2);
            IF v_error_rate > v_policy.max_sync_error_rate THEN
                UPDATE public.app_release_policies
                SET rollout_paused = true,
                    pause_reason = left(
                        format(
                            'Auto-paused: %s%% sync failure rate (%s/%s terminals) exceeded %s%% threshold',
                            v_error_rate,
                            v_failed_recent,
                            v_total_recent,
                            v_policy.max_sync_error_rate
                        ),
                        300
                    ),
                    updated_at = now()
                WHERE id = v_policy.id
                RETURNING * INTO v_policy;
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'terminal', to_jsonb(v_terminal),
        'policy', CASE WHEN v_policy_found THEN to_jsonb(v_policy) ELSE NULL END
    );
END;
$$;
