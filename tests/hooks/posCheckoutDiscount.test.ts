// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { usePOSCheckoutActions } from '../../components/pos/hooks/usePOSCheckoutActions';
import type { DiscountCode, SaleRecord, Site, SystemConfig, User } from '../../types';

describe('usePOSCheckoutActions discount lifecycle & whole-number rounding', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  function buildDeps(overrides: Partial<Parameters<typeof usePOSCheckoutActions>[0]> = {}) {
    return {
      cart: [{ id: 'p-1', name: 'Cooking Oil 5L', price: 125, quantity: 1, stock: 10 }] as any,
      selectedPaymentMethod: 'Card' as const,
      setSelectedPaymentMethod: vi.fn(),
      amountTendered: '106',
      setAmountTendered: vi.fn(),
      isPaymentModalOpen: false,
      setIsPaymentModalOpen: vi.fn(),
      isReceiptModalOpen: false,
      setIsReceiptModalOpen: vi.fn(),
      isProcessing: false,
      setIsProcessing: vi.fn(),
      lastSale: null,
      setLastSale: vi.fn(),
      earnedPointsData: null,
      setEarnedPointsData: vi.fn(),
      showPointsPopup: false,
      setShowPointsPopup: vi.fn(),
      selectedCustomer: { id: 'cust-1', name: 'Abebe' } as any,
      setSelectedCustomer: vi.fn(),
      isEmailReceiptModalOpen: false,
      setIsEmailReceiptModalOpen: vi.fn(),
      emailReceiptAddress: '',
      setEmailReceiptAddress: vi.fn(),
      isReceiptPreviewOpen: false,
      setIsReceiptPreviewOpen: vi.fn(),
      receiptPreviewHTML: '',
      setReceiptPreviewHTML: vi.fn(),
      activeSite: { id: 'site-et-1', country: 'ET', currency: 'ETB' } as Site,
      user: { id: 'u-1', name: 'Cashier' } as User,
      settings: {} as SystemConfig,
      subtotal: 125,
      tax: 0,
      taxBreakdown: [],
      total: 106,
      changeDue: 0,
      isPaymentValid: true,
      processSale: vi.fn().mockResolvedValue({ saleId: 'sale-1', receiptNumber: 'R-001' }),
      clearCart: vi.fn(),
      setShowCart: vi.fn(),
      addNotification: vi.fn(),
      sales: [] as SaleRecord[],
      activeShift: { id: 'shift-1', status: 'Open' },
      hasStaleCartPriceChanges: false,
      cartDiscount: 0,
      setCartDiscount: vi.fn(),
      appliedDiscountCode: null,
      setAppliedDiscountCode: vi.fn(),
      setAppliedDiscountCodeDetails: vi.fn(),
      setIsDiscountModalOpen: vi.fn(),
      discountCodeInput: 'VIP15',
      setDiscountCodeInput: vi.fn(),
      setDiscountCodeError: vi.fn(),
      setIsValidatingCode: vi.fn(),
      validateDiscountCode: vi.fn().mockReturnValue({
        valid: true,
        discountCode: {
          id: 'dc-1',
          code: 'VIP15',
          name: 'VIP 15%',
          type: 'PERCENTAGE',
          value: 15,
          country: 'ET',
          validFrom: '2024-01-01',
          validUntil: '2028-12-31',
          usageCount: 0,
          status: 'Active',
          createdBy: 'HQ',
          createdAt: '2026-01-01',
        } as DiscountCode,
      }),
      useDiscountCode: vi.fn(),
      ...overrides,
    };
  }

  it('rounds calculated percentage discounts to whole numbers and does not consume usage on cart apply', () => {
    const deps = buildDeps();
    const { result } = renderHook(() => usePOSCheckoutActions(deps));

    act(() => {
      result.current.handleValidateDiscountCode();
      vi.advanceTimersByTime(350);
    });

    // 15% of 125 = 18.75 -> Math.round(18.75) = 19
    expect(deps.setCartDiscount).toHaveBeenCalledWith(19);
    expect(deps.setAppliedDiscountCode).toHaveBeenCalledWith('dc-1');
    expect(deps.useDiscountCode).not.toHaveBeenCalled();
    expect(deps.validateDiscountCode).toHaveBeenCalledWith('VIP15', 'site-et-1', 125, 'ET', 'cust-1', deps.sales);
  });

  it('clamps fixed discount to whole-number subtotal and records usage once only after verified checkout', async () => {
    const deps = buildDeps({ appliedDiscountCode: 'dc-1', subtotal: 40 });
    const { result } = renderHook(() => usePOSCheckoutActions(deps));

    act(() => {
      result.current.applyDiscountFromCode({ id: 'dc-fix', code: 'FIX100', name: 'Fixed', type: 'FIXED', value: 100 });
    });
    expect(deps.setCartDiscount).toHaveBeenCalledWith(40);
    expect(deps.useDiscountCode).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.handleProcessPayment();
    });
    expect(deps.processSale).toHaveBeenCalledTimes(1);
    expect(deps.useDiscountCode).toHaveBeenCalledTimes(1);
    expect(deps.useDiscountCode).toHaveBeenCalledWith('dc-1');
  });

  it('surfaces backend error and skips local usage increment when sale fails', async () => {
    const deps = buildDeps({
      appliedDiscountCode: 'dc-1',
      processSale: vi.fn().mockRejectedValue(new Error('Discount code usage limit reached for this customer')),
    });
    const { result } = renderHook(() => usePOSCheckoutActions(deps));

    await act(async () => {
      await result.current.handleProcessPayment();
    });

    expect(deps.useDiscountCode).not.toHaveBeenCalled();
    expect(deps.addNotification).toHaveBeenCalledWith('alert', 'Discount code usage limit reached for this customer');
  });

  it('uses the first allowed method and blocks stale tender selections', async () => {
    const deps = buildDeps({ settings: { payment_cash: false, payment_card: false } as SystemConfig });
    const { result } = renderHook(() => usePOSCheckoutActions(deps));
    act(() => result.current.handleInitiatePayment());
    expect(deps.setSelectedPaymentMethod).toHaveBeenCalledWith('Mobile Money');
    await act(async () => result.current.handleProcessPayment());
    expect(deps.processSale).not.toHaveBeenCalled();
  });

  it('blocks guest sales when customer selection is required', async () => {
    const deps = buildDeps({ settings: { posGuestCheckout: false } as SystemConfig, selectedCustomer: null });
    const { result } = renderHook(() => usePOSCheckoutActions(deps));
    act(() => result.current.handleInitiatePayment());
    expect(deps.setIsPaymentModalOpen).not.toHaveBeenCalledWith(true);
    await act(async () => result.current.handleProcessPayment());
    expect(deps.processSale).not.toHaveBeenCalled();
  });
});
