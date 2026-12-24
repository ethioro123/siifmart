import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executePricingRules, calculateDemandMultiplier } from '../../utils/pricing';
import {
  calculateProductProfit,
  calculateBreakEven,
  calculateOptimalPrice,
} from '../../utils/pricingAnalytics';
import {
  validateMarkdownProduct,
  calculateMarkdownGlidePath,
  localDateInput,
} from '../../utils/markdownGlidePath';
import { merchandisingCampaignsService } from '../../services/merchandising-campaigns.service';
import type { Product, PricingRule, SaleRecord } from '../../types';
import type { ProductSalesMetrics } from '../../utils/merchandisingAnalytics';

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}));

const baseProduct = (overrides: Partial<Product> = {}): Product =>
  ({
    id: 'prod-1',
    siteId: 'site-1',
    name: 'Ethiopian Roast Coffee 500g',
    sku: 'ET-COF-500',
    category: 'Beverages',
    price: 200,
    costPrice: 120,
    stock: 40,
    status: 'active',
    ...overrides,
  }) as Product;

function computePsychPrice(current: number, target: '5' | '0'): number {
  const rounded = Math.round(current);
  return target === '0'
    ? rounded % 10 === 0
      ? rounded
      : Math.floor(rounded / 10) * 10
    : rounded % 10 === 5
      ? rounded
      : rounded % 10 > 5
        ? Math.floor(rounded / 10) * 10 + 5
        : Math.floor((rounded - 10) / 10) * 10 + 5;
}

describe('Merchandising business-logic regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Psychological pricing & salePrice consistency', () => {
    it('keeps prices already ending in 0 or 5 and never raises low prices', () => {
      expect(computePsychPrice(100, '0')).toBe(100);
      expect(computePsychPrice(107, '0')).toBe(100);
      expect(computePsychPrice(9, '0')).toBe(0);

      expect(computePsychPrice(105, '5')).toBe(105);
      expect(computePsychPrice(108, '5')).toBe(105);
      expect(computePsychPrice(103, '5')).toBe(95);
      expect(computePsychPrice(3, '5')).toBeLessThanOrEqual(0);
    });
  });

  describe('Low-velocity markdown glide path alignment', () => {
    it('uses unitsSold30d / 30 when dailyRunRate rounds to 0', () => {
      const product = baseProduct({ price: 300, costPrice: 200, stock: 20 });
      const slowMetrics: ProductSalesMetrics = {
        productId: product.id,
        unitsSold7d: 2,
        unitsSold30d: 12,
        revenue30d: 3600,
        dailyRunRate: 0, // Math.round(12 / 30) === 0
        daysOfSupply: 50,
        effectiveVelocity: 'Medium',
        hasOrderHistory: true,
        stockoutRisk: false,
        needsMarkdown: false,
      };
      const validation = validateMarkdownProduct(product, slowMetrics);
      expect(validation.isValid).toBe(true);
      expect(validation.hasZeroVelocity).toBe(false);

      const now = new Date(2026, 9, 28, 12);
      const plan = calculateMarkdownGlidePath({
        product,
        metrics: slowMetrics,
        targetExitDate: '2026-11-27', // 30 days
        now,
      });
      expect(plan).not.toBeNull();
      expect(plan!.totalProjectedSales).toBe(12);
    });
  });

  describe('executePricingRules and demand multiplier guards', () => {
    it('updates product.price on Increase Price % and clears stale salePrice', () => {
      const product = baseProduct({ price: 100, costPrice: 60, isOnSale: true, salePrice: 95 });
      const rule: PricingRule = {
        id: 'r-inc',
        name: 'Increase 10%',
        targetCategory: 'Beverages',
        condition: 'Stock > X',
        threshold: 5,
        action: 'Increase Price %',
        value: 10,
        isActive: true,
      };
      const [updated] = executePricingRules([product], [rule], []);
      expect(updated.price).toBe(110);
      expect(updated.isOnSale).toBe(true); // 95 < 110 remains valid

      const [updatedLarge] = executePricingRules(
        [baseProduct({ price: 100, costPrice: 60, isOnSale: true, salePrice: 115 })],
        [rule],
        []
      );
      expect(updatedLarge.price).toBe(110);
      expect(updatedLarge.isOnSale).toBe(false);
      expect(updatedLarge.salePrice).toBeUndefined();
    });

    it('enforces cost floor on Decrease Price % and updates price on Set to Cost + Margin', () => {
      const product = baseProduct({ price: 200, costPrice: 150 });
      const decRule: PricingRule = {
        id: 'r-dec',
        name: 'Clearance 50%',
        targetCategory: 'All',
        condition: 'Stock > X',
        threshold: 1,
        action: 'Decrease Price %',
        value: 50,
        isActive: true,
      };
      const [discounted] = executePricingRules([product], [decRule], []);
      expect(discounted.salePrice).toBe(150);
      expect(discounted.isOnSale).toBe(true);

      const marginRule: PricingRule = {
        id: 'r-mgn',
        name: 'Set 25% Margin',
        targetCategory: 'All',
        condition: 'Stock > X',
        threshold: 1,
        action: 'Set to Cost + Margin',
        value: 25,
        isActive: true,
      };
      const [repriced] = executePricingRules([product], [marginRule], []);
      expect(repriced.price).toBe(200);
    });

    it('ignores already-expired products for Expiry < X Days rules', () => {
      const yesterday = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
      const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      const expired = baseProduct({ id: 'exp', expiryDate: yesterday, price: 200, costPrice: 100 });
      const expiringSoon = baseProduct({ id: 'soon', expiryDate: tomorrow, price: 200, costPrice: 100 });
      const rule: PricingRule = {
        id: 'r-exp',
        name: 'Expiry Markdown',
        targetCategory: 'All',
        condition: 'Expiry < X Days',
        threshold: 7,
        action: 'Decrease Price %',
        value: 20,
        isActive: true,
      };
      const [outExpired, outSoon] = executePricingRules([expired, expiringSoon], [rule], []);
      expect(outExpired.isOnSale).toBeFalsy();
      expect(outSoon.isOnSale).toBe(true);
      expect(outSoon.salePrice).toBe(160);
    });

    it('excludes non-Completed and cross-site sales in Sales < X and demand multiplier', () => {
      const product = baseProduct({ id: 'p-1', siteId: 'site-1', price: 200, costPrice: 100 });
      const sales: SaleRecord[] = [
        {
          id: 's-refunded',
          siteId: 'site-1',
          status: 'Refunded',
          date: new Date().toISOString(),
          items: [{ id: 'p-1', quantity: 60, price: 200 }],
        } as unknown as SaleRecord,
        {
          id: 's-other-site',
          siteId: 'site-2',
          status: 'Completed',
          date: new Date().toISOString(),
          items: [{ id: 'p-1', quantity: 60, price: 200 }],
        } as unknown as SaleRecord,
      ];
      expect(calculateDemandMultiplier(product, sales)).toBe(0.85);

      const rule: PricingRule = {
        id: 'r-sales',
        name: 'Slow Mover',
        targetCategory: 'All',
        condition: 'Sales < X',
        threshold: 5,
        action: 'Decrease Price %',
        value: 10,
        isActive: true,
      };
      const [out] = executePricingRules([product], [rule], sales);
      expect(out.isOnSale).toBe(true);
      expect(out.salePrice).toBe(180);
    });
  });

  describe('pricingAnalytics no fabricated 60% cost & elasticity guard', () => {
    it('does not fabricate cost when costPrice is missing', () => {
      const noCost = baseProduct({ costPrice: undefined, price: 200 });
      const sale = {
        id: 's-1',
        siteId: 'site-1',
        status: 'Completed',
        date: new Date().toISOString(),
        items: [{ id: noCost.id, quantity: 5, price: 200 }],
      } as unknown as SaleRecord;

      expect(calculateProductProfit(noCost, [sale])).toEqual({
        unitProfit: 0,
        totalProfit: 0,
        margin: 0,
      });
      expect(calculateBreakEven(noCost, 1000, [sale])).toEqual({
        breakEvenUnits: 0,
        breakEvenRevenue: 0,
        currentUnits: 5,
        unitsToBreakEven: 0,
      });
      expect(calculateOptimalPrice(noCost, [sale])).toEqual({
        currentPrice: 200,
        optimalPrice: 200,
        expectedRevenue: 1000,
        expectedProfit: 0,
        priceElasticity: -1.5,
      });
    });

    it('guards inelastic elasticity (>= -1) and enforces 15% margin floor', () => {
      const product = baseProduct({ price: 100, costPrice: 90 });
      const opt = calculateOptimalPrice(product, [], -0.5);
      expect(opt.optimalPrice).toBeGreaterThanOrEqual(Math.ceil(90 / 0.85));
      expect(Number.isInteger(opt.optimalPrice)).toBe(true);
      expect(Number.isFinite(opt.optimalPrice)).toBe(true);
    });
  });

  describe('Campaign expiry calendar-day validation', () => {
    it('rejects today as a campaign expiry date in local calendar time', async () => {
      const today = localDateInput(new Date());
      await expect(
        merchandisingCampaignsService.create({
          code: 'TODAY10',
          type: 'PERCENTAGE',
          value: 10,
          expiryDate: today,
        })
      ).rejects.toThrow(/Expiry date must be in the future/);
    });
  });
});
