import { describe, it, expect } from 'vitest';
import {
    convertCurrency,
    getCurrentExchangeRates,
    calculateOptimalPrice,
    calculateBundlePrice,
} from '../../utils/pricingAnalytics';
import type { Product } from '../../types';

describe('Multi-Country Currency Sovereignty & Whole-Number Merchandising (Item 7)', () => {
    it('omits any ETB <-> KES cross-border pair from default exchange rates', () => {
        const rates = getCurrentExchangeRates();
        const crossBorderPair = rates.find(
            (r) =>
                (r.from === 'ETB' && r.to === 'KES') ||
                (r.from === 'KES' && r.to === 'ETB')
        );
        expect(crossBorderPair).toBeUndefined();
    });

    it('rejects any attempt to convert currency between ETB and KES', () => {
        const forgedRates = [
            ...getCurrentExchangeRates(),
            { from: 'ETB', to: 'KES', rate: 2.34, lastUpdated: new Date() },
            { from: 'KES', to: 'ETB', rate: 0.43, lastUpdated: new Date() },
        ];

        expect(() => convertCurrency(1000, 'ETB', 'KES', forgedRates)).toThrow(
            'Cross-border currency conversion between ETB and KES is prohibited'
        );
        expect(() => convertCurrency(1000, 'kes', 'etb', forgedRates)).toThrow(
            'Cross-border currency conversion between ETB and KES is prohibited'
        );

        // Non-cross-border USD -> ETB / USD -> KES conversions remain supported
        expect(convertCurrency(10, 'USD', 'ETB', forgedRates)).toBe(555);
        expect(convertCurrency(10, 'USD', 'KES', forgedRates)).toBe(1300);
    });

    it('rounds optimal price, expected revenue/profit, and bundle prices to whole integers', () => {
        const coffee = {
            id: 'p-coffee',
            name: 'Ethiopian Roast Coffee',
            price: 353,
            costPrice: 211,
            stock: 40,
            sku: 'ETBV001',
            siteId: 's1',
            category: 'Beverages',
            status: 'active',
        } as Product;

        const sugar = {
            id: 'p-oil',
            name: 'Refined Cooking Oil 1L',
            price: 249,
            costPrice: 180,
            stock: 30,
            sku: 'ETGR002',
            siteId: 's1',
            category: 'Oils',
            status: 'active',
        } as Product;

        const opt = calculateOptimalPrice(coffee, []);
        expect(Number.isInteger(opt.currentPrice)).toBe(true);
        expect(Number.isInteger(opt.optimalPrice)).toBe(true);
        expect(Number.isInteger(opt.expectedRevenue)).toBe(true);
        expect(Number.isInteger(opt.expectedProfit)).toBe(true);

        // 353 + 249 = 602; with 13% discount => 523.74 -> rounds to 524
        const bundlePrice = calculateBundlePrice([coffee, sugar], 13);
        expect(bundlePrice).toBe(524);
        expect(Number.isInteger(bundlePrice)).toBe(true);
    });
});
