import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../../lib/supabase';
import { stockMovementsService } from '../../services/stock-movements.service';
import { transfersService } from '../../services/transfers.service';

afterEach(() => vi.restoreAllMocks());

function mockMovements() {
    const query = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null, count: 0 })
    };
    vi.spyOn(supabase, 'from').mockReturnValue(query as never);
    return query;
}

describe('Inventory transfer movement history', () => {
    it('includes inbound transfer receipts and intersects the transfer, reference and site filters', async () => {
        const query = mockMovements();
        await stockMovementsService.getAll('store-1', undefined, 20, 20, { type: 'TRANSFER', search: 'TR-1001' });

        expect(query.eq.mock.calls).toEqual([['site_id', 'store-1']]);
        expect(query.or.mock.calls).toEqual([
            ['type.in.(TRANSFER,TRANSFER_IN,TRANSFER_OUT),and(type.eq.IN,reason.ilike."Transfer receipt %")'],
            ['product_name.ilike."%tr-1001%",reason.ilike."%tr-1001%"']
        ]);
        expect(query.range).toHaveBeenCalledWith(20, 39);
    });

    it('keeps other movement filters exact and quotes punctuation in search terms', async () => {
        const query = mockMovements();
        await stockMovementsService.getAll('store-1', undefined, 20, 0, { type: 'OUT', search: 'Tea, "Large" (1 kg)' });
        expect(query.eq).toHaveBeenCalledWith('type', 'OUT');
        expect(query.or).toHaveBeenCalledWith(
            'product_name.ilike.' + JSON.stringify('%tea, "large" (1 kg)%')
            + ',reason.ilike.' + JSON.stringify('%tea, "large" (1 kg)%')
        );
    });

    it('searches full and short references as well as movement IDs', async () => {
        const query = mockMovements();
        const uuid = '621f1556-fd41-480e-af91-bce812a70ae9';
        await stockMovementsService.getAll(undefined, undefined, 20, 0, { search: uuid });
        expect(query.or).toHaveBeenLastCalledWith(expect.stringContaining(`reason.ilike."%${uuid}%",id.eq.${uuid}`));
        await stockMovementsService.getAll(undefined, undefined, 20, 0, { search: '621F15' });
        expect(query.or).toHaveBeenLastCalledWith(expect.stringContaining('reason.ilike."%621f15%",and(id.gte.621f1500-'));
    });
});

describe('Regional transfer approval', () => {
    const approver = { approverId: 'manager-1', approverName: 'Operations Manager', approverRole: 'country_operations_director' };
    const transferId = '621f1556-fd41-480e-af91-bce812a70ae9';

    it.each([
        { data: null, error: { message: 'Status Guard: transfer already dispatched' } },
        { data: null, error: { message: 'Network unavailable' } },
        { data: { success: false }, error: null },
        { data: { success: true, transfer_id: 'different-transfer' }, error: null }
    ])('never sends a direct update when server approval is not confirmed', async response => {
        const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue(response as never);
        const from = vi.spyOn(supabase, 'from');
        await expect(transfersService.approve(transferId, approver)).rejects.toMatchObject({
            message: response.error?.message ?? 'The server did not confirm transfer approval.'
        });
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(from).not.toHaveBeenCalled();
    });

    it('returns the confirmed transfer and never replays approval if readback is unavailable', async () => {
        const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: { success: true, transfer_id: transferId }, error: null } as never);
        const saved = { id: transferId, status: 'Approved', transferStatus: 'Approved' } as Awaited<ReturnType<typeof transfersService.getById>>;
        const read = vi.spyOn(transfersService, 'getById').mockResolvedValueOnce(saved).mockRejectedValueOnce(new Error('Unavailable'));
        const from = vi.spyOn(supabase, 'from');
        await expect(transfersService.approve(transferId, approver)).resolves.toEqual(saved);
        await expect(transfersService.approve(transferId, approver)).rejects.toThrow('Approval was recorded');
        expect(read).toHaveBeenCalledWith(transferId);
        expect(rpc).toHaveBeenCalledTimes(2);
        expect(from).not.toHaveBeenCalled();
    });
});
