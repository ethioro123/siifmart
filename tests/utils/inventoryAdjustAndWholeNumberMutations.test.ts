// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, act } from '@testing-library/react';

const createRequestMock = vi.fn().mockResolvedValue({ id: 'req-1' });
const applyDeleteRequestMock = vi.fn().mockResolvedValue(undefined);
const adjustStockMock = vi.fn();
const addNotificationMock = vi.fn();

const productUpdates: Array<{ table: string; payload: any }> = [];
const mockChain = (table: string) => {
    const chain: any = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({
            data: table === 'products'
                ? {
                    id: 'prod-1',
                    site_id: 'site-1',
                    name: 'Cooking Oil 1L',
                    sku: 'ET-OIL-001',
                    category: 'Pantry',
                    price: 250,
                    cost_price: 180,
                    sale_price: 225,
                    is_on_sale: false,
                    stock: 10,
                    status: 'In Stock',
                }
                : null,
            error: null,
        }),
        update: (payload: any) => {
            productUpdates.push({ table, payload });
            return chain;
        },
        then: (resolve: any) => resolve({ data: [{ id: 'prod-1', price: 200, sale_price: 0, is_on_sale: false }], error: null }),
    };
    return chain;
};

vi.mock('../../lib/supabase', () => ({
    supabase: {
        from: (table: string) => mockChain(table),
    },
}));

vi.mock('../../services/supabase.service', () => ({
    productsService: {
        adjustStock: (...args: any[]) => adjustStockMock(...args),
        cascadeDelete: vi.fn(),
    },
    inventoryRequestsService: {
        create: (...args: any[]) => createRequestMock(...args),
        applyDeleteRequest: (...args: any[]) => applyDeleteRequestMock(...args),
        applyStockRequest: vi.fn(),
        applyCatalogRequest: vi.fn(),
        approveProductEdit: vi.fn(),
        update: vi.fn(),
    },
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        addNotification: addNotificationMock,
        logSystemEvent: vi.fn(),
    }),
}));

vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({
        user: {
            id: 'emp-approver',
            name: 'Ops Director',
            email: 'ops@siifmart.com',
            role: 'country_operations_director',
            country: 'ET',
        },
    }),
}));

import { useAdjustStockMutation } from '../../hooks/useAdjustStockMutation';
import { useApproveInventoryRequestMutation } from '../../hooks/useInventoryRequestMutations';
import { updateProduct, updatePriceBySku } from '../../services/products/products-mutations';

const createWrapper = () => {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    return ({ children }: { children: React.ReactNode }) =>
        React.createElement(QueryClientProvider, { client: queryClient }, children);
};

describe('Batch 2 — Stock Adjustment 4-Eyes, Atomic Delete RPC, and Whole-Number Price Mutations', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        productUpdates.length = 0;
    });

    it('routes stock adjustments through pending inventory_requests even when canApprove is true', async () => {
        const { result } = renderHook(() => useAdjustStockMutation(), { wrapper: createWrapper() });

        await act(async () => {
            await result.current.mutateAsync({
                productId: 'prod-1',
                productName: 'Cooking Oil 1L',
                productSku: 'ET-OIL-001',
                siteId: 'site-1',
                countryCode: 'ET',
                quantity: 2.5,
                type: 'IN',
                reason: 'Physical cycle recount surplus',
                canApprove: true,
            });
        });

        expect(adjustStockMock).not.toHaveBeenCalled();
        expect(createRequestMock).toHaveBeenCalledWith(
            expect.objectContaining({
                productId: 'prod-1',
                changeType: 'stock_adjustment',
                status: 'pending',
                adjustmentType: 'IN',
                adjustmentQty: 2.5,
                adjustmentReason: 'Physical cycle recount surplus',
            })
        );
    });

    it('approves product deletion requests via atomic applyDeleteRequest RPC', async () => {
        const { result } = renderHook(() => useApproveInventoryRequestMutation(), { wrapper: createWrapper() });

        await act(async () => {
            await result.current.mutateAsync({
                id: 'req-del-1',
                productId: 'prod-1',
                productName: 'Cooking Oil 1L',
                productSku: 'ET-OIL-001',
                siteId: 'site-1',
                countryCode: 'ET',
                changeType: 'delete',
                requestedBy: 'Warehouse Clerk',
                requestedAt: '2026-11-13T10:00:00Z',
                status: 'pending',
            });
        });

        expect(applyDeleteRequestMock).toHaveBeenCalledWith('req-del-1');
    });

    it('rounds fractional retail, sale, and competitor prices to whole numbers in updateProduct and updatePriceBySku', async () => {
        await updateProduct('prod-1', {
            price: 249.6,
            salePrice: 219.4,
            competitorPrice: 260.7,
        });

        const prodUpdateCall = productUpdates.find(u => u.table === 'products' && u.payload.price !== undefined);
        expect(prodUpdateCall?.payload).toMatchObject({
            price: 250,
            sale_price: 219,
            competitor_price: 261,
        });

        productUpdates.length = 0;
        await updatePriceBySku('ET-OIL-001', 'site-1', 312.6);
        const skuUpdateCall = productUpdates.find(u => u.table === 'products' && u.payload.price !== undefined);
        expect(skuUpdateCall?.payload.price).toBe(313);
    });
});
