// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import NetworkInventory from '../../pages/NetworkView';
import { ProductNetworkStockModal } from '../../components/network/ProductNetworkStockModal';
import type { Product, Site } from '../../types';

const state = vi.hoisted(() => ({
    effectiveCountry: 'KE',
    sites: [] as Site[],
    allProducts: [] as Product[],
    getNetworkDistribution: vi.fn(),
    getAll: vi.fn(),
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        sites: state.sites,
        allProducts: state.allProducts,
        effectiveCountry: state.effectiveCountry,
        settings: { country: state.effectiveCountry },
    }),
}));

vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({
        user: { id: 'ceo-1', role: 'group_ceo', name: 'Shukri' },
    }),
}));

vi.mock('../../components/regional-ops/RegionalScopeBanner', () => ({
    RegionalScopeBanner: () => null,
}));

vi.mock('../../services/products.service', () => ({
    productsService: {
        getAll: (...args: unknown[]) => state.getAll(...args),
        getNetworkDistribution: (...args: unknown[]) => state.getNetworkDistribution(...args),
    },
}));

const LocationSpy = () => {
    const loc = useLocation();
    return <div data-testid="location-spy">{loc.pathname}{loc.search}</div>;
};

const renderWithProviders = (ui: React.ReactElement, initialPath = '/network-inventory') => {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    return render(
        <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={[initialPath]}>
                {ui}
                <LocationSpy />
            </MemoryRouter>
        </QueryClientProvider>
    );
};

const makeSite = (overrides: Partial<Site>): Site => ({
    id: 'wh-1',
    name: 'Nairobi Hub',
    code: 'NRB-WH-01',
    type: 'Warehouse',
    address: 'Industrial Area',
    status: 'Active',
    country: 'KE',
    ...overrides,
});

const makeProduct = (overrides: Partial<Product>): Product => ({
    id: 'p-1',
    siteId: 'wh-1',
    name: 'Sunflower Cooking Oil 1L',
    sku: 'KE-OIL-001',
    category: 'Cooking Oil',
    price: 300,
    costPrice: 200,
    stock: 25,
    unit: 'unit',
    image: '',
    status: 'active',
    ...overrides,
});

beforeEach(() => {
    state.effectiveCountry = 'KE';
    state.getAll.mockReset().mockResolvedValue({ data: [], count: 0 });
    state.getNetworkDistribution.mockReset().mockResolvedValue([]);
    state.sites = [
        makeSite({ id: 'wh-ke', name: 'Nairobi Hub', code: 'NRB-WH-01', type: 'Warehouse', country: 'KE' }),
        makeSite({ id: 'st-ke', name: 'Westlands Store', code: 'NRB-STR-01', type: 'Store', country: 'KE' }),
        makeSite({ id: 'wh-et', name: 'Kality Hub', code: 'ADD-WH-01', type: 'Warehouse', country: 'ET' }),
    ];
    state.allProducts = [
        makeProduct({ id: 'p-cost-missing', siteId: 'wh-ke', sku: 'KE-OIL-001', price: 200, costPrice: undefined, stock: 10, minStock: 10 }),
        makeProduct({ id: 'p-with-cost', siteId: 'wh-ke', sku: 'KE-COF-001', name: 'Arabica Coffee 500g', price: 500, costPrice: 300, stock: 5, minStock: 8 }),
        makeProduct({ id: 'p-oos', siteId: 'st-ke', sku: 'KE-OIL-001', price: 200, costPrice: 120, stock: 0, status: 'out_of_stock', minStock: 10 }),
        makeProduct({ id: 'p-et', siteId: 'wh-et', sku: 'ET-OIL-001', price: 999, costPrice: 800, stock: 100 }),
    ];
});

afterEach(cleanup);

describe('Network View', () => {
    it('uses active country currency, excludes other countries, avoids 0.7 cost fallback, and separates OOS vs low stock', () => {
        renderWithProviders(<NetworkInventory />);

        // Only KE sites visible (Kality Hub ET excluded)
        expect(screen.getByText('Nairobi Hub')).toBeTruthy();
        expect(screen.getByText('Westlands Store')).toBeTruthy();
        expect(screen.queryByText('Kality Hub')).toBeNull();

        // Asset value = (10 * 0) + (5 * 300) + (0 * 120) = 1,500 KSh (no 0.7 fallback, no ET stock)
        expect(screen.getAllByText(/KSh\s*1,500/).length).toBeGreaterThan(0);
        expect(screen.queryByText(/ETB/)).toBeNull();

        // Total alerts = 2 low stock (p-cost-missing + p-with-cost) + 1 out of stock (p-oos) = 3
        expect(screen.getByRole('button', { name: /Low Stock Alerts \(3\)/ })).toBeTruthy();
    });

    it('safely transitions ProductNetworkStockModal from null product, aggregates multi-bin stock, updates from server, and uses tab=TRANSFER', async () => {
        const keSites = state.sites.filter(s => s.country === 'KE');
        const targetProduct = makeProduct({ id: 'p-oil-store', siteId: 'st-ke', sku: 'KE-OIL-001', stock: 0 });
        state.getNetworkDistribution.mockResolvedValue([
            makeProduct({ id: 'lot-a', siteId: 'wh-ke', sku: 'KE-OIL-001', stock: 18, location: 'A-01-01', minStock: 10 }),
            makeProduct({ id: 'lot-b', siteId: 'wh-ke', sku: 'KE-OIL-001', stock: 12, location: 'A-01-02', minStock: 10 }),
            makeProduct({ id: 'store-a', siteId: 'st-ke', sku: 'KE-OIL-001', stock: 2, location: 'S-01', minStock: 10 }),
        ]);

        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const { rerender } = render(
            <QueryClientProvider client={client}>
                <MemoryRouter initialEntries={['/network-inventory']}>
                    <ProductNetworkStockModal
                        isOpen={false}
                        onClose={vi.fn()}
                        product={null}
                        allProducts={[]}
                        sites={keSites}
                        activeCountry="KE"
                    />
                    <LocationSpy />
                </MemoryRouter>
            </QueryClientProvider>
        );

        rerender(
            <QueryClientProvider client={client}>
                <MemoryRouter initialEntries={['/network-inventory']}>
                    <ProductNetworkStockModal
                        isOpen={true}
                        onClose={vi.fn()}
                        product={targetProduct}
                        allProducts={[]}
                        sites={keSites}
                        activeCountry="KE"
                    />
                    <LocationSpy />
                </MemoryRouter>
            </QueryClientProvider>
        );

        // Server-fetched multi-bin warehouse stock aggregated: 18 + 12 = 30 units (and bins joined)
        await waitFor(() => {
            expect(screen.getByText(/30 Units \(Healthy\)/)).toBeTruthy();
        });
        expect(screen.getByText(/Bin: A-01-01, A-01-02/)).toBeTruthy();
        expect(screen.getByText(/2 Units \(Low Stock/)).toBeTruthy();
        expect(state.getNetworkDistribution).toHaveBeenCalledWith(
            { sku: 'KE-OIL-001', name: 'Sunflower Cooking Oil 1L' },
            ['st-ke', 'wh-ke']
        );

        // Clicking Initiate Transfer navigates to uppercase TRANSFER tab
        fireEvent.click(screen.getByRole('button', { name: /Initiate Transfer/i }));
        expect(screen.getByTestId('location-spy').textContent).toBe(
            '/wms-ops?tab=TRANSFER&source=wh-ke&sku=KE-OIL-001'
        );
    });
});
