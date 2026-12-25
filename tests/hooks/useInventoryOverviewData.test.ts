// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useInventoryOverviewData } from '../../hooks/useInventoryOverviewData';
import type { Product } from '../../types';

const makeProduct = (overrides: Partial<Product>): Product => ({
    id: 'p-1',
    siteId: 'wh-1',
    name: 'Sunflower Cooking Oil 1L',
    sku: 'ET-OIL-001',
    category: 'Cooking Oil',
    price: 300,
    costPrice: 200,
    stock: 20,
    unit: 'unit',
    image: '',
    status: 'active',
    ...overrides,
});

describe('useInventoryOverviewData factual invariants', () => {
    it('returns null turnover rate when serverMetrics omits stock_turnover_rate instead of inventing multipliers', () => {
        const products = [
            makeProduct({ id: 'p-1', salesVelocity: 'High', stock: 50 }),
            makeProduct({ id: 'p-2', salesVelocity: 'Low', stock: 20 }),
        ];

        const { result } = renderHook(() =>
            useInventoryOverviewData({
                serverMetrics: null,
                filteredProducts: products,
                totalInventoryValueCost: 14000,
                totalInventoryValueRetail: 21000,
            })
        );

        expect(result.current.stockTurnoverRate).toBeNull();
    });

    it('uses server stock_turnover_rate when provided and rounded to 1 decimal', () => {
        const { result } = renderHook(() =>
            useInventoryOverviewData({
                serverMetrics: { stock_turnover_rate: 4.26 },
                filteredProducts: [],
                totalInventoryValueCost: 0,
                totalInventoryValueRetail: 0,
            })
        );

        expect(result.current.stockTurnoverRate).toBe(4.3);
    });

    it('excludes out_of_stock items from lowStockCount and deadStockValue fallback and respects minStock', () => {
        const products = [
            makeProduct({ id: 'p-oos-weird', stock: 5, status: 'out_of_stock', minStock: 10, salesVelocity: 'Low', costPrice: 100 }),
            makeProduct({ id: 'p-low', stock: 12, status: 'active', minStock: 15, salesVelocity: 'Low', costPrice: 100 }),
            makeProduct({ id: 'p-ok', stock: 8, status: 'active', minStock: 5, salesVelocity: 'Medium', costPrice: 100 }),
        ];

        const { result } = renderHook(() =>
            useInventoryOverviewData({
                serverMetrics: null,
                filteredProducts: products,
                totalInventoryValueCost: 2500,
                totalInventoryValueRetail: 7500,
            })
        );

        expect(result.current.lowStockCount).toBe(1);
        expect(result.current.deadStockValue).toBe(1200);
    });
});
