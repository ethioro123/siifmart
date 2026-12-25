import { describe, expect, it } from 'vitest';
import { calculateMetrics, calculateSiteMetrics } from '../../utils/metrics';
import type { Product, SaleRecord } from '../../types';

const makeProduct = (overrides: Partial<Product>): Product => ({
    id: 'p-1',
    name: 'Sunflower Cooking Oil 1L',
    sku: 'ET-OL001',
    category: 'Cooking Oil',
    price: 200,
    stock: 20,
    unit: 'unit',
    image: '',
    status: 'active',
    siteId: 's-1',
    ...overrides,
});

const makeSale = (overrides: Partial<SaleRecord>): SaleRecord => ({
    id: 'sale-1',
    date: '2026-12-20T10:00:00Z',
    subtotal: 400,
    tax: 0,
    total: 400,
    status: 'Completed',
    method: 'Cash',
    siteId: 's-1',
    items: [
        {
            id: 'p-1',
            name: 'Sunflower Cooking Oil 1L',
            sku: 'ET-OL001',
            category: 'Cooking Oil',
            price: 200,
            quantity: 2,
            unit: 'unit',
            image: '',
            stock: 20,
            status: 'active',
            siteId: 's-1',
        },
    ],
    ...overrides,
});

describe('calculateMetrics accuracy invariants', () => {
    it('excludes voided, cancelled, and refunded sales from revenue, profit, and transaction count', () => {
        const sales: SaleRecord[] = [
            makeSale({ id: 's-ok', total: 500, status: 'Completed', items: [{ ...makeSale({}).items[0], price: 250, costPrice: 180, quantity: 2 }] }),
            makeSale({ id: 's-void', total: 900, status: 'Void' }),
            makeSale({ id: 's-cancel', total: 700, status: 'Cancelled' }),
            makeSale({ id: 's-refund', total: 300, status: 'Refunded' }),
        ];

        const metrics = calculateMetrics(sales, [], [], [], [], []);
        expect(metrics.totalRevenue).toBe(500);
        expect(metrics.totalNetworkRevenue).toBe(500);
        expect(metrics.totalCost).toBe(360);
        expect(metrics.netProfit).toBe(140);
        expect(metrics.transactionCount).toBe(1);
        expect(metrics.avgBasket).toBe(500);
        // 1 refunded out of 2 non-cancelled sales = 50%
        expect(metrics.returnRate).toBe(50);

        const site = calculateSiteMetrics('s-1', sales, [], [], [], []);
        expect(site.revenue).toBe(500);
        expect(site.transactionCount).toBe(1);
    });

    it('never invents a 0.7 cost fallback when costPrice is missing', () => {
        const products: Product[] = [
            makeProduct({ id: 'p-no-cost', price: 200, costPrice: undefined, stock: 10 }),
            makeProduct({ id: 'p-with-cost', price: 100, costPrice: 60, stock: 5 }),
        ];
        const sale = makeSale({
            total: 200,
            items: [{ ...makeSale({}).items[0], price: 200, costPrice: undefined, quantity: 1 }],
        });

        const metrics = calculateMetrics([sale], products, [], [], [], []);
        expect(metrics.totalCost).toBe(0);
        expect(metrics.netProfit).toBe(200);
        expect(metrics.totalStockValue).toBe(300);
        expect(metrics.totalNetworkStockValue).toBe(300);
        expect(metrics.totalStockValueRetail).toBe(2500);
    });

    it('respects minStock and never double-counts out-of-stock SKUs as low stock', () => {
        const products: Product[] = [
            makeProduct({ id: 'p-oos', stock: 0, status: 'out_of_stock', minStock: 10 }),
            makeProduct({ id: 'p-low-custom', stock: 12, status: 'active', minStock: 15 }),
            makeProduct({ id: 'p-ok-custom', stock: 8, status: 'active', minStock: 5 }),
            makeProduct({ id: 'p-low-default', stock: 10, status: 'active', minStock: undefined }),
        ];

        const metrics = calculateMetrics([], products, [], [], [], []);
        expect(metrics.outOfStockCount).toBe(1);
        expect(metrics.lowStockCount).toBe(2);
        expect(metrics.activeAlerts).toBe(3);

        const site = calculateSiteMetrics('s-1', [], products, [], [], []);
        expect(site.lowStockCount).toBe(2);
    });
});
