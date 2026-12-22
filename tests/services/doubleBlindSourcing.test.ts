import { beforeEach, describe, expect, it, vi } from 'vitest';
import { doubleBlindSourcingService } from '../../services/double-blind-sourcing.service';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));

describe('double-blind sourcing service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('opens a country-scoped weekly cycle through the protected procedure', async () => {
    rpc.mockResolvedValueOnce({ data: 'week-1', error: null });
    await expect(doubleBlindSourcingService.openSourcingWeek('et', '2026-12-23', '2026-12-26T10:00:00Z')).resolves.toBe('week-1');
    expect(rpc).toHaveBeenCalledWith('open_sourcing_week', {
      p_country: 'ET', p_week_start: '2026-12-23', p_deadline: '2026-12-26T10:00:00Z'
    });
  });

  it('loads only the caller market-pulse assignments through the bounded RPC', async () => {
    rpc.mockResolvedValueOnce({ data: [{ assignment_id: 'a1', product_master_id: 'p1', sku: 'ET-RI-1', product_name: 'Rice', due_at: '2026-12-27T10:00:00Z', status: 'open' }], error: null });
    const rows = await doubleBlindSourcingService.listMarketPulse();
    expect(rpc).toHaveBeenCalledWith('list_my_market_pulse', { p_limit: 25, p_offset: 0 });
    expect(rows[0]).toMatchObject({ assignmentId: 'a1', productName: 'Rice' });
  });

  it('keeps free delivery at zero and submits phone quote facts', async () => {
    rpc.mockResolvedValueOnce({ data: 'quote-1', error: null });
    await doubleBlindSourcingService.submitMarketPulse({
      assignmentId: 'a1', goodsPrice: 1200, wholesalerName: 'Merkato Trader', wholesalerPhone: '0911223344',
      marketArea: 'Merkato', stockAvailable: true, deliveryMode: 'supplier_free', transportFee: 500
    });
    expect(rpc).toHaveBeenCalledWith('submit_market_pulse_quote', expect.objectContaining({
      p_assignment_id: 'a1', p_goods_price: 1200, p_transport_fee: 0, p_attachment_url: null
    }));
  });

  it('rejects fractional quotes locally', async () => {
    await expect(doubleBlindSourcingService.submitMarketPulse({
      assignmentId: 'a1', goodsPrice: 1200.5, wholesalerName: 'Trader', wholesalerPhone: '0911223344',
      marketArea: 'Shola', stockAvailable: true, deliveryMode: 'supplier_free', transportFee: 0
    })).rejects.toThrow(/whole numbers/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('submits a blind offer without receiving benchmark values', async () => {
    rpc.mockResolvedValueOnce({ data: { offerId: 'o1', status: 'revision_available', attemptsRemaining: 1 }, error: null });
    const result = await doubleBlindSourcingService.submitCompetitiveOffer({
      poItemId: 'item-1', itemPrice: 950, deliveryCost: 50, vatAmount: 0, originMarket: 'Merkato'
    });
    expect(rpc).toHaveBeenCalledWith('submit_competitive_offer', {
      p_po_item_id: 'item-1', p_item_price: 950, p_delivery_cost: 50, p_vat_amount: 0, p_origin_market: 'Merkato'
    });
    expect(result).toEqual({ offerId: 'o1', status: 'revision_available', attemptsRemaining: 1 });
    expect(result).not.toHaveProperty('storeFloor');
  });
});
