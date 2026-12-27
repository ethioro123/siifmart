import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { supabase } from '../../lib/supabase';
import {
    securityPolicyService,
    notificationConfigService,
    webhookSubscriptionsService,
    SECURITY_POLICY_COLUMNS,
    NOTIFICATION_CONFIG_COLUMNS,
    WEBHOOK_COLUMNS,
    getDefaultNotificationTemplates,
} from '../../services/live-settings.service';

vi.mock('../../lib/supabase', () => ({
    supabase: {
        from: vi.fn(),
    },
}));

vi.mock('../../utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

describe('Live database-backed Settings workflows', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('securityPolicyService uses explicit columns and validates IP allowlist entries', async () => {
        const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
        const eq = vi.fn().mockReturnValue({ maybeSingle });
        const select = vi.fn().mockReturnValue({ eq });
        vi.mocked(supabase.from).mockReturnValue({ select } as never);

        const loaded = await securityPolicyService.getByCountry('KE');
        expect(loaded.country_code).toBe('KE');
        expect(select).toHaveBeenCalledWith(SECURITY_POLICY_COLUMNS);

        await expect(
            securityPolicyService.save(
                'KE',
                {
                    enforce_mfa_admin: true,
                    enforce_mfa_all: false,
                    strong_passwords: true,
                    session_timeout: true,
                    ip_list: ['not-an-ip'],
                    retention_drawer: 'Keep Indefinitely (Recommended)',
                    retention_barcode: 'Keep for 7 years (Audit Trail)',
                },
                'CEO'
            )
        ).rejects.toThrow();
    });

    it('notificationConfigService uses explicit columns and sovereign ET/KE defaults', async () => {
        const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
        const eq = vi.fn().mockReturnValue({ maybeSingle });
        const select = vi.fn().mockReturnValue({ eq });
        vi.mocked(supabase.from).mockReturnValue({ select } as never);

        const et = await notificationConfigService.getByCountry('ET');
        expect(select).toHaveBeenCalledWith(NOTIFICATION_CONFIG_COLUMNS);
        expect(et.sms_provider).toBe('Ethio Telecom Enterprise SMS');
        expect(et.templates).toHaveLength(4);

        const single = vi.fn().mockResolvedValue({ data: { ...et, sms_enabled: true }, error: null });
        const upsertSelect = vi.fn().mockReturnValue({ single });
        vi.mocked(supabase.from).mockReturnValue({
            upsert: vi.fn().mockReturnValue({ select: upsertSelect }),
        } as never);

        const saved = await notificationConfigService.save(
            'ET',
            {
                email_enabled: true,
                sms_enabled: true,
                smtp_host: 'smtp.postmarkapp.com',
                smtp_port: 587,
                smtp_security: 'TLS Encrypted',
                smtp_from_email: 'ops@siifmart.com',
                sms_provider: 'Ethio Telecom Enterprise SMS',
                sms_sender_id: 'SIIFMART (+251 911 000 000)',
                templates: getDefaultNotificationTemplates('ET'),
            },
            'CEO'
        );
        expect(saved.sms_enabled).toBe(true);
        expect(upsertSelect).toHaveBeenCalledWith(NOTIFICATION_CONFIG_COLUMNS);
    });

    it('webhookSubscriptionsService enforces HTTPS, explicit projections, and limit(100)', async () => {
        const limit = vi.fn().mockResolvedValue({ data: [], error: null });
        const order = vi.fn().mockReturnValue({ limit });
        const eq = vi.fn().mockReturnValue({ order });
        const select = vi.fn().mockReturnValue({ eq });
        vi.mocked(supabase.from).mockReturnValue({ select } as never);

        await webhookSubscriptionsService.listByCountry('KE');
        expect(select).toHaveBeenCalledWith(WEBHOOK_COLUMNS);
        expect(limit).toHaveBeenCalledWith(100);

        await expect(
            webhookSubscriptionsService.create({
                country_code: 'KE',
                event_type: 'order.created',
                endpoint_url: 'http://insecure.example.com/hook',
                created_by: 'CEO',
            })
        ).rejects.toThrow('https://');
    });

    it('migration creates all 3 live Settings tables with RLS and audit triggers', () => {
        const sql = readFileSync(
            resolve(process.cwd(), 'migrations/20261228_live_settings_workflows.sql'),
            'utf8'
        );
        expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.country_security_policies');
        expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.country_notification_configs');
        expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.country_webhook_subscriptions');
        expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
        expect(sql).toContain('trg_audit_security_policy_change');
        expect(sql).toContain('trg_audit_notification_config_change');
        expect(sql).toContain('trg_audit_webhook_subscription_change');
    });
});
