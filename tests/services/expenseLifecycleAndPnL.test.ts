import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '../../lib/supabase';
import { expensesService } from '../../services/expenses.service';
import { computeWeeklyCashflow, isRecognizedExpense } from '../../hooks/financialsHelpers';
import { calculateProfitAnalysis } from '../../utils/pricingAnalytics';
import type { ExpenseRecord, Product, SaleRecord } from '../../types';

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
}));

describe('Expenses lifecycle hardening & P&L approved-only filtering (Item 3)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('settles Approved expenses strictly through settle_expense RPC with >= 4 char payment ref', async () => {
    await expect(
      expensesService.recordPayment('exp-1', {
        paymentRef: '123',
        paidById: 'emp-fin-1',
        paidByName: 'Treasury Officer',
      })
    ).rejects.toThrow('at least 4 characters');
    expect(supabase.rpc).not.toHaveBeenCalled();

    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: { success: true, expense_id: 'exp-1', status: 'Paid', payment_ref: 'CBE-FT-8821' },
      error: null,
    } as never);
    vi.spyOn(expensesService, 'getById').mockResolvedValueOnce({
      id: 'exp-1',
      siteId: 'site-1',
      countryCode: 'ET',
      date: '2026-11-13',
      category: 'Utilities',
      description: 'Grid power invoice',
      amount: 12000,
      status: 'Paid',
      paymentRef: 'CBE-FT-8821',
    });

    const settled = await expensesService.recordPayment('exp-1', {
      paymentRef: ' CBE-FT-8821 ',
      paidById: 'emp-fin-1',
      paidByName: 'Treasury Officer',
    });

    expect(supabase.rpc).toHaveBeenCalledWith('settle_expense', {
      p_expense_id: 'exp-1',
      p_payment_ref: 'CBE-FT-8821',
    });
    expect(supabase.from).not.toHaveBeenCalled();
    expect(settled.status).toBe('Paid');
  });

  it('rejects unconfirmed settlement or status spoofing via expensesService.update', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: { success: false, status: 'Approved' },
      error: null,
    } as never);

    await expect(
      expensesService.recordPayment('exp-2', {
        paymentRef: 'MPESA-1122',
        paidById: 'emp-fin-1',
        paidByName: 'Treasury Officer',
      })
    ).rejects.toThrow('not confirmed');

    await expect(expensesService.update('exp-2', { status: 'Paid' })).rejects.toThrow(
      'must use approve(), reject(), recordPayment(), or voidExpense()'
    );
    await expect(expensesService.update('exp-2', { approvedBy: 'Spoofed' })).rejects.toThrow(
      'must use approve(), reject(), recordPayment(), or voidExpense()'
    );
  });

  it('requires non-empty rejection reason and invokes decide_expense RPC', async () => {
    await expect(
      expensesService.reject('exp-3', {
        id: 'emp-mgr-1',
        name: 'Finance Director',
        role: 'country_finance_director',
        reason: '   ',
      })
    ).rejects.toThrow('rejection reason is required');

    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: { success: true, expense_id: 'exp-3', status: 'Rejected' },
      error: null,
    } as never);
    vi.spyOn(expensesService, 'getById').mockResolvedValueOnce({
      id: 'exp-3',
      siteId: 'site-1',
      countryCode: 'ET',
      date: '2026-11-13',
      category: 'Marketing',
      description: 'Unapproved flyer print',
      amount: 5000,
      status: 'Rejected',
    });

    const rejected = await expensesService.reject('exp-3', {
      id: 'emp-mgr-1',
      name: 'Finance Director',
      role: 'country_finance_director',
      reason: 'Missing itemized vendor quote',
    });

    expect(supabase.rpc).toHaveBeenCalledWith('decide_expense', {
      p_expense_id: 'exp-3',
      p_decision: 'Rejected',
      p_reason: 'Missing itemized vendor quote',
    });
    expect(rejected.status).toBe('Rejected');
  });

  it('recognizes ONLY Approved and Paid expenses in P&L, cashflow, and profit analysis', () => {
    const sampleExpenses: ExpenseRecord[] = [
      { id: '1', siteId: 's1', date: '2026-11-10', category: 'Rent', description: 'Approved rent', amount: 1000, status: 'Approved' },
      { id: '2', siteId: 's1', date: '2026-11-10', category: 'Utilities', description: 'Paid power', amount: 500, status: 'Paid' },
      { id: '3', siteId: 's1', date: '2026-11-10', category: 'Other', description: 'Pending claim', amount: 9000, status: 'Pending' },
      { id: '4', siteId: 's1', date: '2026-11-10', category: 'Marketing', description: 'Rejected claim', amount: 4000, status: 'Rejected' },
      { id: '5', siteId: 's1', date: '2026-11-10', category: 'Maintenance', description: 'Voided claim', amount: 7000, status: 'Voided' },
      { id: '6', siteId: 's1', date: '2026-11-10', category: 'Software', description: 'Draft claim', amount: 2000, status: 'Draft' },
    ];

    expect(sampleExpenses.filter(isRecognizedExpense).map(e => e.id)).toEqual(['1', '2']);

    const sales: SaleRecord[] = [
      {
        id: 'sale-1',
        siteId: 's1',
        countryCode: 'ET',
        date: '2026-11-10',
        total: 5000,
        subtotal: 5000,
        tax: 0,
        paymentMethod: 'Cash',
        status: 'Completed',
        items: [{ id: 'p1', name: 'Coffee', price: 500, costPrice: 200, quantity: 10 }] as any,
      } as SaleRecord,
    ];
    const products: Product[] = [{ id: 'p1', name: 'Coffee', price: 500, costPrice: 200 } as Product];

    const profit = calculateProfitAnalysis(sales, sampleExpenses, products);
    // grossProfit = 5000 - (200 * 10) = 3000; recognized OpEx = 1000 + 500 = 1500; netProfit = 1500
    expect(profit.grossProfit).toBe(3000);
    expect(profit.netProfit).toBe(1500);

    const weekly = computeWeeklyCashflow(sales, sampleExpenses);
    expect(weekly).toHaveLength(1);
    expect(weekly[0].income).toBe(5000);
    expect(weekly[0].expense).toBe(1500);
  });
});
