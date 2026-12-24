import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../../lib/supabase';
import { transfersService } from '../../services/transfers.service';
import { wmsJobsService } from '../../services/wms-jobs.service';

afterEach(() => vi.restoreAllMocks());

describe('destination transfer detail reads', () => {
    const id = 'd97adb9e-ece3-40fb-a15f-9eef63b79063';
    const maskedLines = [{ productId: 'product-1', sku: 'ET-TEFF', name: 'Teff' }];

    it.each([
        {
            base: 'wms_jobs', masked: 'blind_receiving_wms',
            read: () => wmsJobsService.getById(id),
            row: { id, type: 'TRANSFER', line_items: maskedLines, transfer_status: 'Delivered', items_count: 0 }
        },
        {
            base: 'transfers', masked: 'blind_receiving_transfers',
            read: () => transfersService.getById(id),
            row: { id, items: maskedLines, transfer_status: 'Delivered' }
        }
    ])('uses $masked when the uncounted row is hidden from the destination', async ({ base, masked, read, row }) => {
        const from = vi.spyOn(supabase, 'from').mockImplementation(table => {
            const query = {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
                maybeSingle: vi.fn().mockResolvedValue({ data: table === masked ? row : null, error: null })
            };
            return query as never;
        });
        const result = await read();
        expect(from.mock.calls.map(([table]) => table)).toEqual([base, masked]);
        expect(result).toMatchObject({ id, transferStatus: 'Delivered' });
        expect(JSON.stringify(result)).not.toMatch(/expectedQty|deliveredQty/);
    });
});
