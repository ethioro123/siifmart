// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingInventoryChange, Product } from '../../types';
import { POSStationTab } from '../../components/settings/POSStationTab';
import { POSWorkflowSchema } from '../../schemas/pos-settings.schema';
import { DetailedComparison, renderChangeDiff } from '../../components/inventory/components/InventoryChangeDiff';
import { ProposalDiffView } from '../../components/merchandising/components/ProposalDiffView';
import { useFinancialsState } from '../../hooks/useFinancialsState';

const authState = vi.hoisted(() => ({
    role: 'store_manager',
    country: 'ET',
}));

const dataState = vi.hoisted(() => ({
    settings: {
        country: 'ET',
        taxRate: 15,
        taxOnSelling: false,
        taxOnPurchasing: false,
        countryConfigs: {
            ET: { taxRate: 15, taxOnSelling: false, taxOnPurchasing: false },
            KE: { taxRate: 16, taxOnSelling: false, taxOnPurchasing: false },
        },
    } as Record<string, any>,
}));

vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({
        user: { id: 'u1', name: 'Tester', role: authState.role, country: authState.country },
        theme: 'light',
    }),
}));

vi.mock('../../contexts/LanguageContext', () => ({
    useLanguage: () => ({ t: (key: string) => key }),
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        employees: [],
        sales: [
            {
                id: 'sale-1',
                siteId: 'site-1',
                countryCode: authState.country,
                date: new Date().toISOString().split('T')[0],
                total: 1000,
                subtotal: 1000,
                tax: 0,
                method: 'Cash',
                status: 'Completed',
                items: [],
            },
        ],
        allSales: [],
        expenses: [
            {
                id: 'exp-1',
                siteId: 'site-1',
                countryCode: authState.country,
                date: new Date().toISOString().split('T')[0],
                category: 'Utilities',
                description: 'Power',
                amount: 230,
                status: 'Approved',
            },
        ],
        allProducts: [],
        allOrders: [],
        addExpense: vi.fn(),
        processPayroll: vi.fn(),
        activeSite: { id: 'site-1', name: 'Addis Branch', type: 'Retail' },
        effectiveCountry: authState.country,
        addNotification: vi.fn(),
        settings: dataState.settings,
        sites: [],
        getStorePoints: vi.fn(() => 0),
    }),
}));

vi.mock('../../hooks/useFinancialPayrollState', () => ({
    useFinancialPayrollState: () => ({
        bonusRules: {},
        totalSalaries: 0,
        staffPayrollDetails: [],
    }),
}));

vi.mock('../../hooks/useFinancialsDataFetch', () => ({
    useFinancialsDataFetch: () => undefined,
}));

vi.mock('../../hooks/useExpenseActions', () => ({
    useExpenseActions: () => ({
        handleAddExpense: vi.fn(),
        handleTriggerVoidExpense: vi.fn(),
        handleConfirmVoidExpense: vi.fn(),
    }),
}));

afterEach(() => {
    cleanup();
});

beforeEach(() => {
    authState.role = 'store_manager';
    authState.country = 'ET';
    dataState.settings = {
        country: 'ET',
        taxRate: 15,
        taxOnSelling: false,
        taxOnPurchasing: false,
        countryConfigs: {
            ET: { taxRate: 15, taxOnSelling: false, taxOnPurchasing: false },
            KE: { taxRate: 16, taxOnSelling: false, taxOnPurchasing: false },
        },
    };
});

describe('POS Tax Settings Lock & Finance Tax Precision (Item 7)', () => {
    it('hides tax controls in POSStationTab when disabled and never exposes an editable tax toggle', () => {
        const workflow = {
            posTerminalId: 'TERM-01',
            posRegisterMode: 'cashier' as const,
            posGuestCheckout: false,
            posBlockNegativeStock: true,
            requireShiftClosure: true,
            posDailyRevenueTarget: 50000,
            posDailyTxTarget: 50,
        };

        const { rerender } = render(
            <POSStationTab
                workflow={workflow}
                setWorkflow={vi.fn()}
                isSavingWorkflow={false}
                handleSaveSection={vi.fn()}
                taxOnSellingEnabled={false}
            />
        );
        expect(screen.queryByText(/Sales Tax \/ VAT/i)).toBeNull();

        rerender(
            <POSStationTab
                workflow={workflow}
                setWorkflow={vi.fn()}
                isSavingWorkflow={false}
                handleSaveSection={vi.fn()}
                taxOnSellingEnabled={true}
            />
        );
        expect(
            screen.getByText(/managed exclusively in Finance Settings/i)
        ).toBeTruthy();

        const parsed = POSWorkflowSchema.parse({ ...workflow, taxOnSelling: true });
        expect('taxOnSelling' in parsed).toBe(false);
    });

    it('keeps 0% configured tax rate at 0% and gates tax liability/credits by country flags', () => {
        // Default ET flags are false -> tax calculations must be 0 even if rate = 15
        const disabledHook = renderHook(() => useFinancialsState('overview'));
        expect(disabledHook.result.current.estimatedTaxLiability).toBe(0);
        expect(disabledHook.result.current.inputTaxCredit).toBe(0);

        // Explicit 0% rate with flags enabled -> must stay 0% (no `|| 15` fallback)
        dataState.settings.countryConfigs.ET = { taxRate: 0, taxOnSelling: true, taxOnPurchasing: true };
        const zeroRateHook = renderHook(() => useFinancialsState('overview'));
        expect(zeroRateHook.result.current.currentTaxConfig.rate).toBe(0);
        expect(zeroRateHook.result.current.estimatedTaxLiability).toBe(0);
        expect(zeroRateHook.result.current.inputTaxCredit).toBe(0);

        // Explicit 15% with only taxOnSelling enabled -> liability 150, input credit 0
        dataState.settings.countryConfigs.ET = { taxRate: 15, taxOnSelling: true, taxOnPurchasing: false };
        const sellOnlyHook = renderHook(() => useFinancialsState('overview'));
        expect(sellOnlyHook.result.current.estimatedTaxLiability).toBeCloseTo(150, 2);
        expect(sellOnlyHook.result.current.inputTaxCredit).toBe(0);
    });
});

describe('Cost Price & Margin RBAC Redaction in Diff Views (Item 7)', () => {
    const product: Product = {
        id: 'prod-oil',
        siteId: 'site-1',
        name: 'Pure Cooking Oil 2L',
        category: 'Oils',
        price: 500,
        costPrice: 320,
        stock: 25,
        sku: 'ETOL001',
        status: 'active',
    } as Product;

    const editRequest: PendingInventoryChange = {
        id: 'req-1',
        siteId: 'site-1',
        productId: 'prod-oil',
        productName: 'Pure Cooking Oil 2L',
        productSku: 'ETOL001',
        changeType: 'edit',
        status: 'pending',
        adjustmentReason: 'PRICE_CHANGE: Repricing',
        requestedBy: 'Merchandiser',
        requestedAt: '2026-11-13T10:00:00Z',
        proposedChanges: {
            price: 550,
            costPrice: 345,
        },
        currentProduct: product,
    };

    it('hides costPrice, margins, and raw cost fields from unauthorized roles (store_manager)', () => {
        authState.role = 'store_manager';

        const diffOnly = render(<div>{renderChangeDiff(editRequest, [product], false)}</div>);
        expect(diffOnly.container.textContent).toContain('price');
        expect(diffOnly.container.textContent).not.toContain('costPrice');
        expect(diffOnly.container.textContent).not.toContain('345');
        cleanup();

        const { container } = render(
            <DetailedComparison requestForDetails={editRequest} allProducts={[product]} />
        );
        expect(container.textContent).not.toContain('Margin Impact Analysis');
        expect(container.textContent).not.toContain('costPrice');
        expect(container.textContent).not.toContain('320');
        expect(container.textContent).not.toContain('345');
        cleanup();

        const propView = render(
            <ProposalDiffView request={editRequest} currentProduct={product} currencySymbol="ETB" />
        );
        expect(propView.container.textContent).not.toContain('Cost Price (Baseline)');
        expect(propView.container.textContent).not.toContain('Effective Gross Margin');
        expect(propView.container.textContent).toContain('550');
        expect(propView.container.textContent).not.toContain('345');
    });

    it('shows costPrice and whole-number margin metrics to authorized roles (group_cfo)', () => {
        authState.role = 'group_cfo';

        const diffOnly = render(<div>{renderChangeDiff(editRequest, [product], true)}</div>);
        expect(diffOnly.container.textContent).toContain('costPrice');
        expect(diffOnly.container.textContent).toContain('345');
        cleanup();

        const { container } = render(
            <DetailedComparison requestForDetails={editRequest} allProducts={[product]} />
        );
        expect(container.textContent).toContain('Margin Impact Analysis');
        expect(container.textContent).toContain('345');
        cleanup();

        const propView = render(
            <ProposalDiffView request={editRequest} currentProduct={product} currencySymbol="ETB" />
        );
        expect(propView.container.textContent).toContain('Cost Price (Baseline)');
        // margin = (550 - 345) / 550 = 37.27% -> rounds to 37%
        expect(propView.container.textContent).toContain('37%');
    });
});
