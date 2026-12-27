import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { supabase } from '../../lib/supabase';
import { systemConfigService } from '../../services/config.service';
import { sitesService } from '../../services/sites.service';
import { categoryZonesService } from '../../services/category-zones.service';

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

describe('Settings functional fixes regression checks', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('systemConfigService._mapSettings preserves all 7 WMS persisted root columns and valid fiscalYearStart defaults', () => {
        const mapped = systemConfigService._mapSettings({
            country: 'KE',
            currency: 'KSh',
            timezone: 'Africa/Nairobi',
            require_putaway_quantity_entry: false,
            max_cycle_count_recounts: 3,
            require_second_counter_on_variance: false,
            require_pick_quantity_entry: false,
            require_pack_security_seal: false,
            require_pack_carton_weight: true,
            pack_weight_tolerance_pct: 8,
        });

        expect(mapped.requirePutawayQuantityEntry).toBe(false);
        expect(mapped.maxCycleCountRecounts).toBe(3);
        expect(mapped.requireSecondCounterOnVariance).toBe(false);
        expect(mapped.requirePickQuantityEntry).toBe(false);
        expect(mapped.requirePackSecuritySeal).toBe(false);
        expect(mapped.requirePackCartonWeight).toBe(true);
        expect(mapped.packWeightTolerancePct).toBe(8);
        expect(mapped.fiscalYearStart).toBe('2026-07');

        const etDefault = systemConfigService._mapSettings({
            country: 'ET',
            currency: 'ETB',
            timezone: 'Africa/Addis_Ababa',
        });
        expect(etDefault.fiscalYearStart).toBe('2026-01');
    });

    it('sitesService.update sends tax_jurisdiction_id: null when unassigning a site', async () => {
        vi.mocked(supabase.rpc).mockResolvedValue({
            data: { id: 'site-1', name: 'Main Store', type: 'Store', country: 'ET', tax_jurisdiction_id: null },
            error: null,
        } as never);
        vi.mocked(supabase.from).mockReturnValue({
            select: vi.fn().mockReturnValue({
                in: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue({ data: [], error: null }),
                }),
            }),
        } as never);

        await sitesService.update('site-1', { taxJurisdictionId: null });

        expect(supabase.rpc).toHaveBeenCalledWith('save_site_configuration', {
            p_site_id: 'site-1',
            p_changes: expect.objectContaining({ tax_jurisdiction_id: null }),
            p_source_ids: null,
        });
    });

    it('categoryZonesService uses explicit columns and bounded limits', async () => {
        const limitMock = vi.fn().mockResolvedValue({ data: [], error: null });
        const eqMock = vi.fn().mockReturnValue({ limit: limitMock });
        const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
        vi.mocked(supabase.from).mockReturnValue({ select: selectMock } as never);

        await categoryZonesService.getMappings('site-1');
        expect(selectMock).toHaveBeenCalledWith('id,site_id,category,default_zone,created_at,updated_at');
        expect(limitMock).toHaveBeenCalledWith(200);

        const singleMock = vi.fn().mockResolvedValue({
            data: { id: 'cz-1', site_id: 'site-1', category: 'Beverages', default_zone: 'Zone A' },
            error: null,
        });
        const upsertSelect = vi.fn().mockReturnValue({ single: singleMock });
        vi.mocked(supabase.from).mockReturnValue({
            upsert: vi.fn().mockReturnValue({ select: upsertSelect }),
        } as never);

        await categoryZonesService.setMapping('site-1', 'Beverages', 'Zone A');
        expect(upsertSelect).toHaveBeenCalledWith('id,site_id,category,default_zone,created_at,updated_at');
    });

    it('RLS alignment migration covers warehouse_zones, category_zones, and system_config', () => {
        const sql = readFileSync(
            resolve(process.cwd(), 'migrations/20261228_fix_settings_functional_rls.sql'),
            'utf8'
        );
        expect(sql).toContain('is_country_in_my_authorized_scope((s.country)::text)');
        expect(sql).toMatch(/CREATE POLICY zones_update_scoped ON public\.warehouse_zones[\s\S]*TO authenticated/);
        expect(sql).toContain("'country_supply_chain_director'::text");
        expect(sql).toContain('CREATE POLICY category_zones_scoped ON public.category_zones');
        expect(sql).toContain('CREATE POLICY config_update_authorized ON public.system_config');
    });
});
