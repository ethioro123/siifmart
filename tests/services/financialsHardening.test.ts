import { beforeEach, describe, expect, it, vi } from 'vitest';

const spy = vi.hoisted(() => ({
    selects: [] as Array<{ table: string; cols: string }>,
    limits: [] as Array<{ table: string; n: number }>,
    ranges: [] as Array<{ table: string; from: number; to: number }>,
    eqs: [] as Array<{ table: string; col: string; val: unknown }>,
    aoaSheets: [] as unknown[][][],
    pdfAutoTableBodies: [] as unknown[][][],
    pdfTexts: [] as string[],
    quarterlyArgs: [] as unknown[],
}));

vi.mock('../../lib/supabase', () => {
    const createBuilder = (table: string) => {
        const builder: Record<string, unknown> = {
            select: vi.fn((cols: string) => {
                spy.selects.push({ table, cols });
                return builder;
            }),
            eq: vi.fn((col: string, val: unknown) => {
                spy.eqs.push({ table, col, val });
                return builder;
            }),
            order: vi.fn(() => builder),
            limit: vi.fn((n: number) => {
                spy.limits.push({ table, n });
                return builder;
            }),
            range: vi.fn((from: number, to: number) => {
                spy.ranges.push({ table, from, to });
                return builder;
            }),
            single: vi.fn(async () => ({ data: null, error: null })),
            then: (resolve: (val: unknown) => void) =>
                Promise.resolve({ data: [], error: null }).then(resolve),
        };
        return builder;
    };
    return {
        supabase: {
            from: vi.fn((table: string) => createBuilder(table)),
        },
    };
});

vi.mock('xlsx', () => ({
    utils: {
        json_to_sheet: vi.fn(() => ({})),
        aoa_to_sheet: vi.fn((rows: unknown[][]) => {
            spy.aoaSheets.push(rows);
            return {};
        }),
        book_new: vi.fn(() => ({})),
        book_append_sheet: vi.fn(),
    },
    writeFile: vi.fn(),
}));

vi.mock('jspdf', () => ({
    default: vi.fn(() => ({
        lastAutoTable: { finalY: 100 },
        setFontSize: vi.fn(),
        setFont: vi.fn(),
        setFillColor: vi.fn(),
        rect: vi.fn(),
        setTextColor: vi.fn(),
        text: vi.fn((msg: string) => {
            spy.pdfTexts.push(String(msg));
        }),
        save: vi.fn(),
    })),
}));

vi.mock('jspdf-autotable', () => ({
    default: vi.fn((_doc: unknown, opts: { body: unknown[][] }) => {
        spy.pdfAutoTableBodies.push(opts.body);
    }),
}));

vi.mock('../../utils/reportGenerator', () => ({
    generateQuarterlyReport: vi.fn((...args: unknown[]) => {
        spy.quarterlyArgs = args;
    }),
}));

import { accountsReceivableService } from '../../services/accounts-receivable.service';
import { budgetReconciliationService } from '../../services/budget-reconciliation.service';
import { generalLedgerService } from '../../services/general-ledger.service';
import { marginApprovalService } from '../../services/margin-approval.service';
import { pettyCashService } from '../../services/petty-cash.service';
import { exportExpensesToExcel, exportPnLToPDF } from '../../utils/financeExports';
import { generateQuarterlyPdf } from '../../hooks/financialsExportHelpers';
import type { SaleRecord } from '../../types';

describe('Financials hardening', () => {
    beforeEach(() => {
        spy.selects = [];
        spy.limits = [];
        spy.ranges = [];
        spy.eqs = [];
        spy.aoaSheets = [];
        spy.pdfAutoTableBodies = [];
        spy.pdfTexts = [];
        spy.quarterlyArgs = [];
    });

    it('uses explicit projections, normalized country codes, and bounded limits across all 5 finance services', async () => {
        await accountsReceivableService.getInvoices('ke');
        await budgetReconciliationService.getBudgets('ke');
        await budgetReconciliationService.getTenderReconciliations('ke');
        await generalLedgerService.getChartOfAccounts('ke');
        await generalLedgerService.getPeriodStatus('2026-12', 'ke');
        await marginApprovalService.getRequests('ke');
        await pettyCashService.getAccount('site-ke-1', 'ke');
        await pettyCashService.getVouchers('site-ke-1', 'ke');

        expect(spy.selects.length).toBe(8);
        for (const call of spy.selects) {
            expect(call.cols).not.toContain('*');
            expect(call.cols.trim().length).toBeGreaterThan(5);
        }

        expect(spy.eqs.filter((e) => e.col === 'country_code').every((e) => e.val === 'KE')).toBe(true);
        expect(spy.ranges).toContainEqual({ table: 'ar_invoices', from: 0, to: 24 });
        expect(spy.limits).toContainEqual({ table: 'department_budgets', n: 100 });
        expect(spy.limits).toContainEqual({ table: 'tender_reconciliations', n: 50 });
        expect(spy.limits).toContainEqual({ table: 'chart_of_accounts', n: 200 });
        expect(spy.limits).toContainEqual({ table: 'margin_approval_requests', n: 50 });
        expect(spy.limits).toContainEqual({ table: 'petty_cash_vouchers', n: 50 });
    });

    it('avoids NaN average expense when exporting an empty expenses list to Excel', () => {
        exportExpensesToExcel([]);
        expect(spy.aoaSheets).toHaveLength(1);
        const avgRow = spy.aoaSheets[0].find((row) => row[0] === 'Average Expense');
        expect(avgRow).toEqual(['Average Expense', 0]);
        expect(Number.isNaN(avgRow?.[1])).toBe(false);
    });

    it('uses explicit currencySymbol and excludes Cancelled/Void sales in exportPnLToPDF', () => {
        const sales: SaleRecord[] = [
            { id: '1', siteId: 's1', date: '2026-12-01', subtotal: 1000, tax: 0, total: 1000, method: 'Cash', status: 'Completed', items: [] },
            { id: '2', siteId: 's1', date: '2026-12-02', subtotal: 500, tax: 0, total: 500, method: 'Cash', status: 'Cancelled', items: [] },
            { id: '3', siteId: 's1', date: '2026-12-03', subtotal: 300, tax: 0, total: 300, method: 'Cash', status: 'Void', items: [] },
        ];

        exportPnLToPDF(
            sales,
            [],
            [],
            { region: 'KE', rate: 16, estimatedLiability: 0, inputTaxCredit: 0, netTaxPayable: 0, currencySymbol: 'KSh' },
            'test_ke_pnl.pdf'
        );

        const revenueBody = spy.pdfAutoTableBodies[0];
        expect(revenueBody[0]).toEqual(['Gross Sales', 'KSh 1,000']);
        expect(revenueBody[2]).toEqual(['Net Revenue', 'KSh 1,000']);
        expect(spy.pdfTexts.some((t) => t.includes('ETB'))).toBe(false);
        expect(spy.pdfTexts.some((t) => t.includes('KSh 1,000'))).toBe(true);
    });

    it('forwards currencySymbol as the 4th argument in generateQuarterlyPdf', () => {
        generateQuarterlyPdf({
            totalRevenue: 5000,
            totalExpenses: 1000,
            totalRefunds: 0,
            netProfit: 4000,
            profitMargin: 80,
            totalSalaries: 500,
            totalOpEx: 500,
            dateRangeLabel: 'Q4 2026',
            currencySymbol: 'KSh',
        });

        expect(spy.quarterlyArgs[2]).toBe('Financials');
        expect(spy.quarterlyArgs[3]).toBe('KSh');
    });
});
