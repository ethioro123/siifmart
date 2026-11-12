import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../../lib/supabase';
import { fulfillmentReturnsService, type ReturnSale } from '../../services/fulfillment-returns.service';

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
}));

const baseSale: ReturnSale = {
  id: 'sale-1',
  siteId: 'site-et-1',
  countryCode: 'ET',
  currency: 'ETB',
  receiptNumber: 'ET-100042',
  items: [
    {
      saleItemId: 'line-1',
      productId: 'prod-coffee-1',
      productName: 'Yirgacheffe Coffee 1kg',
      sku: 'ET-COF-1',
      quantitySold: 2.5,
      returnedQuantity: 0,
      remainingQuantity: 2.5,
      unitPrice: 400,
    },
  ],
  total: 1000,
};

describe('POS & Fulfillment Returns flow (Item 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('preserves 5-arg submit_fulfillment_return payload when options metadata is omitted', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: { id: 'ret-1', status: 'pending', refundAmount: 600 },
      error: null,
    } as never);

    const result = await fulfillmentReturnsService.submit('req-1', baseSale, [
      {
        saleItemId: 'line-1',
        quantity: 1.5,
        reason: 'Weighted partial return',
        condition: 'New / Sealed',
        action: 'Restock',
      },
    ]);

    expect(result.id).toBe('ret-1');
    expect(supabase.rpc).toHaveBeenCalledWith('submit_fulfillment_return', {
      p_request: 'req-1',
      p_sale: 'sale-1',
      p_site: 'site-et-1',
      p_country: 'ET',
      p_lines: [
        {
          saleItemId: 'line-1',
          quantity: 1.5,
          reason: 'Weighted partial return',
          condition: 'New / Sealed',
          action: 'Restock',
        },
      ],
    });
  });

  it('forwards tender, phone, and dual-control metadata in 8-arg submit_fulfillment_return payload', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: { id: 'ret-2', status: 'pending', refundAmount: 600 },
      error: null,
    } as never);

    await fulfillmentReturnsService.submit(
      'req-2',
      baseSale,
      [
        {
          saleItemId: 'line-1',
          quantity: 1.5,
          reason: 'Customer return',
          condition: 'New / Sealed',
          action: 'Restock',
        },
      ],
      {
        refundMethod: 'TELEBIRR',
        customerPhone: ' +251911223344 ',
        supervisorVerified: true,
        hqOtpVerified: true,
      }
    );

    expect(supabase.rpc).toHaveBeenCalledWith('submit_fulfillment_return', {
      p_request: 'req-2',
      p_sale: 'sale-1',
      p_site: 'site-et-1',
      p_country: 'ET',
      p_lines: [
        {
          saleItemId: 'line-1',
          quantity: 1.5,
          reason: 'Customer return',
          condition: 'New / Sealed',
          action: 'Restock',
        },
      ],
      p_refund_method: 'TELEBIRR',
      p_customer_phone: '+251911223344',
      p_dual_control_meta: {
        supervisorVerified: true,
        hqOtpVerified: true,
      },
    });
  });

  it('maps Resalable -> Restock and Damaged -> Discard in requestByProduct and forwards options', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: {
        id: 'sale-1',
        site_id: 'site-et-1',
        country_code: 'ET',
        sale_items: [
          { id: 'line-1', product_id: 'prod-coffee-1' },
          { id: 'line-2', product_id: 'prod-oil-1' },
        ],
      },
      error: null,
    });
    const eqMock = vi.fn().mockReturnValue({ single: singleMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
    vi.mocked(supabase.from).mockReturnValue({ select: selectMock } as never);

    vi.mocked(supabase.rpc)
      .mockResolvedValueOnce({ data: baseSale, error: null } as never)
      .mockResolvedValueOnce({ data: { id: 'ret-3', status: 'pending', refundAmount: 400 }, error: null } as never);

    await fulfillmentReturnsService.requestByProduct(
      'sale-1',
      [
        { product_id: 'prod-coffee-1', quantity: 0.5, reason: 'Unopened', condition: 'Resalable' },
        { product_id: 'prod-oil-1', quantity: 1, reason: 'Broken seal', condition: 'Damaged' },
      ],
      'req-3',
      { refundMethod: 'CASH', hqOtpVerified: true }
    );

    expect(supabase.rpc).toHaveBeenNthCalledWith(2, 'submit_fulfillment_return', {
      p_request: 'req-3',
      p_sale: 'sale-1',
      p_site: 'site-et-1',
      p_country: 'ET',
      p_lines: [
        {
          saleItemId: 'line-1',
          quantity: 0.5,
          reason: 'Unopened',
          condition: 'New / Sealed',
          action: 'Restock',
        },
        {
          saleItemId: 'line-2',
          quantity: 1,
          reason: 'Broken seal',
          condition: 'Damaged',
          action: 'Discard',
        },
      ],
      p_refund_method: 'CASH',
      p_customer_phone: null,
      p_dual_control_meta: {
        supervisorVerified: false,
        hqOtpVerified: true,
      },
    });
  });

  it('includes settled status when listing return history', async () => {
    const rangeMock = vi.fn().mockResolvedValue({ data: [], error: null, count: 0 });
    const orderIdMock = vi.fn().mockReturnValue({ range: rangeMock });
    const orderAtMock = vi.fn().mockReturnValue({ order: orderIdMock });
    const inMock = vi.fn().mockReturnValue({ order: orderAtMock });
    const eqCountryMock = vi.fn().mockReturnValue({ in: inMock });
    const eqSiteMock = vi.fn().mockReturnValue({ eq: eqCountryMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqSiteMock });
    vi.mocked(supabase.from).mockReturnValue({ select: selectMock } as never);

    await fulfillmentReturnsService.list('site-et-1', 'ET', 1, true);

    expect(inMock).toHaveBeenCalledWith('status', ['approved', 'settled', 'rejected']);
  });

  it('requires manual reference (>= 4 chars) for CASH/M_PESA/TELEBIRR settlements and allows blank for STORE_CREDIT', async () => {
    await expect(
      fulfillmentReturnsService.settle('ret-1', { refundMethod: 'CASH', reference: '123' })
    ).rejects.toThrow('min 4 characters');
    await expect(
      fulfillmentReturnsService.settle('ret-1', { refundMethod: 'M_PESA', reference: '  ' })
    ).rejects.toThrow('min 4 characters');
    expect(supabase.rpc).not.toHaveBeenCalled();

    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: { id: 'ret-1', status: 'settled', settlementReference: 'CREDIT-ret-1' },
      error: null,
    } as never);

    const creditRes = await fulfillmentReturnsService.settle('ret-1', {
      refundMethod: 'STORE_CREDIT',
      notes: 'Issued customer credit voucher',
    });
    expect(creditRes.status).toBe('settled');
    expect(supabase.rpc).toHaveBeenCalledWith('settle_fulfillment_return', {
      p_request: 'ret-1',
      p_refund_method: 'STORE_CREDIT',
      p_reference: null,
      p_notes: 'Issued customer credit voucher',
      p_customer_phone: null,
    });

    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: { id: 'ret-2', status: 'approved' },
      error: null,
    } as never);

    await expect(
      fulfillmentReturnsService.settle('ret-2', {
        refundMethod: 'TELEBIRR',
        reference: 'TB-998877',
        customerPhone: '+251911223344',
      })
    ).rejects.toThrow('Return settlement was not confirmed');
  });
});
