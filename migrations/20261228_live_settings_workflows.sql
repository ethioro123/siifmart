-- Live Database-Backed Settings Workflows Migration
-- Creates:
--   1. public.country_security_policies (replaces localStorage policy draft in SecuritySettings)
--   2. public.country_notification_configs (replaces localStorage draft in NotificationSettings)
--   3. public.country_webhook_subscriptions (replaces disabled Webhooks tab in IntegrationsSettings)
-- All tables enforce country-scoped RLS (TO authenticated), audit logging to system_logs, and safe defaults.

BEGIN;

-- 1. public.country_security_policies
CREATE TABLE IF NOT EXISTS public.country_security_policies (
  country_code text PRIMARY KEY,
  enforce_mfa_admin boolean NOT NULL DEFAULT true,
  enforce_mfa_all boolean NOT NULL DEFAULT false,
  strong_passwords boolean NOT NULL DEFAULT true,
  session_timeout boolean NOT NULL DEFAULT true,
  ip_list text[] NOT NULL DEFAULT '{}'::text[],
  retention_drawer text NOT NULL DEFAULT 'Keep Indefinitely (Recommended)',
  retention_barcode text NOT NULL DEFAULT 'Keep for 7 years (Audit Trail)',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

ALTER TABLE public.country_security_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS country_security_policies_read ON public.country_security_policies;
CREATE POLICY country_security_policies_read ON public.country_security_policies
  FOR SELECT TO authenticated
  USING (is_country_in_my_authorized_scope(country_code));

DROP POLICY IF EXISTS country_security_policies_write_insert ON public.country_security_policies;
CREATE POLICY country_security_policies_write_insert ON public.country_security_policies
  FOR INSERT TO authenticated
  WITH CHECK (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text,
      'country_compliance_manager'::text
    ])
  );

DROP POLICY IF EXISTS country_security_policies_write_update ON public.country_security_policies;
CREATE POLICY country_security_policies_write_update ON public.country_security_policies
  FOR UPDATE TO authenticated
  USING (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text,
      'country_compliance_manager'::text
    ])
  )
  WITH CHECK (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text,
      'country_compliance_manager'::text
    ])
  );

DROP POLICY IF EXISTS country_security_policies_no_delete ON public.country_security_policies;
CREATE POLICY country_security_policies_no_delete ON public.country_security_policies
  FOR DELETE TO authenticated
  USING (false);

INSERT INTO public.country_security_policies (country_code)
VALUES ('ET'), ('KE')
ON CONFLICT (country_code) DO NOTHING;

CREATE OR REPLACE FUNCTION private.audit_security_policy_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor text;
BEGIN
  SELECT e.name INTO v_actor FROM public.employees e WHERE e.id = auth.uid() LIMIT 1;
  INSERT INTO public.system_logs (action, module, user_name, performed_by, country_code, entity_type, entity_id, details)
  VALUES (
    'SECURITY_POLICY_UPDATED',
    'Settings',
    coalesce(v_actor, NEW.updated_by, 'System'),
    coalesce(auth.uid()::text, 'system'),
    upper(NEW.country_code),
    'country_security_policies',
    upper(NEW.country_code),
    jsonb_build_object(
      'enforce_mfa_admin', NEW.enforce_mfa_admin,
      'enforce_mfa_all', NEW.enforce_mfa_all,
      'strong_passwords', NEW.strong_passwords,
      'session_timeout', NEW.session_timeout,
      'ip_count', coalesce(cardinality(NEW.ip_list), 0),
      'retention_drawer', NEW.retention_drawer,
      'retention_barcode', NEW.retention_barcode
    )::text
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_security_policy_change ON public.country_security_policies;
CREATE TRIGGER trg_audit_security_policy_change
  AFTER INSERT OR UPDATE ON public.country_security_policies
  FOR EACH ROW EXECUTE FUNCTION private.audit_security_policy_change();

-- 2. public.country_notification_configs
CREATE TABLE IF NOT EXISTS public.country_notification_configs (
  country_code text PRIMARY KEY,
  email_enabled boolean NOT NULL DEFAULT true,
  sms_enabled boolean NOT NULL DEFAULT false,
  smtp_host text NOT NULL DEFAULT 'smtp.postmarkapp.com',
  smtp_port integer NOT NULL DEFAULT 587 CHECK (smtp_port BETWEEN 1 AND 65535),
  smtp_security text NOT NULL DEFAULT 'TLS Encrypted',
  smtp_from_email text NOT NULL DEFAULT 'notifications@siifmart.com',
  sms_provider text NOT NULL,
  sms_sender_id text NOT NULL,
  templates jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

ALTER TABLE public.country_notification_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS country_notification_configs_read ON public.country_notification_configs;
CREATE POLICY country_notification_configs_read ON public.country_notification_configs
  FOR SELECT TO authenticated
  USING (is_country_in_my_authorized_scope(country_code));

DROP POLICY IF EXISTS country_notification_configs_write_insert ON public.country_notification_configs;
CREATE POLICY country_notification_configs_write_insert ON public.country_notification_configs
  FOR INSERT TO authenticated
  WITH CHECK (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_technology_director'::text
    ])
  );

DROP POLICY IF EXISTS country_notification_configs_write_update ON public.country_notification_configs;
CREATE POLICY country_notification_configs_write_update ON public.country_notification_configs
  FOR UPDATE TO authenticated
  USING (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_technology_director'::text
    ])
  )
  WITH CHECK (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_technology_director'::text
    ])
  );

DROP POLICY IF EXISTS country_notification_configs_no_delete ON public.country_notification_configs;
CREATE POLICY country_notification_configs_no_delete ON public.country_notification_configs
  FOR DELETE TO authenticated
  USING (false);

INSERT INTO public.country_notification_configs (country_code, sms_provider, sms_sender_id)
VALUES
  ('ET', 'Ethio Telecom Enterprise SMS', 'SIIFMART (+251 911 000 000)'),
  ('KE', 'Safaricom SMS / Africa''s Talking', 'SIIFMART (+254 700 000 000)')
ON CONFLICT (country_code) DO NOTHING;

CREATE OR REPLACE FUNCTION private.audit_notification_config_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor text;
BEGIN
  SELECT e.name INTO v_actor FROM public.employees e WHERE e.id = auth.uid() LIMIT 1;
  INSERT INTO public.system_logs (action, module, user_name, performed_by, country_code, entity_type, entity_id, details)
  VALUES (
    'NOTIFICATION_CONFIG_UPDATED',
    'Settings',
    coalesce(v_actor, NEW.updated_by, 'System'),
    coalesce(auth.uid()::text, 'system'),
    upper(NEW.country_code),
    'country_notification_configs',
    upper(NEW.country_code),
    jsonb_build_object(
      'email_enabled', NEW.email_enabled,
      'sms_enabled', NEW.sms_enabled,
      'smtp_host', NEW.smtp_host,
      'smtp_port', NEW.smtp_port,
      'sms_provider', NEW.sms_provider,
      'template_count', coalesce(jsonb_array_length(NEW.templates), 0)
    )::text
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_notification_config_change ON public.country_notification_configs;
CREATE TRIGGER trg_audit_notification_config_change
  AFTER INSERT OR UPDATE ON public.country_notification_configs
  FOR EACH ROW EXECUTE FUNCTION private.audit_notification_config_change();

-- 3. public.country_webhook_subscriptions
CREATE TABLE IF NOT EXISTS public.country_webhook_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('order.created', 'inventory.low', 'customer.signup', 'po.approved', 'shift.closed')),
  endpoint_url text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  description text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (country_code, event_type, endpoint_url)
);

ALTER TABLE public.country_webhook_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS country_webhook_subscriptions_read ON public.country_webhook_subscriptions;
CREATE POLICY country_webhook_subscriptions_read ON public.country_webhook_subscriptions
  FOR SELECT TO authenticated
  USING (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text,
      'regional_it_manager'::text,
      'it_support'::text
    ])
  );

DROP POLICY IF EXISTS country_webhook_subscriptions_insert ON public.country_webhook_subscriptions;
CREATE POLICY country_webhook_subscriptions_insert ON public.country_webhook_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text
    ])
  );

DROP POLICY IF EXISTS country_webhook_subscriptions_update ON public.country_webhook_subscriptions;
CREATE POLICY country_webhook_subscriptions_update ON public.country_webhook_subscriptions
  FOR UPDATE TO authenticated
  USING (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text
    ])
  )
  WITH CHECK (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text
    ])
  );

DROP POLICY IF EXISTS country_webhook_subscriptions_delete ON public.country_webhook_subscriptions;
CREATE POLICY country_webhook_subscriptions_delete ON public.country_webhook_subscriptions
  FOR DELETE TO authenticated
  USING (
    is_country_in_my_authorized_scope(country_code)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_technology_director'::text
    ])
  );

CREATE OR REPLACE FUNCTION private.audit_webhook_subscription_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor text;
  v_row public.country_webhook_subscriptions%ROWTYPE;
BEGIN
  v_row := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  SELECT e.name INTO v_actor FROM public.employees e WHERE e.id = auth.uid() LIMIT 1;
  INSERT INTO public.system_logs (action, module, user_name, performed_by, country_code, entity_type, entity_id, details)
  VALUES (
    'WEBHOOK_SUBSCRIPTION_CHANGED',
    'Settings',
    coalesce(v_actor, v_row.created_by, 'System'),
    coalesce(auth.uid()::text, 'system'),
    upper(v_row.country_code),
    'country_webhook_subscriptions',
    v_row.id::text,
    jsonb_build_object(
      'op', TG_OP,
      'event_type', v_row.event_type,
      'endpoint_url', v_row.endpoint_url,
      'is_active', v_row.is_active
    )::text
  );
  RETURN v_row;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_webhook_subscription_change ON public.country_webhook_subscriptions;
CREATE TRIGGER trg_audit_webhook_subscription_change
  AFTER INSERT OR UPDATE OR DELETE ON public.country_webhook_subscriptions
  FOR EACH ROW EXECUTE FUNCTION private.audit_webhook_subscription_change();

COMMIT;
