import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sourcingGuardrailsService } from '../../services/sourcing-guardrails.service';

const { mockRpc, mockFrom } = vi.hoisted(() => ({ mockRpc: vi.fn(), mockFrom: vi.fn() }));

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: mockRpc, from: mockFrom }
}));

describe('sourcing guardrails service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('changes sourcing mode only through the trusted procedure', async () => {
    mockRpc.mockResolvedValueOnce({ data: { id: 'master-1' }, error: null });
    await sourcingGuardrailsService.setSourcingMode('master-1', 'fixed_contract');
    expect(mockRpc).toHaveBeenCalledWith('set_product_sourcing_mode', {
      p_product_master_id: 'master-1',
      p_mode: 'fixed_contract'
    });
  });

  it('rejects fractional manufacturer prices before a database call', async () => {
    await expect(sourcingGuardrailsService.createPriceList({
      productMasterId: 'master-1',
      supplierId: 'supplier-1',
      unitPrice: 125.5,
      effectiveFrom: '2026-12-23'
    })).rejects.toThrow(/whole number/i);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('creates a whole-number manufacturer price list through the trusted procedure', async () => {
    mockRpc.mockResolvedValueOnce({
      data: {
        id: 'price-1', country_code: 'ET', product_master_id: 'master-1', supplier_id: 'supplier-1',
        unit_price: 126, currency: 'ETB', effective_from: '2026-12-23', effective_to: null,
        status: 'draft', created_by: 'employee-1', approved_by: null, approved_at: null
      },
      error: null
    });

    const result = await sourcingGuardrailsService.createPriceList({
      productMasterId: 'master-1', supplierId: 'supplier-1', unitPrice: 126, effectiveFrom: '2026-12-23'
    });

    expect(mockRpc).toHaveBeenCalledWith('create_manufacturer_price_list', {
      p_product_master_id: 'master-1', p_supplier_id: 'supplier-1', p_unit_price: 126,
      p_effective_from: '2026-12-23', p_effective_to: null
    });
    expect(result.unitPrice).toBe(126);
  });
});
