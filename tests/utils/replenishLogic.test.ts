import { describe, expect, it } from 'vitest';
import type { Product, SaleRecord, WMSJob } from '../../types';
import {
    buildReplenishJob,
    countPendingSalesForProduct,
    getReplenishThresholds,
    hasOpenReplenishJob,
    isLowStockForReplenish,
    needsReplenishAttention
} from '../../utils/replenishLogic';

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
    id: 'prod-1',
    siteId: 'site-ke-1',
    name: 'Cooking Oil 5L',
    sku: 'KE-OIL-5L',
    category: 'Grocery',
    price: 1200,
    stock: 4,
    minStock: 10,
    maxStock: 40,
    status: 'low_stock',
    ...overrides
} as Product);

describe('replenishLogic', () => {
    it('computes consistent thresholds and never invents a maxStock ceiling when missing', () => {
        const noCeiling = getReplenishThresholds(makeProduct({ stock: 5, minStock: undefined, maxStock: undefined }));
        expect(noCeiling.minStock).toBe(0);
        expect(noCeiling.maxStock).toBe(0);
        expect(noCeiling.restockQty).toBe(0);
        expect(noCeiling.urgency).toBe('Stable');
        expect(noCeiling.priority).toBe('Normal');

        const critical = getReplenishThresholds(makeProduct({ stock: 0, minStock: 10, maxStock: 100 }));
        expect(critical.restockQty).toBe(50);
        expect(critical.urgency).toBe('Critical');
        expect(critical.priority).toBe('Critical');

        const high = getReplenishThresholds(makeProduct({ stock: 3, minStock: 10, maxStock: 30 }));
        expect(high.restockQty).toBe(27);
        expect(high.urgency).toBe('High');
        expect(high.priority).toBe('High');

        const low = getReplenishThresholds(makeProduct({ stock: 7, minStock: 10, maxStock: 20 }));
        expect(low.restockQty).toBe(13);
        expect(low.urgency).toBe('Low');
        expect(low.priority).toBe('Normal');
    });

    it('identifies low stock and attention items consistently without hardcoded minStock=10', () => {
        expect(isLowStockForReplenish(makeProduct({ stock: 5, minStock: 0 }))).toBe(false);
        expect(isLowStockForReplenish(makeProduct({ stock: 0, minStock: 0 }))).toBe(true);
        expect(needsReplenishAttention(makeProduct({ stock: 5, minStock: 0 }))).toBe(false);
        expect(needsReplenishAttention(makeProduct({ stock: 15, minStock: 10 }))).toBe(true);
    });

    it('detects existing open REPLENISH jobs for the same site and SKU', () => {
        const jobs: WMSJob[] = [
            {
                id: 'job-open',
                siteId: 'site-ke-1',
                type: 'REPLENISH',
                status: 'Pending',
                priority: 'High',
                location: 'A1',
                orderRef: 'REPLENISH-KE-OIL-5L',
                items: 1,
                lineItems: [{ productId: 'prod-1', sku: 'KE-OIL-5L', name: 'Cooking Oil 5L', expectedQty: 20, pickedQty: 0, status: 'Pending' }]
            },
            {
                id: 'job-done',
                siteId: 'site-ke-1',
                type: 'REPLENISH',
                status: 'Completed',
                priority: 'Normal',
                location: 'A2',
                orderRef: 'REPLENISH-KE-COF-1KG',
                items: 1,
                lineItems: [{ productId: 'prod-2', sku: 'KE-COF-1KG', name: 'Coffee 1KG', expectedQty: 10, pickedQty: 10, status: 'Completed' }]
            }
        ];

        expect(hasOpenReplenishJob(jobs, 'site-ke-1', 'ke-oil-5l')).toBe(true);
        expect(hasOpenReplenishJob(jobs, 'site-ke-2', 'KE-OIL-5L')).toBe(false);
        expect(hasOpenReplenishJob(jobs, 'site-ke-1', 'KE-COF-1KG')).toBe(false);
    });

    it('counts only Pending sales for the active site and excludes Void, Cancelled, Refunded, and Completed sales', () => {
        const sales = [
            { id: 's1', siteId: 'site-ke-1', status: 'Pending', items: [{ productId: 'prod-1' }] },
            { id: 's2', siteId: 'site-ke-1', status: 'Completed', items: [{ productId: 'prod-1' }] },
            { id: 's3', siteId: 'site-ke-1', status: 'Cancelled', items: [{ productId: 'prod-1' }] },
            { id: 's4', siteId: 'site-ke-1', status: 'Void', items: [{ productId: 'prod-1' }] },
            { id: 's5', siteId: 'site-ke-1', status: 'Refunded', items: [{ productId: 'prod-1' }] },
            { id: 's6', siteId: 'site-ke-2', status: 'Pending', items: [{ productId: 'prod-1' }] }
        ] as unknown as SaleRecord[];

        expect(countPendingSalesForProduct(sales, 'prod-1', 'site-ke-1')).toBe(1);
    });

    it('stamps country_code and valid priority when building a REPLENISH job', () => {
        const job = buildReplenishJob(
            makeProduct(),
            { id: 'site-ke-1', country: 'KE' },
            'ET',
            25,
            'High',
            0
        );

        expect(job.countryCode).toBe('KE');
        expect(job.country_code).toBe('KE');
        expect(job.priority).toBe('High');
        expect(job.siteId).toBe('site-ke-1');
        expect(job.lineItems?.[0]?.expectedQty).toBe(25);
    });
});
