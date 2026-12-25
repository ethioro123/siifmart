// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PricingRule, Product, PurchaseOrder, Site } from '../../types';

const state = vi.hoisted(() => ({
    userRole: 'merchandiser',
    deleteRule: vi.fn(),
    handleApplyBulkDiscount: vi.fn(),
    orCalls: [] as string[],
    capturedParitySites: [] as Array<{ id: string; name: string }>,
}));

vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({ user: { id: 'u-1', role: state.userRole, siteId: 'et-store-1' } }),
}));

vi.mock('../../lib/supabase', () => {
    const builder = {
        select: vi.fn(() => builder),
        or: vi.fn((expr: string) => {
            state.orCalls.push(expr);
            return builder;
        }),
        eq: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
    };
    return {
        supabase: {
            from: vi.fn(() => builder),
        },
    };
});

vi.mock('../../components/Modal', () => ({
    default: ({ isOpen, title, children }: { isOpen: boolean; title?: string; children: React.ReactNode }) =>
        isOpen ? (
            <div data-testid="modal" role="dialog" aria-label={title}>
                <h3>{title}</h3>
                {children}
            </div>
        ) : null,
}));

const sampleRule: PricingRule = {
    id: 'rule-1',
    name: 'Slow Mover Clearance',
    targetCategory: 'Beverages',
    condition: 'Sales < X',
    threshold: 5,
    action: 'Decrease Price %',
    value: 10,
    isActive: true,
};

vi.mock('../../components/merchandising/MerchandisingContext', () => ({
    useMerchandising: () => ({
        pricingRules: [sampleRule],
        pricingRulesMutating: false,
        pricingRulesLoading: false,
        pricingRulesError: null,
        retryPricingRules: vi.fn(),
        pricingRulesTotalCount: 1,
        pricingRulesPage: 1,
        setPricingRulesPage: vi.fn(),
        pricingRulesTotalPages: 1,
        pricingRulesSearch: '',
        setPricingRulesSearch: vi.fn(),
        pricingRulesStatus: 'all',
        setPricingRulesStatus: vi.fn(),
        runPricingRule: vi.fn(),
        isSubmitting: false,
        toggleRuleStatus: vi.fn(),
        deleteRule: state.deleteRule,
        setIsRuleModalOpen: vi.fn(),
        simResult: null,
        currencySymbol: 'ETB',
        handleRunSimulation: vi.fn(),
        isSimulating: false,
        products: [],
        addNotification: vi.fn(),
        activeCountry: 'ET',
    }),
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        activeSite: null,
        sites: [
            { id: 'et-store-1', name: 'Bole Store', code: 'ADD-STR-01', country: 'ET', type: 'Store', status: 'Active' },
            { id: 'ke-store-1', name: 'Westlands Store', code: 'NRB-STR-01', country: 'KE', type: 'Store', status: 'Active' },
        ],
        setActiveSite: vi.fn(),
    }),
}));

vi.mock('../../components/merchandising/shelf-tags/ShelfTagParityVerifier', () => ({
    ShelfTagParityVerifier: ({ allSites }: { allSites: Array<{ id: string; name: string }> }) => {
        state.capturedParitySites = allSites;
        return <div data-testid="parity-verifier">{allSites.map((s) => s.name).join(',')}</div>;
    },
}));

vi.mock('../../components/merchandising/shelf-tags/ShelfTagAuditHistory', () => ({
    ShelfTagAuditHistory: () => null,
}));

vi.mock('../../components/merchandising/shelf-tags/ShelfTagCatalog', () => ({
    ShelfTagCatalog: () => null,
}));

vi.mock('../../components/merchandising/shelf-tags/ShelfTagPreviewModal', () => ({
    ShelfTagPreviewModal: () => null,
}));

import { LocationModal } from '../../components/merchandising/LocationModal';
import { ProfileTab } from '../../components/merchandising/product-control/ProfileTab';
import { BulkDiscountModal } from '../../components/merchandising/BulkDiscountModal';
import { RulesTab } from '../../components/merchandising/RulesTab';
import { ShelfTagsTab } from '../../components/merchandising/ShelfTagsTab';
import { shelfTagsService } from '../../services/shelf-tags.service';
import { buildPriceChangeRequest } from '../../utils/pricingGovernance';

const sites: Site[] = [
    { id: 'et-store-1', code: 'ADD-STR-01', name: 'Bole Store', type: 'Store', country: 'ET', currency: 'ETB', address: 'Bole', status: 'Active' },
    { id: 'ke-store-1', code: 'NRB-STR-01', name: 'Westlands Store', type: 'Store', country: 'KE', currency: 'KES', address: 'Westlands', status: 'Active' },
];

const etProduct: Product = {
    id: 'prod-et',
    siteId: 'et-store-1',
    sku: 'SHARED-COF',
    name: 'Roasted Coffee 500g',
    category: 'Beverages',
    price: 130,
    costPrice: 100,
    stock: 20,
    image: '',
    status: 'active',
};

const keProduct: Product = {
    ...etProduct,
    id: 'prod-ke',
    siteId: 'ke-store-1',
    stock: 99,
};

const orders: PurchaseOrder[] = [
    {
        id: 'po-et',
        supplierId: 'sup-1',
        supplierName: 'Supplier ET',
        siteId: 'et-store-1',
        date: '2026-12-20',
        status: 'Approved',
        totalAmount: 1200,
        itemsCount: 1,
        expectedDelivery: '2026-12-28',
        lineItems: [{ productId: 'prod-et', productName: 'Roasted Coffee 500g', quantity: 10, unitCost: 120.75, totalCost: 1208 }],
    },
];

describe('Merchandising hardening', () => {
    beforeEach(() => {
        state.userRole = 'merchandiser';
        state.deleteRule.mockReset();
        state.handleApplyBulkDiscount.mockReset();
        state.orCalls = [];
        state.capturedParitySites = [];
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it('enforces cost RBAC, whole-number cost, and country isolation in LocationModal', () => {
        const { rerender } = render(
            <LocationModal
                isOpen={true}
                onClose={vi.fn()}
                selectedLocationProduct={etProduct}
                products={[etProduct, keProduct]}
                sites={sites}
                allOrders={orders}
                currencySymbol="ETB"
                activeCountry="ET"
            />
        );
        expect(screen.getByText('Bole Store')).toBeTruthy();
        expect(screen.queryByText('Westlands Store')).toBeNull();
        expect(screen.queryByText(/New Cost/)).toBeNull();

        state.userRole = 'country_commercial_director';
        rerender(
            <LocationModal
                isOpen={true}
                onClose={vi.fn()}
                selectedLocationProduct={etProduct}
                products={[etProduct, keProduct]}
                sites={sites}
                allOrders={orders}
                currencySymbol="ETB"
                activeCountry="ET"
            />
        );
        expect(screen.getByText(/New Cost: ETB 121/)).toBeTruthy();
        expect(screen.queryByText(/120\.75/)).toBeNull();
    });

    it('renders whole-number margins in ProfileTab and buildPriceChangeRequest', () => {
        render(
            <ProfileTab
                product={{ ...etProduct, price: 130, costPrice: 95 }}
                currencySymbol="ETB"
                siteName="Bole Store"
                showCost={true}
                profileCfg={{ name: etProduct.name, brand: '', description: '' }}
                setProfileCfg={vi.fn()}
                handleSaveProfile={vi.fn(async () => {})}
                isSaving={false}
            />
        );
        expect(screen.getByText('27%')).toBeTruthy();
        expect(screen.queryByText(/\d+\.\d+%/)).toBeNull();

        const req = buildPriceChangeRequest({
            product: { ...etProduct, price: 130, costPrice: 95 },
            proposal: { price: 130, costPrice: 95 },
            requestedBy: 'Director',
            countryCode: 'ET',
            source: 'test',
        });
        expect(req.adjustmentReason).toContain('margin 27%');
        expect(req.adjustmentReason).not.toMatch(/margin \d+\.\d+%/);
    });

    it('validates whole integer percentages 1-99 in BulkDiscountModal', () => {
        const setVal = vi.fn();
        const { rerender } = render(
            <BulkDiscountModal
                isOpen={true}
                onClose={vi.fn()}
                selectedIdsCount={2}
                bulkDiscountValue="0"
                setBulkDiscountValue={setVal}
                handleApplyBulkDiscount={state.handleApplyBulkDiscount}
                isSubmitting={false}
            />
        );
        const btn0 = screen.getByRole('button', { name: /Review/i }) as HTMLButtonElement;
        expect(btn0.disabled).toBe(true);

        rerender(
            <BulkDiscountModal
                isOpen={true}
                onClose={vi.fn()}
                selectedIdsCount={2}
                bulkDiscountValue="100"
                setBulkDiscountValue={setVal}
                handleApplyBulkDiscount={state.handleApplyBulkDiscount}
                isSubmitting={false}
            />
        );
        expect((screen.getByRole('button', { name: /Review/i }) as HTMLButtonElement).disabled).toBe(true);

        rerender(
            <BulkDiscountModal
                isOpen={true}
                onClose={vi.fn()}
                selectedIdsCount={2}
                bulkDiscountValue="15.5"
                setBulkDiscountValue={setVal}
                handleApplyBulkDiscount={state.handleApplyBulkDiscount}
                isSubmitting={false}
            />
        );
        expect((screen.getByRole('button', { name: /Review/i }) as HTMLButtonElement).disabled).toBe(true);

        rerender(
            <BulkDiscountModal
                isOpen={true}
                onClose={vi.fn()}
                selectedIdsCount={2}
                bulkDiscountValue="20"
                setBulkDiscountValue={setVal}
                handleApplyBulkDiscount={state.handleApplyBulkDiscount}
                isSubmitting={false}
            />
        );
        const validBtn = screen.getByRole('button', { name: /Review 20% discount/i }) as HTMLButtonElement;
        expect(validBtn.disabled).toBe(false);
        fireEvent.click(validBtn);
        expect(state.handleApplyBulkDiscount).toHaveBeenCalledTimes(1);
    });

    it('uses an in-app confirmation modal instead of window.confirm in RulesTab', () => {
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        render(<RulesTab />);

        fireEvent.click(screen.getByRole('button', { name: /Delete Slow Mover Clearance/i }));
        expect(confirmSpy).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog', { name: 'Delete Pricing Rule' })).toBeTruthy();
        expect(state.deleteRule).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Delete Rule' }));
        expect(state.deleteRule).toHaveBeenCalledWith('rule-1');
    });

    it('quotes SKU/barcode terms safely inside shelfTagsService PostgREST OR filter', async () => {
        await shelfTagsService.fetchAuthoritativeProduct('et-store-1', 'SKU,1"2');
        expect(state.orCalls).toEqual([`sku.ilike.${JSON.stringify('SKU,1"2')},barcode.eq.${JSON.stringify('SKU,1"2')}`]);
    });

    it('passes only active country facilities to ShelfTagParityVerifier', () => {
        render(<ShelfTagsTab />);
        expect(state.capturedParitySites.map((s) => s.id)).toEqual(['et-store-1']);
        expect(screen.getByTestId('parity-verifier').textContent).toBe('Bole Store');
    });
});
