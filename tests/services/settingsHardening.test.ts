import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { supabase } from '../../lib/supabase';
import { logger } from '../../utils/logger';
import { sitesService } from '../../services/sites.service';
import { logisticsZonesService } from '../../services/logisticsZones.service';
import { regionsService } from '../../services/regions.service';
import { systemConfigService } from '../../services/config.service';

vi.mock('../../lib/supabase', () => ({
    supabase: {
        from: vi.fn(),
        rpc: vi.fn(),
    },
    isSupabaseConfigured: () => true,
}));

vi.mock('../../utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

describe('Settings hardening regression checks', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('sitesService uses explicit columns and bounded limits on reads', async () => {
        const limitMock = vi.fn().mockResolvedValue({ data: [], error: null });
        const orderMock = vi.fn().mockReturnValue({ limit: limitMock });
        const neqMock = vi.fn();
        const selectMock = vi.fn().mockReturnValue({ neq: neqMock });
        neqMock.mockReturnValue({ neq: vi.fn().mockReturnValue({ order: orderMock }) });
        vi.mocked(supabase.from).mockReturnValue({ select: selectMock } as never);

        await sitesService.getAll();
        const cols = selectMock.mock.calls[0][0] as string;
        expect(cols).not.toBe('*');
        expect(cols).toContain('id, name, code');
        expect(limitMock).toHaveBeenCalledWith(250);
    });

    it('sitesService.ensureCountryAdministrationSite uses explicit columns and logs failures via logger', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const selectMock = vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
                in: vi.fn().mockReturnValue({
                    limit: vi.fn().mockRejectedValue(new Error('DB offline')),
                }),
            }),
        });
        vi.mocked(supabase.from).mockReturnValue({ select: selectMock } as never);

        const res = await sitesService.ensureCountryAdministrationSite('ET');
        expect(res).toBeNull();
        expect(selectMock.mock.calls[0][0]).not.toBe('*');
        expect(logger.error).toHaveBeenCalledWith(
            'sitesService',
            expect.stringContaining('Administration HQ'),
            expect.any(Error)
        );
        expect(consoleSpy).not.toHaveBeenCalled();
        consoleSpy.mockRestore();
    });

    it('systemConfigService.updateSettings redacts sensitive secrets from top-level and countryConfigs return payloads', async () => {
        const maybeSingle = vi.fn().mockResolvedValue({
            data: { id: '00000000-0000-0000-0000-000000000001' },
            error: null,
        });
        vi.mocked(supabase.from).mockReturnValue({
            update: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                    select: vi.fn().mockReturnValue({ maybeSingle }),
                }),
            }),
        } as never);

        const result = await systemConfigService.updateSettings(
            {
                storeName: 'SIIFMART',
                managerSecurityPin: '1234',
                centralHqCashRefundOtp: '999999',
                mpesaPasskey: 'secret-passkey',
                mpesaConsumerKey: 'secret-key',
                mpesaConsumerSecret: 'secret-consumer',
                countryConfigs: {
                    KE: {
                        storeName: 'SIIFMART KE',
                        managerSecurityPin: '4321',
                        centralHqCashRefundOtp: '111111',
                        mpesaPasskey: 'ke-passkey',
                        mpesaConsumerKey: 'ke-key',
                        mpesaConsumerSecret: 'ke-secret',
                    },
                },
            },
            'CEO'
        );

        expect(result.storeName).toBe('SIIFMART');
        expect(result.managerSecurityPin).toBeUndefined();
        expect(result.centralHqCashRefundOtp).toBeUndefined();
        expect(result.mpesaPasskey).toBeUndefined();
        expect(result.mpesaConsumerKey).toBeUndefined();
        expect(result.mpesaConsumerSecret).toBeUndefined();

        const ke = result.countryConfigs?.KE;
        expect(ke?.storeName).toBe('SIIFMART KE');
        expect(ke?.managerSecurityPin).toBeUndefined();
        expect(ke?.centralHqCashRefundOtp).toBeUndefined();
        expect(ke?.mpesaPasskey).toBeUndefined();
        expect(ke?.mpesaConsumerKey).toBeUndefined();
        expect(ke?.mpesaConsumerSecret).toBeUndefined();
    });

    it('logisticsZonesService.getAll selects explicit columns and bounds rows to 200', async () => {
        const limitMock = vi.fn().mockResolvedValue({ data: [], error: null });
        const orderMock = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ limit: limitMock }) });
        const selectMock = vi.fn().mockReturnValue({ order: orderMock });
        vi.mocked(supabase.from).mockReturnValue({ select: selectMock } as never);

        await logisticsZonesService.getAll('KE');
        expect(selectMock.mock.calls[0][0]).toBe('id, name, description, country, created_at, updated_at');
        expect(limitMock).toHaveBeenCalledWith(200);
    });

    it('regionsService.getRegions bounds rows to 200', async () => {
        const limitMock = vi.fn().mockResolvedValue({ data: [], error: null });
        const orderMock = vi.fn().mockReturnValue({ limit: limitMock });
        const eqMock = vi.fn().mockReturnValue({ order: orderMock });
        const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
        vi.mocked(supabase.from).mockReturnValue({ select: selectMock } as never);

        await regionsService.getRegions('ET');
        expect(limitMock).toHaveBeenCalledWith(200);
    });

    it('RLS hardening migration enforces expected Settings policies', () => {
        const sql = readFileSync(
            resolve(process.cwd(), 'migrations/20261228_harden_settings_rls.sql'),
            'utf8'
        );
        expect(sql).toContain('CREATE POLICY sites_update ON public.sites');
        expect(sql).toContain("normalize_role(get_my_role()) = 'regional_operations_manager'");
        expect(sql).toContain('CREATE POLICY logistics_zones_read_scoped ON public.logistics_zones');
        expect(sql).toContain('is_country_in_my_authorized_scope((country)::text)');
        expect(sql).toContain('DROP POLICY IF EXISTS "Allow HQ write regional_delegation_rules"');
        expect(sql).toContain('CREATE POLICY regional_delegation_rules_insert');
        expect(sql).toContain('CREATE POLICY replenishment_sources_write');
        expect(sql).toContain('CREATE POLICY discount_codes_insert_policy');
        expect(sql).not.toContain("auth.jwt() ->> 'role'");
        expect(sql).toContain('CREATE POLICY config_update_authorized ON public.system_config');
        expect(sql).toMatch(/CREATE POLICY logs_read ON public\.system_logs[\s\S]*TO authenticated/);
    });
});
