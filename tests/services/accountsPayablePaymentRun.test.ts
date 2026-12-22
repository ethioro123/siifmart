import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VendorInvoice } from '../../types';
import {
    calculateApSummaryStats,
    getInvoiceRemainingBalance,
    isInvoiceEligibleForPaymentRun
} from '../../utils/accountsPayable';

const { mockRpc, mockFrom, mockLogCreate } = vi.hoisted(() => ({
    mockRpc: vi.fn(),
    mockFrom: vi.fn(),
    mockLogCreate: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../../lib/supabase', () => ({
    supabase: {
        rpc: mockRpc,
        from: mockFrom
    }
}));

vi.mock('../../services/system-logs.service', () => ({
    systemLogsService: {
        create: mockLogCreate
    }
}));

import {
    accountsPayableService,
    defaultCurrencyForCountry,
    normalizeCurrencyForCountry,
    isPaymentChannelAllowed
} from '../../services/accounts-payable.service';

describe('Accounts Payable Currency & Balance Helpers', () => {
    it('resolves country-aware default ISO currencies without masking mismatches', () => {
        expect(defaultCurrencyForCountry('KE')).toBe('KES');
        expect(defaultCurrencyForCountry('ET')).toBe('ETB');
        expect(normalizeCurrencyForCountry('KE')).toBe('KES');
        expect(normalizeCurrencyForCountry('KE', 'KSh')).toBe('KES');
        expect(normalizeCurrencyForCountry('ET')).toBe('ETB');
        expect(normalizeCurrencyForCountry('ET', 'Br')).toBe('ETB');
        expect(normalizeCurrencyForCountry('ET', 'KES')).toBe('KES');
        expect(isPaymentChannelAllowed('ET', 'Telebirr')).toBe(true);
        expect(isPaymentChannelAllowed('ET', 'M_Pesa')).toBe(false);
        expect(isPaymentChannelAllowed('KE', 'M_Pesa')).toBe(true);
        expect(isPaymentChannelAllowed('KE', 'Telebirr')).toBe(false);
    });

    it('computes AP metrics using unpaid remaining balances and filters selectable invoices', () => {
        const invoices: VendorInvoice[] = [
            {
                id: 'inv-1',
                invoiceNumber: 'INV-KE-1',
                vendorId: 'v1',
                vendorName: 'Nairobi Millers',
                siteId: 'site-ke-1',
                countryCode: 'KE',
                invoiceDate: '2026-11-10',
                dueDate: '2026-12-10',
                subtotal: 10000,
                taxAmount: 0,
                totalAmount: 10000,
                amountPaid: 4000,
                currency: 'KES',
                matchStatus: 'Matched',
                status: 'Partially_Paid'
            },
            {
                id: 'inv-2',
                invoiceNumber: 'INV-KE-2',
                vendorId: 'v1',
                vendorName: 'Nairobi Millers',
                siteId: 'site-ke-1',
                countryCode: 'KE',
                invoiceDate: '2026-11-11',
                dueDate: '2026-12-11',
                subtotal: 5000,
                taxAmount: 0,
                totalAmount: 5000,
                amountPaid: 0,
                currency: 'KES',
                matchStatus: 'Manual_Override',
                status: 'Approved',
                paymentRunId: 'run-existing'
            },
            {
                id: 'inv-3',
                invoiceNumber: 'INV-KE-3',
                vendorId: 'v2',
                vendorName: 'Rift Valley Dairy',
                siteId: 'site-ke-1',
                countryCode: 'KE',
                invoiceDate: '2026-11-01',
                dueDate: '2026-11-30',
                subtotal: 8000,
                taxAmount: 0,
                totalAmount: 8000,
                amountPaid: 8000,
                currency: 'KES',
                matchStatus: 'Matched',
                status: 'Paid'
            }
        ];

        expect(getInvoiceRemainingBalance(invoices[0])).toBe(6000);
        expect(getInvoiceRemainingBalance(invoices[2])).toBe(0);
        expect(isInvoiceEligibleForPaymentRun(invoices[0])).toBe(true);
        expect(isInvoiceEligibleForPaymentRun(invoices[1])).toBe(false);
        expect(isInvoiceEligibleForPaymentRun(invoices[2])).toBe(false);

        const stats = calculateApSummaryStats(invoices, ['inv-1']);
        expect(stats.totalOutstanding).toBe(11000);
        expect(stats.matchedCount).toBe(3);
        expect(stats.matchedAmount).toBe(11000);
        expect(stats.selectedAmount).toBe(6000);
    });
});

describe('Accounts Payable Payment Run Lifecycle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('normalizes KSh symbol to KES ISO code when creating Kenya payment runs', async () => {
        mockRpc.mockResolvedValueOnce({
            data: {
                id: 'run-ke-1',
                run_number: 'PR-KE-001',
                country_code: 'KE',
                currency: 'KES',
                total_invoices: 1,
                total_amount: 6000,
                status: 'Pending_Approval',
                created_by_id: 'emp-maker',
                created_by_name: 'Maker User',
                payment_channel: 'M_Pesa',
                created_at: '2026-11-13T08:00:00Z'
            },
            error: null
        });

        const run = await accountsPayableService.createPaymentRun(
            ['inv-1'],
            'M_Pesa',
            { id: 'emp-maker', name: 'Maker User' },
            'KE',
            'KSh'
        );

        expect(mockRpc).toHaveBeenCalledWith('create_payment_run_atomic', {
            p_ids: ['inv-1'],
            p_country: 'KE',
            p_currency: 'KES',
            p_channel: 'M_Pesa'
        });
        expect(run.currency).toBe('KES');
        expect(run.totalAmount).toBe(6000);
    });

    it('rejects a payment channel from the wrong country before calling Supabase', async () => {
        await expect(accountsPayableService.createPaymentRun(
            ['inv-1'],
            'M_Pesa',
            { id: 'emp-maker', name: 'Maker User' },
            'ET',
            'ETB'
        )).rejects.toThrow(/not available for the selected country/i);
        expect(mockRpc).not.toHaveBeenCalled();
    });

    it('validates manual settlement reference and invokes settle_payment_run_atomic', async () => {
        await expect(
            accountsPayableService.settlePaymentRun(
                'run-ke-1',
                '12',
                { id: 'emp-approver', name: 'CFO User' }
            )
        ).rejects.toThrow(/min 4 characters/i);
        expect(mockRpc).not.toHaveBeenCalled();

        mockRpc.mockResolvedValueOnce({
            data: {
                id: 'run-ke-1',
                run_number: 'PR-KE-001',
                country_code: 'KE',
                currency: 'KES',
                total_invoices: 1,
                total_amount: 6000,
                status: 'Completed',
                created_by_id: 'emp-maker',
                created_by_name: 'Maker User',
                approved_by_id: 'emp-approver',
                approved_by_name: 'CFO User',
                approved_at: '2026-11-13T08:30:00Z',
                bank_reference: 'MPESA-QWE1234',
                payment_channel: 'M_Pesa',
                notes: 'Settled via Safaricom business till',
                created_at: '2026-11-13T08:00:00Z'
            },
            error: null
        });

        const settled = await accountsPayableService.settlePaymentRun(
            'run-ke-1',
            '  MPESA-QWE1234  ',
            { id: 'emp-approver', name: 'CFO User' },
            'Settled via Safaricom business till'
        );

        expect(mockRpc).toHaveBeenCalledWith('settle_payment_run_atomic', {
            p_run_id: 'run-ke-1',
            p_reference: 'MPESA-QWE1234',
            p_notes: 'Settled via Safaricom business till'
        });
        expect(settled.status).toBe('Completed');
        expect(settled.bankReference).toBe('MPESA-QWE1234');
        expect(settled.approvedByName).toBe('CFO User');
    });

    it('validates cancellation reason and calls cancel_payment_run_atomic', async () => {
        await expect(
            accountsPayableService.cancelPaymentRun('run-ke-1', 'no', {
                id: 'emp-approver',
                name: 'CFO User'
            })
        ).rejects.toThrow(/min 4 characters/i);

        mockRpc.mockResolvedValueOnce({
            data: {
                id: 'run-ke-1',
                run_number: 'PR-KE-001',
                country_code: 'KE',
                currency: 'KES',
                total_invoices: 1,
                total_amount: 6000,
                status: 'Cancelled',
                payment_channel: 'M_Pesa',
                notes: 'Cancelled by CFO User: Incorrect supplier account'
            },
            error: null
        });

        const cancelled = await accountsPayableService.cancelPaymentRun(
            'run-ke-1',
            'Incorrect supplier account',
            { id: 'emp-approver', name: 'CFO User' }
        );

        expect(mockRpc).toHaveBeenCalledWith('cancel_payment_run_atomic', {
            p_run_id: 'run-ke-1',
            p_reason: 'Incorrect supplier account'
        });
        expect(cancelled.status).toBe('Cancelled');
    });

    it('queries bounded country-scoped payment runs with explicit projection', async () => {
        const rangeMock = vi.fn().mockResolvedValue({ data: [], error: null });
        const orderMock = vi.fn(() => ({ range: rangeMock }));
        const eqMock = vi.fn(() => ({ order: orderMock }));
        const selectMock = vi.fn((_cols: string) => ({ eq: eqMock }));
        mockFrom.mockReturnValueOnce({ select: selectMock });

        await accountsPayableService.getPaymentRuns('KE');

        expect(mockFrom).toHaveBeenCalledWith('payment_runs');
        expect(selectMock.mock.calls[0]?.[0]).not.toContain('*');
        expect(eqMock).toHaveBeenCalledWith('country_code', 'KE');
        expect(rangeMock).toHaveBeenCalledWith(0, 24);
    });
});
