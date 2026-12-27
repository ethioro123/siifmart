import { describe, it, expect, vi, beforeEach } from 'vitest';
import { submitStoreExpenseRequest } from '../../services/store-expenses.service';
import { budgetReconciliationService } from '../../services/budget-reconciliation.service';
import { marginApprovalService } from '../../services/margin-approval.service';
import { expensesService } from '../../services/expenses.service';
import { supabase } from '../../lib/supabase';
import { systemLogsService } from '../../services/system-logs.service';

vi.mock('../../lib/supabase', () => ({
    supabase: {
        from: vi.fn(),
        rpc: vi.fn()
    }
}));

vi.mock('../../services/system-logs.service', () => ({
    systemLogsService: {
        create: vi.fn().mockResolvedValue({ id: 'LOG-TEST-02' })
    }
}));

describe('SIIFMART Finance - Operations, Float, Margins & Zero-Trust Governance', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('1. Petty Cash Float & Replenishment Lifecycle', () => {
        it('submits petty cash for approval without deducting the balance', async () => {
            const requestId = '080b9630-d96e-4366-a24d-8f284c4f9a66';
            vi.mocked(supabase.rpc).mockResolvedValueOnce({ data: requestId, error: null } as Awaited<ReturnType<typeof supabase.rpc>>);

            await submitStoreExpenseRequest({
                requestId, siteId: 'ST-001', country: 'ET', category: 'Other', amount: 1500,
                pettyCategory: 'Other', payee: 'Bole Stationery', description: 'Printer ink and reams',
            });

            expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('submit_store_expense', {
                p_request: requestId, p_site: 'ST-001', p_country: 'ET', p_category: 'Other', p_amount: 1500,
                p_description: 'Printer ink and reams', p_payee: 'Bole Stationery', p_petty_category: 'Other',
            });
            expect(supabase.from).not.toHaveBeenCalled();
        });
    });

    describe('2. Payment Gateway & Tender Reconciliation', () => {
        it('computes tender variances and flags discrepancies exceeding threshold', async () => {
            const insertFlagged = vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                        data: {
                            id: 'TR-01',
                            tender_type: 'Telebirr',
                            pos_reported_amount: 50000,
                            statement_amount: 48000,
                            fee_deductions: 500,
                            variance: -2500,
                            status: 'Variance_Flagged'
                        },
                        error: null
                    })
                })
            });
            (supabase.from as any).mockReturnValue({ insert: insertFlagged });

            const rec = await budgetReconciliationService.submitTenderReconciliation(
                {
                    countryCode: 'ET',
                    siteId: 'ST-001',
                    reconciliationDate: '2026-10-12',
                    tenderType: 'Telebirr',
                    posReportedAmount: 50000,
                    statementAmount: 48000,
                    feeDeductions: 500,
                    statementReference: 'TLB-OCT12-STMT'
                },
                { id: 'EMP-TR-01', name: 'Treasury Officer' }
            );

            expect(rec.status).toBe('Variance_Flagged');
            expect(systemLogsService.create).toHaveBeenCalledWith(
                expect.objectContaining({ action: 'TENDER_VARIANCE_FLAGGED' })
            );
        });
    });

    describe('3. Margin Protection & Exception Approval', () => {
        it('submits low-margin approval request and processes managerial sign-off', async () => {
            const insertMock = vi.fn().mockReturnValue({
                select: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                        data: {
                            id: 'MAR-001',
                            request_number: 'MAR-998877',
                            product_id: 'PROD-OIL-5L',
                            product_name: 'Sunflower Cooking Oil 5L',
                            sku: 'ET-OIL-01',
                            cost_price: 450,
                            proposed_retail_price: 470,
                            proposed_margin_pct: 4.25,
                            target_margin_pct: 12.0,
                            margin_variance_pct: -7.75,
                            status: 'Pending',
                            reason: 'Match competitor weekend promotion'
                        },
                        error: null
                    })
                })
            });
            const updateMock = vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null })
            });

            (supabase.from as any).mockImplementation((table: string) => {
                if (table === 'margin_approval_requests') {
                    return { insert: insertMock, update: updateMock };
                }
                return {};
            });

            const req = await marginApprovalService.createRequest(
                {
                    productId: 'PROD-OIL-5L',
                    productName: 'Sunflower Cooking Oil 5L',
                    sku: 'ET-OIL-01',
                    countryCode: 'ET',
                    costPrice: 450,
                    proposedRetailPrice: 470,
                    proposedMarginPct: 4.25,
                    targetMarginPct: 12.0,
                    marginVariancePct: -7.75,
                    reason: 'Match competitor weekend promotion'
                },
                { id: 'EMP-BUY-01', name: 'Pricing Specialist' }
            );

            expect(req.status).toBe('Pending');
            expect(req.proposedMarginPct).toBe(4.25);

            await marginApprovalService.signOff(
                'MAR-001',
                'Approved',
                { id: 'EMP-FIN-01', name: 'Fatuma Head of Finance' }
            );

            expect(systemLogsService.create).toHaveBeenCalledWith(
                expect.objectContaining({ action: 'MARGIN_CHANGE_APPROVED' })
            );
        });
    });

    describe('4. Expenses Governance & Zero-Trust Audit Invariants', () => {
        it('strictly prohibits hard deletion of expenses', async () => {
            await expect(expensesService.delete('EXP-001')).rejects.toThrow(
                'Zero-Trust Policy Violation: Hard deletion of financial records is prohibited'
            );
        });

        it('enforces 4-Eyes Maker-Checker: creators cannot approve their own expenses', async () => {
            const selectMock = vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                        data: {
                            id: 'EXP-101',
                            created_by_id: 'EMP-SAM-01',
                            amount: 5000,
                            category: 'Office Supplies'
                        },
                        error: null
                    })
                })
            });
            (supabase.from as any).mockReturnValue({ select: selectMock });

            await expect(
                expensesService.approve('EXP-101', {
                    id: 'EMP-SAM-01',
                    name: 'Sam Creator',
                    role: 'country_finance_director'
                })
            ).rejects.toThrow('Maker-Checker violation: Expense creator cannot approve their own expense');
        });

        it('enforces Executive Authorization: amounts > 50,000 require CEO role', async () => {
            const selectMock = vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                    single: vi.fn().mockResolvedValue({
                        data: {
                            id: 'EXP-102',
                            created_by_id: 'EMP-STAFF-01',
                            amount: 75000,
                            escalated_to_ceo: true
                        },
                        error: null
                    })
                })
            });
            (supabase.from as any).mockReturnValue({ select: selectMock });

            await expect(
                expensesService.approve('EXP-102', {
                    id: 'EMP-FIN-01',
                    name: 'Fatuma Head of Finance',
                    role: 'country_finance_director'
                })
            ).rejects.toThrow('Executive Authorization required');
        });
    });
});
