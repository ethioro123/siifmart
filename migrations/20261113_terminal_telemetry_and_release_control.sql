-- Step 2: Terminal Identity, Telemetry Heartbeat, Release Channel Policies & Sales Attribution
-- Multi-country isolated (ET / KE) and expand-and-contract backward compatible.

CREATE TABLE IF NOT EXISTS public.app_terminals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    terminal_key text NOT NULL UNIQUE,
    site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
    country_code text NOT NULL CHECK (upper(country_code) IN ('ET', 'KE')),
    platform text NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'windows', 'macos', 'linux', 'android', 'ios')),
    app_version text NOT NULL DEFAULT '0.0.0',
    schema_version integer NOT NULL DEFAULT 4 CHECK (schema_version >= 1),
    release_channel text NOT NULL DEFAULT 'stable' CHECK (release_channel IN ('internal', 'pilot', 'canary', 'stable')),
    pending_sync_count integer NOT NULL DEFAULT 0 CHECK (pending_sync_count >= 0),
    failed_sync_count integer NOT NULL DEFAULT 0 CHECK (failed_sync_count >= 0),
    last_sync_error text,
    last_synced_at timestamptz,
    last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draining', 'revoked')),
    last_actor_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
    device_label text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_terminals_country_heartbeat
    ON public.app_terminals (country_code, last_heartbeat_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_terminals_site_status
    ON public.app_terminals (site_id, status);

CREATE INDEX IF NOT EXISTS idx_app_terminals_channel_country
    ON public.app_terminals (country_code, release_channel);

CREATE TABLE IF NOT EXISTS public.app_release_policies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    country_code text NOT NULL CHECK (upper(country_code) IN ('ET', 'KE')),
    release_channel text NOT NULL CHECK (release_channel IN ('internal', 'pilot', 'canary', 'stable')),
    target_version text NOT NULL DEFAULT '3.6.2',
    min_supported_version text NOT NULL DEFAULT '3.6.0',
    rollout_paused boolean NOT NULL DEFAULT false,
    pause_reason text,
    max_sync_error_rate numeric(5, 2) NOT NULL DEFAULT 5.00 CHECK (max_sync_error_rate >= 0 AND max_sync_error_rate <= 100),
    feature_flags jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (country_code, release_channel)
);

INSERT INTO public.app_release_policies (
    country_code,
    release_channel,
    target_version,
    min_supported_version,
    rollout_paused,
    max_sync_error_rate,
    feature_flags
)
SELECT
    c.country_code,
    r.release_channel,
    '3.6.2',
    '3.6.0',
    false,
    CASE WHEN r.release_channel IN ('internal', 'pilot') THEN 10.00 ELSE 5.00 END,
    jsonb_build_object(
        'offlineQueueSync', true,
        'safeUpdateBoundary', true,
        'strictTerminalTelemetry', true
    )
FROM (VALUES ('ET'), ('KE')) AS c(country_code)
CROSS JOIN (VALUES ('internal'), ('pilot'), ('canary'), ('stable')) AS r(release_channel)
ON CONFLICT (country_code, release_channel) DO NOTHING;

ALTER TABLE public.app_terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_release_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_terminals_select_scoped" ON public.app_terminals;
CREATE POLICY "app_terminals_select_scoped"
    ON public.app_terminals
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_site_in_my_authorized_scope(site_id::text, country_code)));

DROP POLICY IF EXISTS "app_release_policies_select_scoped" ON public.app_release_policies;
CREATE POLICY "app_release_policies_select_scoped"
    ON public.app_release_policies
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_country_in_my_authorized_scope(country_code)));

-- Expand-and-contract sales attribution columns (backward compatible with older clients)
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS terminal_id text;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_version text;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS sync_origin text NOT NULL DEFAULT 'online';

CREATE INDEX IF NOT EXISTS idx_sales_terminal_created
    ON public.sales (terminal_id, created_at DESC)
    WHERE terminal_id IS NOT NULL;

-- Safely patch create_pos_sale_atomic without overwriting environment-specific guards
DO $$
DECLARE
    v_def text;
    v_old_cols text := '    fulfillment_status,discount_code_id,discount_amount,rounding_adjustment,mobile_payment_channel,mobile_transaction_ref,customer_phone';
    v_new_cols text := '    fulfillment_status,discount_code_id,discount_amount,rounding_adjustment,mobile_payment_channel,mobile_transaction_ref,customer_phone,terminal_id,client_version,sync_origin';
    v_old_vals text := '    nullif(btrim(p_sale->>''mobile_payment_channel''),''''),nullif(btrim(p_sale->>''mobile_transaction_ref''),''''),nullif(btrim(p_sale->>''customer_phone''),'''')';
    v_new_vals text := '    nullif(btrim(p_sale->>''mobile_payment_channel''),''''),nullif(btrim(p_sale->>''mobile_transaction_ref''),''''),nullif(btrim(p_sale->>''customer_phone''),''''),left(nullif(btrim(p_sale->>''terminal_id''),''''),120),left(nullif(btrim(p_sale->>''client_version''),''''),40),CASE WHEN lower(coalesce(p_sale->>''sync_origin'','''')) IN (''online'',''offline_queue'',''retry'') THEN lower(p_sale->>''sync_origin'') ELSE ''online'' END';
BEGIN
    SELECT pg_get_functiondef('public.create_pos_sale_atomic(jsonb, jsonb)'::regprocedure) INTO v_def;
    IF v_def IS NOT NULL AND position('terminal_id' IN v_def) = 0 THEN
        IF position(v_old_cols IN v_def) = 0 OR position(v_old_vals IN v_def) = 0 THEN
            RAISE EXCEPTION 'create_pos_sale_atomic body did not match expected INSERT INTO public.sales block';
        END IF;
        v_def := replace(v_def, v_old_cols, v_new_cols);
        v_def := replace(v_def, v_old_vals, v_new_vals);
        EXECUTE v_def;
    END IF;
END $$;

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

    RETURN jsonb_build_object(
        'terminal', to_jsonb(v_terminal),
        'policy', CASE WHEN FOUND THEN to_jsonb(v_policy) ELSE NULL END
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_release_policy(
    p_country_code text,
    p_release_channel text,
    p_target_version text,
    p_min_supported_version text,
    p_rollout_paused boolean,
    p_pause_reason text DEFAULT NULL,
    p_max_sync_error_rate numeric DEFAULT 5.00,
    p_feature_flags jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $$
DECLARE
    v_actor_id uuid;
    v_role text;
    v_country text;
    v_channel text;
    v_target text;
    v_min text;
    v_policy public.app_release_policies%ROWTYPE;
BEGIN
    v_actor_id := auth.uid();
    v_role := lower(COALESCE(public.get_my_role(), ''));
    IF v_actor_id IS NULL OR v_role NOT IN (
        'group_ceo',
        'country_managing_director',
        'it_support',
        'country_technology_director',
        'regional_it_manager'
    ) THEN
        RAISE EXCEPTION 'Unauthorized to update release policies';
    END IF;

    v_country := upper(COALESCE(NULLIF(btrim(p_country_code), ''), ''));
    IF v_country NOT IN ('ET', 'KE') THEN
        RAISE EXCEPTION 'Invalid country code for release policy';
    END IF;
    IF NOT public.is_country_in_my_authorized_scope(v_country) THEN
        RAISE EXCEPTION 'Release policy country is outside your authorized scope';
    END IF;

    v_channel := lower(COALESCE(NULLIF(btrim(p_release_channel), ''), ''));
    IF v_channel NOT IN ('internal', 'pilot', 'canary', 'stable') THEN
        RAISE EXCEPTION 'Invalid release channel';
    END IF;

    v_target := left(NULLIF(btrim(p_target_version), ''), 40);
    v_min := left(NULLIF(btrim(p_min_supported_version), ''), 40);
    IF v_target IS NULL OR v_min IS NULL THEN
        RAISE EXCEPTION 'Target and minimum supported versions are required';
    END IF;

    IF p_max_sync_error_rate IS NULL OR p_max_sync_error_rate < 0 OR p_max_sync_error_rate > 100 THEN
        RAISE EXCEPTION 'Max sync error rate must be between 0 and 100';
    END IF;

    INSERT INTO public.app_release_policies (
        country_code,
        release_channel,
        target_version,
        min_supported_version,
        rollout_paused,
        pause_reason,
        max_sync_error_rate,
        feature_flags,
        updated_by,
        updated_at
    ) VALUES (
        v_country,
        v_channel,
        v_target,
        v_min,
        COALESCE(p_rollout_paused, false),
        left(NULLIF(btrim(p_pause_reason), ''), 300),
        p_max_sync_error_rate,
        COALESCE(p_feature_flags, '{}'::jsonb),
        v_actor_id,
        now()
    )
    ON CONFLICT (country_code, release_channel) DO UPDATE SET
        target_version = EXCLUDED.target_version,
        min_supported_version = EXCLUDED.min_supported_version,
        rollout_paused = EXCLUDED.rollout_paused,
        pause_reason = EXCLUDED.pause_reason,
        max_sync_error_rate = EXCLUDED.max_sync_error_rate,
        feature_flags = EXCLUDED.feature_flags,
        updated_by = v_actor_id,
        updated_at = now()
    RETURNING * INTO v_policy;

    RETURN to_jsonb(v_policy);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_terminal_status_and_channel(
    p_terminal_id uuid,
    p_status text DEFAULT NULL,
    p_release_channel text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $$
DECLARE
    v_actor_id uuid;
    v_role text;
    v_terminal public.app_terminals%ROWTYPE;
    v_status text;
    v_channel text;
BEGIN
    v_actor_id := auth.uid();
    v_role := lower(COALESCE(public.get_my_role(), ''));
    IF v_actor_id IS NULL OR v_role NOT IN (
        'group_ceo',
        'country_managing_director',
        'it_support',
        'country_technology_director',
        'regional_it_manager'
    ) THEN
        RAISE EXCEPTION 'Unauthorized to manage terminals';
    END IF;

    SELECT * INTO v_terminal
    FROM public.app_terminals
    WHERE id = p_terminal_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Terminal not found';
    END IF;

    IF NOT public.is_country_in_my_authorized_scope(v_terminal.country_code) THEN
        RAISE EXCEPTION 'Terminal is outside your authorized country scope';
    END IF;

    v_status := COALESCE(lower(NULLIF(btrim(p_status), '')), v_terminal.status);
    IF v_status NOT IN ('active', 'draining', 'revoked') THEN
        RAISE EXCEPTION 'Invalid terminal status';
    END IF;

    v_channel := COALESCE(lower(NULLIF(btrim(p_release_channel), '')), v_terminal.release_channel);
    IF v_channel NOT IN ('internal', 'pilot', 'canary', 'stable') THEN
        RAISE EXCEPTION 'Invalid release channel';
    END IF;

    UPDATE public.app_terminals
    SET status = v_status,
        release_channel = v_channel,
        updated_at = now()
    WHERE id = p_terminal_id
    RETURNING * INTO v_terminal;

    RETURN to_jsonb(v_terminal);
END;
$$;

GRANT EXECUTE ON FUNCTION public.report_terminal_heartbeat(text, uuid, text, text, integer, integer, integer, text, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_release_policy(text, text, text, text, boolean, text, numeric, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_terminal_status_and_channel(uuid, text, text) TO authenticated;
