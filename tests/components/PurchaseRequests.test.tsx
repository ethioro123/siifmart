// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PurchaseRequests from '../../pages/PurchaseRequests';
import { purchaseRequisitionsService } from '../../services/purchase-requisitions.service';
import { productSuggestionsService } from '../../services/product-suggestions.service';
import { supabase } from '../../lib/supabase';

const renderWithRouter = () => render(
    <MemoryRouter>
        <PurchaseRequests />
    </MemoryRouter>
);

const fixtures = vi.hoisted(() => ({
    user: { id: 'buyer', name: 'Buyer', role: 'buyer', siteId: 'home', regionCode: 'ET-ADD', scopeLevel: 'REGIONAL' },
    requests: [
        { id: 'one', request_number: 'REQ-001', title: 'Milk replenishment', requester_name: 'Worker One', requester_employee_id: 'worker-one', destination_site_id: 'home', business_reason: 'Stock needed', status: 'Submitted', items: [], created_at: '2026-12-20T10:00:00Z' },
        { id: 'two', request_number: 'REQ-002', title: 'Rice replenishment', requester_name: 'Worker Two', requester_employee_id: 'worker-two', destination_site_id: 'home', business_reason: 'Stock needed', status: 'Submitted', items: [], created_at: '2026-12-21T10:00:00Z' }
    ],
    sites: [
        { id: 'home', code: 'ET-ADD-WH-01', name: 'Local warehouse', type: 'Warehouse', status: 'Active', country: 'ET', regionCode: 'ET-ADD' },
        { id: 'store-one', code: 'ET-ADD-STR-01', name: 'Local store', type: 'Store', status: 'Active', country: 'ET', regionCode: 'ET-ADD' },
        { id: 'closed-store', code: 'ET-ADD-STR-02', name: 'Closed store', type: 'Store', status: 'Closed', country: 'ET', regionCode: 'ET-ADD' },
        { id: 'other', code: 'ET-ADA-WH-01', name: 'Other region warehouse', type: 'Warehouse', status: 'Active', country: 'ET', regionCode: 'ET-ADA' }
    ],
    catalog: [{ id: 'prod-1', name: 'Cooking Oil 5L', sku: 'ET-OIL-01' }],
    submitMutateAsync: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: fixtures.user, showToast: vi.fn() }) }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({ sites: fixtures.sites, products: [], effectiveCountry: 'ET' }) }));
vi.mock('../../hooks/usePurchaseRequisitionMutations', () => ({
    usePurchaseRequisitions: () => ({
        requests: { data: { data: fixtures.requests, count: fixtures.requests.length } },
        submit: { mutateAsync: fixtures.submitMutateAsync, isPending: false },
        review: { mutateAsync: vi.fn(), isPending: false },
        refresh: vi.fn(),
    }),
    useDestinationCatalog: (siteId?: string) => ({
        data: siteId ? fixtures.catalog : undefined,
        isLoading: false,
    }),
}));
vi.mock('../../hooks/useProductSuggestions', () => ({
    useProductSuggestions: () => ({
        suggestions: { data: { data: [], count: 0 } },
        submit: { mutateAsync: vi.fn(), isPending: false },
        review: { mutateAsync: vi.fn(), isPending: false },
        refresh: vi.fn(),
    }),
}));
vi.mock('../../components/procurement/CreatePOModal', () => ({ CreatePOModal: () => null }));

beforeEach(() => {
    fixtures.user = { id: 'buyer', name: 'Buyer', role: 'buyer', siteId: 'home', regionCode: 'ET-ADD', scopeLevel: 'REGIONAL' };
    fixtures.submitMutateAsync.mockClear();
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('purchase request workspace', () => {
    it('switches request types while preserving unfinished stock details', () => {
        renderWithRouter();
        fireEvent.change(screen.getByLabelText('Request title'), { target: { value: 'Weekly stock' } });
        fireEvent.click(screen.getByRole('button', { name: 'Product suggestions' }));
        expect(screen.getByRole('heading', { name: 'Suggest a product' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Stock requests' }));
        expect((screen.getByLabelText('Request title') as HTMLInputElement).value).toBe('Weekly stock');
    });

    it('searches history and filters by status', () => {
        renderWithRouter();
        fireEvent.change(screen.getByLabelText('Search request history'), { target: { value: 'REQ-001' } });
        expect(screen.getByText('REQ-001 · Milk replenishment')).toBeTruthy();
        expect(screen.queryByText('REQ-002 · Rice replenishment')).toBeNull();
        fireEvent.change(screen.getByLabelText('Filter request status'), { target: { value: 'Approved' } });
        expect(screen.getByText('No stock requests match this view.')).toBeTruthy();
    });

    it('keeps review notes independent for separate requests', () => {
        renderWithRouter();
        const notes = screen.getAllByLabelText('Decision note') as HTMLInputElement[];
        fireEvent.change(notes[0], { target: { value: 'Check milk quantity' } });
        expect(notes[1].value).toBe('');
    });

    it('offers active Store, Warehouse, and DC facilities in the assigned region', () => {
        renderWithRouter();
        const select = screen.getByLabelText('Destination facility') as HTMLSelectElement;
        expect([...select.options].map(option => option.value)).toEqual(['', 'home', 'store-one']);
    });

    it('rejects decimal quantities client-side and persists product_id on valid submission', async () => {
        const { container } = renderWithRouter();
        fireEvent.change(screen.getByLabelText('Destination facility'), { target: { value: 'store-one' } });
        fireEvent.change(screen.getByLabelText('Request title'), { target: { value: 'Oil order' } });
        fireEvent.change(screen.getByLabelText('Business reason'), { target: { value: 'Shelf replenishment' } });
        fireEvent.change(screen.getByLabelText('Existing catalog item'), { target: { value: 'prod-1' } });
        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '1.5' } });
        fireEvent.submit(container.querySelector('form')!);
        expect(fixtures.submitMutateAsync).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '5' } });
        fireEvent.submit(container.querySelector('form')!);
        await waitFor(() => expect(fixtures.submitMutateAsync).toHaveBeenCalledTimes(1));
        expect(fixtures.submitMutateAsync).toHaveBeenCalledWith(expect.objectContaining({
            destinationSiteId: 'store-one',
            items: [{ product_id: 'prod-1', product_name: 'Cooking Oil 5L', sku: 'ET-OIL-01', quantity: 5 }],
        }));
    });

    it('shows Approve button for authorized reviewers and hides it for the requester', () => {
        fixtures.user = { id: 'ccd-1', name: 'Commercial Director', role: 'country_commercial_director', siteId: 'home', regionCode: 'ET-ADD', scopeLevel: 'HQ' };
        renderWithRouter();
        expect(screen.getAllByRole('button', { name: 'Approve' }).length).toBe(2);

        cleanup();
        fixtures.user = { id: 'worker-one', name: 'Worker One', role: 'country_commercial_director', siteId: 'home', regionCode: 'ET-ADD', scopeLevel: 'HQ' };
        renderWithRouter();
        expect(screen.getAllByRole('button', { name: 'Approve' }).length).toBe(1);
    });
});

describe('purchase request and suggestion bounded list queries', () => {
    it('bounds purchaseRequisitionsService.list and productSuggestionsService.list to 25 rows with explicit projections', async () => {
        const rangeSpy = vi.fn().mockResolvedValue({ data: [], count: 0, error: null });
        const orderSpy = vi.fn().mockReturnValue({ range: rangeSpy });
        const eqSpy = vi.fn().mockReturnValue({ order: orderSpy });
        const selectSpy = vi.fn().mockReturnValue({ eq: eqSpy });
        vi.spyOn(supabase, 'from').mockReturnValue({ select: selectSpy } as never);

        await purchaseRequisitionsService.list('ET', 1, 25);
        await productSuggestionsService.list('KE', 1, 25);

        expect(selectSpy.mock.calls[0]?.[0]).not.toBe('*');
        expect(selectSpy.mock.calls[1]?.[0]).not.toBe('*');
        expect(rangeSpy.mock.calls[0]).toEqual([0, 24]);
        expect(rangeSpy.mock.calls[1]).toEqual([0, 24]);
    });
});
