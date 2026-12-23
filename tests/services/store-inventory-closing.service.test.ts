import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../../lib/supabase';
import { storeInventoryClosingService } from '../../services/store-inventory-closing.service';

vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));

const scope = { siteId: 'site-ke', country: 'KE', date: '2026-12-24' };

describe('storeInventoryClosingService', () => {
    beforeEach(() => vi.clearAllMocks());

    it('requests a single scoped page with the shortage filter', async () => {
        const data = { status: 'none', canManage: true, activeDate: null };
        vi.mocked(supabase.rpc).mockResolvedValue({ data, error: null } as never);
        await expect(storeInventoryClosingService.read(scope, 1, true)).resolves.toEqual(data);
        expect(supabase.rpc).toHaveBeenCalledWith('get_store_inventory_closing', {
            p_site: 'site-ke', p_country: 'KE', p_date: '2026-12-24', p_page: 1, p_shortages: true,
        });
    });

    it('sends physical quantity without supplying expected stock or the employee identity', async () => {
        vi.mocked(supabase.rpc).mockResolvedValue({ data: 'saved', error: null } as never);
        await expect(storeInventoryClosingService.write(scope, {
            action: 'count', closingId: 'close-1', itemId: 'line-1', quantity: 0,
        })).resolves.toBe('saved');
        expect(supabase.rpc).toHaveBeenCalledWith('write_store_inventory_closing', {
            p_site: 'site-ke', p_country: 'KE', p_date: '2026-12-24', p_action: 'count',
            p_closing: 'close-1', p_item: 'line-1', p_quantity: 0,
        });
    });

    it('propagates a rejected write without fabricating a completed closing', async () => {
        const error = { message: 'Store closing access denied' };
        vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error } as never);
        await expect(storeInventoryClosingService.write(scope, { action: 'finish', closingId: 'close-1' })).rejects.toEqual(error);
    });
});
