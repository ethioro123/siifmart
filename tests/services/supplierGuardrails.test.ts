import { beforeEach, describe, expect, it, vi } from 'vitest';
import { suppliersService } from '../../services/suppliers.service';

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: mockRpc, from: vi.fn() }
}));

describe('supplier dual verification service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uses the trusted procurement verification procedure', async () => {
    mockRpc.mockResolvedValueOnce({
      data: { id: 'supplier-1', name: 'Harar Coffee', verification_status: 'procurement_verified' },
      error: null
    });

    const supplier = await suppliersService.verifyProcurement('supplier-1');

    expect(mockRpc).toHaveBeenCalledWith('procurement_verify_supplier', {
      p_supplier_id: 'supplier-1'
    });
    expect(supplier.verificationStatus).toBe('procurement_verified');
  });

  it('passes independently checked settlement evidence to the trusted procedure', async () => {
    mockRpc.mockResolvedValueOnce({
      data: {
        id: 'supplier-1',
        name: 'Harar Coffee',
        verification_status: 'verified',
        settlement_channel: 'Telebirr',
        settlement_account_name: 'Harar Coffee PLC',
        settlement_account_reference: '251911223344'
      },
      error: null
    });

    const supplier = await suppliersService.verifySettlement('supplier-1', {
      channel: 'Telebirr',
      accountName: ' Harar Coffee PLC ',
      accountReference: ' 251911223344 '
    });

    expect(mockRpc).toHaveBeenCalledWith('settlement_verify_supplier', {
      p_supplier_id: 'supplier-1',
      p_channel: 'Telebirr',
      p_account_name: 'Harar Coffee PLC',
      p_account_reference: '251911223344'
    });
    expect(supplier.settlementChannel).toBe('Telebirr');
  });
});
