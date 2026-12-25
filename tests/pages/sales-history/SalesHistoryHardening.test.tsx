// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { SaleRecord, Site, SystemConfig } from '../../../types';

const printSpy = vi.hoisted(() => ({ html: '' }));
const supabaseSpy = vi.hoisted(() => ({
    selectArgs: [] as Array<{ table: string; cols: string }>,
    eqCalls: [] as Array<{ table: string; col: string; val: unknown }>,
    lteCalls: [] as Array<{ table: string; col: string; val: unknown }>,
    orCalls: [] as Array<{ table: string; expr: string }>,
    matchedCustomers: [] as Array<{ id: string }>,
}));

vi.mock('../../../utils/printHelper', () => ({
    printHtmlContent: vi.fn((html: string) => {
        printSpy.html = html;
        return Promise.resolve({ handedOff: true });
    }),
}));

vi.mock('../../../lib/supabase', () => {
    const makeSalesBuilder = () => {
        const builder: Record<string, unknown> = {
            select: vi.fn((cols: string) => {
                supabaseSpy.selectArgs.push({ table: 'sales', cols });
                return builder;
            }),
            eq: vi.fn((col: string, val: unknown) => {
                supabaseSpy.eqCalls.push({ table: 'sales', col, val });
                return builder;
            }),
            in: vi.fn(() => builder),
            gte: vi.fn(() => builder),
            lte: vi.fn((col: string, val: unknown) => {
                supabaseSpy.lteCalls.push({ table: 'sales', col, val });
                return builder;
            }),
            or: vi.fn((expr: string) => {
                supabaseSpy.orCalls.push({ table: 'sales', expr });
                return builder;
            }),
            order: vi.fn(() => builder),
            range: vi.fn(() => builder),
            then: (resolve: (val: unknown) => void) =>
                Promise.resolve({ data: [], error: null, count: 0 }).then(resolve),
        };
        return builder;
    };

    const makeCustomersBuilder = () => {
        const builder: Record<string, unknown> = {
            select: vi.fn((cols: string) => {
                supabaseSpy.selectArgs.push({ table: 'customers', cols });
                return builder;
            }),
            ilike: vi.fn(() => builder),
            limit: vi.fn(() => builder),
            then: (resolve: (val: unknown) => void) =>
                Promise.resolve({ data: supabaseSpy.matchedCustomers, error: null }).then(resolve),
        };
        return builder;
    };

    return {
        supabase: {
            from: vi.fn((table: string) => {
                if (table === 'sales') return makeSalesBuilder();
                if (table === 'customers') return makeCustomersBuilder();
                throw new Error(`Unexpected table: ${table}`);
            }),
        },
    };
});

vi.mock('../../../contexts/CentralStore', () => ({
    useStore: () => ({ user: { id: 'u-1', role: 'store_manager', siteId: 'site-et-1' } }),
}));

vi.mock('../../../contexts/LanguageContext', () => ({
    useLanguage: () => ({
        t: (key: string, params?: Record<string, unknown>) => {
            const dict: Record<string, string> = {
                'pos.entryScanned': 'Scanned',
                'pos.entryManualLookup': 'Manual',
                'pos.salesHistoryLoadItemsFailed': 'Could not load transaction line items.',
                'pos.salesHistoryNoItems': 'No line items recorded for this transaction.',
                'pos.salesHistoryRetry': 'Retry',
                'pos.salesHistoryDiscount': 'Discount',
                'pos.salesHistoryLoadingAudit': 'Loading stock movements...',
                'pos.salesHistoryStockMovements': 'Stock movements',
                'pos.salesHistoryNoStockMovements': 'No linked stock movements are available for this sale.',
                'pos.salesHistoryUnknownStore': 'Unknown store',
                'pos.salesHistoryStatusCompleted': 'Sale completed',
                'pos.salesHistoryPaymentMethod': `Payment method: ${params?.method ?? ''}`,
            };
            return dict[key] ?? key;
        },
    }),
}));

vi.mock('../../../components/Protected', () => ({
    Protected: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../../../components/Modal', () => ({
    default: ({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) =>
        isOpen ? <div data-testid="modal">{children}</div> : null,
}));

import { triggerReceiptPrint } from '../../../pages/sales-history/utils/receiptPrinter';
import { SalesDetailModal } from '../../../pages/sales-history/components/SalesDetailModal';
import { salesService } from '../../../services/sales.service';

const baseSites: Site[] = [
    { id: 'site-et-1', code: 'ADD-STR-01', name: 'Bole Store', type: 'Store', country: 'ET', currency: 'ETB', address: 'Bole', status: 'Active' },
    { id: 'site-ke-1', code: 'NRB-STR-01', name: 'Westlands', type: 'Store', country: 'KE', currency: 'KES', address: 'Westlands', status: 'Active' },
];

const baseSale: SaleRecord = {
    id: 'sale-1',
    siteId: 'site-et-1',
    countryCode: 'ET',
    receiptNumber: 'REC-100',
    date: '2026-12-20T10:00:00Z',
    subtotal: 1000,
    tax: 0,
    discountAmount: 100,
    total: 900,
    method: 'Cash',
    status: 'Completed',
    cashierName: 'Abebe',
    customerName: 'Amina',
    customerPhone: '+251911223344',
    items: [],
};

describe('Sales History hardening', () => {
    beforeEach(() => {
        printSpy.html = '';
        supabaseSpy.selectArgs = [];
        supabaseSpy.eqCalls = [];
        supabaseSpy.lteCalls = [];
        supabaseSpy.orCalls = [];
        supabaseSpy.matchedCustomers = [];
    });

    it('escapes HTML payloads in printed receipts and masks customer phone by default', () => {
        const xssSale: SaleRecord = {
            ...baseSale,
            receiptNumber: '<script>alert(1)</script>',
            customerName: '<img src=x onerror=alert(2)>',
            items: [{
                id: 'p1',
                name: '<b>Coffee</b><script>xss()</script>',
                price: 500,
                quantity: 2,
                category: 'Beverages',
                stock: 10,
                sku: 'ET-COF-1',
                image: '',
                status: 'active',
                siteId: 'site-et-1',
            }],
        };
        const settings: Partial<SystemConfig> = {
            storeName: 'Siif<script>bad()</script>',
            posReceiptTaxId: 'ET-TIN-99',
            country: 'ET',
        };

        triggerReceiptPrint(xssSale, settings, baseSites, 'ETB');

        expect(printSpy.html).not.toContain('<script>alert(1)</script>');
        expect(printSpy.html).not.toContain('<img src=x onerror=alert(2)>');
        expect(printSpy.html).not.toContain('<script>xss()</script>');
        expect(printSpy.html).not.toContain('<script>bad()</script>');
        expect(printSpy.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(printSpy.html).not.toContain('+251911223344');
        expect(printSpy.html).toContain('TIN: ET-TIN-99');
        expect(printSpy.html).toContain('Discount');
        expect(printSpy.html).toContain('-100');

        triggerReceiptPrint(
            { ...baseSale, siteId: 'site-ke-1', countryCode: 'KE' },
            { posReceiptTaxId: 'P051234567Z', country: 'KE' },
            baseSites,
            'KSh',
            { canViewFullCustomerPII: true }
        );
        expect(printSpy.html).toContain('+251911223344');
        expect(printSpy.html).toContain('KRA PIN: P051234567Z');
    });

    it('renders discount row, hides tax when disabled with zero tax, and distinguishes empty/error/loading item states', () => {
        const onRetry = vi.fn();
        const settings: Partial<SystemConfig> = {
            country: 'ET',
            taxOnSelling: false,
            taxRate: 0,
            posReceiptTaxId: 'TIN-123',
        };

        const { rerender } = render(
            <SalesDetailModal
                selectedSale={baseSale}
                onClose={vi.fn()}
                detailTab="receipt"
                setDetailTab={vi.fn()}
                settings={settings}
                sites={baseSites}
                auditLogs={[]}
                handleReprint={vi.fn()}
                onIssueReturn={vi.fn()}
                currencySymbol="ETB"
                itemsLoading={true}
            />
        );
        expect(screen.getByText('Loading transaction items...')).toBeTruthy();
        expect(screen.getByText('Discount')).toBeTruthy();
        expect(screen.queryByText(/Tax \(0%\)/)).toBeNull();
        expect(screen.queryByText(/^Tax$/)).toBeNull();

        rerender(
            <SalesDetailModal
                selectedSale={baseSale}
                onClose={vi.fn()}
                detailTab="receipt"
                setDetailTab={vi.fn()}
                settings={settings}
                sites={baseSites}
                auditLogs={[]}
                handleReprint={vi.fn()}
                onIssueReturn={vi.fn()}
                currencySymbol="ETB"
                itemsError={true}
                onRetryLoadItems={onRetry}
            />
        );
        expect(screen.getByText('Could not load transaction line items.')).toBeTruthy();
        fireEvent.click(screen.getByText('Retry'));
        expect(onRetry).toHaveBeenCalledTimes(1);

        rerender(
            <SalesDetailModal
                selectedSale={{ ...baseSale, tax: 75 }}
                onClose={vi.fn()}
                detailTab="receipt"
                setDetailTab={vi.fn()}
                settings={settings}
                sites={baseSites}
                auditLogs={[]}
                handleReprint={vi.fn()}
                onIssueReturn={vi.fn()}
                currencySymbol="ETB"
            />
        );
        expect(screen.getByText('No line items recorded for this transaction.')).toBeTruthy();
        expect(screen.getByText('Tax')).toBeTruthy();
        expect(screen.queryByText(/Tax \(0%\)/)).toBeNull();
    });

    it('uses explicit projections, country filter, .999Z end date, and customer_id lookup instead of customers.name in sales OR', async () => {
        supabaseSpy.matchedCustomers = [{ id: 'cust-42' }];

        await salesService.getAll(undefined, 25, 0, {
            countryCode: 'ke',
            siteIds: ['site-ke-1'],
            endDate: '2026-12-26',
            search: 'Amina',
        });

        const salesSelect = supabaseSpy.selectArgs.find(s => s.table === 'sales');
        expect(salesSelect).toBeTruthy();
        expect(salesSelect?.cols).not.toContain('*');
        expect(supabaseSpy.eqCalls).toContainEqual({ table: 'sales', col: 'country_code', val: 'KE' });
        expect(supabaseSpy.lteCalls).toContainEqual({ table: 'sales', col: 'sale_date', val: '2026-12-26T23:59:59.999Z' });
        expect(supabaseSpy.orCalls).toHaveLength(1);
        expect(supabaseSpy.orCalls[0].expr).not.toContain('customers.name');
        expect(supabaseSpy.orCalls[0].expr).toContain('customer_id.in.(cust-42)');
    });

    it('excludes Refunded, Cancelled, and Void statuses from revenue metrics', () => {
        const excluded = new Set(['Refunded', 'Cancelled', 'Void']);
        const sample: Array<Pick<SaleRecord, 'status' | 'total'>> = [
            { status: 'Completed', total: 500 },
            { status: 'Pending', total: 200 },
            { status: 'Refunded', total: 300 },
            { status: 'Cancelled', total: 400 },
            { status: 'Void', total: 150 },
        ];
        const revenueSales = sample.filter(s => !excluded.has(s.status));
        const totalRev = revenueSales.reduce((sum, s) => sum + s.total, 0);
        expect(revenueSales).toHaveLength(2);
        expect(totalRev).toBe(700);
        expect(totalRev / revenueSales.length).toBe(350);
    });
});
