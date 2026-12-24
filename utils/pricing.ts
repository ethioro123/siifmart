/**
 * Smart Pricing Engine & Financial Utilities
 * Automated pricing, profit analysis, multi-currency
 */

import { Product, PricingRule, SaleRecord } from '../types';

// Re-export analytics, helpers, and types from separate file
export * from './pricingAnalytics';

// ============================================================================
// AUTOMATED PRICING ENGINE
// ============================================================================

/**
 * Execute all active pricing rules and return updated products
 */
export function executePricingRules(
    products: Product[],
    rules: PricingRule[],
    sales: SaleRecord[]
): Product[] {
    const updatedProducts = [...products];

    for (const rule of rules) {
        if (!rule.isActive) continue;

        for (let i = 0; i < updatedProducts.length; i++) {
            const product = updatedProducts[i];

            // Check if rule applies to this product's category
            if (product.category !== rule.targetCategory && rule.targetCategory !== 'All') continue;

            // Evaluate condition
            const shouldApply = evaluateCondition(product, rule, sales);

            if (shouldApply) {
                updatedProducts[i] = applyPricingAction(product, rule);
            }
        }
    }

    return updatedProducts;
}

function evaluateCondition(
    product: Product,
    rule: PricingRule,
    sales: SaleRecord[]
): boolean {
    switch (rule.condition) {
        case 'Stock > X':
            return product.stock > rule.threshold;

        case 'Expiry < X Days':
            if (!product.expiryDate) return false;
            const daysUntilExpiry = Math.floor(
                (new Date(product.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
            );
            return daysUntilExpiry >= 0 && daysUntilExpiry <= rule.threshold;

        case 'Sales < X':
            const last30Days = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
            let unitsSold = 0;
            for (const s of sales) {
                if (s.status && s.status !== 'Completed') continue;
                if (product.siteId && s.siteId && s.siteId !== product.siteId) continue;
                const legacySale = s as SaleRecord & { created_at?: string };
                const sDate = new Date(s.date || legacySale.created_at || 0);
                if (sDate >= last30Days && Array.isArray(s.items)) {
                    for (const item of s.items) {
                        const itemFields = item as { id?: string; productId?: string; sku?: string; quantity?: number };
                        if (itemFields.id === product.id || itemFields.productId === product.id || (product.sku && itemFields.sku === product.sku)) {
                            unitsSold += itemFields.quantity || 0;
                        }
                    }
                }
            }
            return unitsSold < rule.threshold;

        default:
            return false;
    }
}

function applyPricingAction(product: Product, rule: PricingRule): Product {
    switch (rule.action) {
        case 'Decrease Price %': {
            const costFloor = product.costPrice && product.costPrice > 0 ? Math.round(product.costPrice) : 1;
            const newPrice = Math.max(costFloor, Math.round(product.price * (1 - rule.value / 100)));
            return {
                ...product,
                salePrice: newPrice < product.price ? newPrice : undefined,
                isOnSale: newPrice < product.price
            };
        }

        case 'Increase Price %': {
            const newPrice = Math.max(1, Math.round(product.price * (1 + rule.value / 100)));
            const clearsSale = Boolean(product.isOnSale && product.salePrice && product.salePrice >= newPrice);
            return {
                ...product,
                price: newPrice,
                ...(clearsSale ? { salePrice: undefined, isOnSale: false } : {})
            };
        }

        case 'Set to Cost + Margin': {
            if (!product.costPrice || product.costPrice <= 0 || rule.value <= 0 || rule.value >= 100) {
                return product;
            }
            // Gross margin on selling price: Price = Cost / (1 - Margin %)
            const targetMargin = Math.min(90, Math.max(5, rule.value));
            const newPrice = Math.max(1, Math.round(product.costPrice / (1 - targetMargin / 100)));
            const clearsSale = Boolean(product.isOnSale && product.salePrice && product.salePrice >= newPrice);
            return {
                ...product,
                price: newPrice,
                ...(clearsSale ? { salePrice: undefined, isOnSale: false } : {})
            };
        }
    }

    return product;
}

// ============================================================================
// DYNAMIC PRICING
// ============================================================================

export interface DynamicPricingFactors {
    demandMultiplier: number; // 0.8 - 1.5
    competitorMultiplier: number; // 0.9 - 1.1
    inventoryMultiplier: number; // 0.7 - 1.2
    timeMultiplier: number; // 0.8 - 1.3
}

/**
 * Calculate dynamic price based on multiple factors
 */
export function calculateDynamicPrice(
    product: Product,
    factors: DynamicPricingFactors
): number {
    const basePrice = product.costPrice || product.price;

    // Apply all multipliers
    const dynamicPrice = basePrice *
        factors.demandMultiplier *
        factors.competitorMultiplier *
        factors.inventoryMultiplier *
        factors.timeMultiplier;

    // Ensure minimum margin
    const minPrice = basePrice * 1.1; // At least 10% margin
    const maxPrice = basePrice * 3; // Maximum 300% markup

    // Merchandising Whole-Number Rule: Must strictly be integer
    return Math.round(Math.max(minPrice, Math.min(maxPrice, dynamicPrice)));
}

/**
 * Calculate demand multiplier based on sales velocity
 */
export function calculateDemandMultiplier(
    product: Product,
    sales: SaleRecord[]
): number {
    const last7Days = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recentSales = sales.filter(s =>
        (!s.status || s.status === 'Completed') &&
        (!product.siteId || !s.siteId || s.siteId === product.siteId) &&
        new Date(s.date) >= last7Days &&
        s.items.some(i => i.id === product.id)
    );

    const totalSold = recentSales.reduce((sum, sale) => {
        const item = sale.items.find(i => i.id === product.id);
        return sum + (item?.quantity || 0);
    }, 0);

    // High demand: increase price
    if (totalSold > 50) return 1.3;
    if (totalSold > 20) return 1.15;
    if (totalSold > 10) return 1.05;

    // Low demand: decrease price
    if (totalSold < 2) return 0.85;
    if (totalSold < 5) return 0.95;

    return 1.0;
}

/**
 * Calculate competitor multiplier
 */
export function calculateCompetitorMultiplier(product: Product): number {
    if (!product.competitorPrice) return 1.0;

    const priceDiff = product.price - product.competitorPrice;
    const percentDiff = (priceDiff / product.competitorPrice) * 100;

    // If we're more expensive, decrease price
    if (percentDiff > 10) return 0.95;
    if (percentDiff > 5) return 0.98;

    // If we're cheaper, we can increase price
    if (percentDiff < -10) return 1.05;
    if (percentDiff < -5) return 1.02;

    return 1.0;
}

/**
 * Calculate inventory multiplier
 */
export function calculateInventoryMultiplier(product: Product): number {
    const stockLevel = product.stock;

    // Overstocked: decrease price to move inventory
    if (stockLevel > 100) return 0.85;
    if (stockLevel > 50) return 0.95;

    // Low stock: increase price
    if (stockLevel < 5) return 1.2;
    if (stockLevel < 10) return 1.1;

    return 1.0;
}

/**
 * Calculate time-based multiplier (happy hour, etc.)
 */
export function calculateTimeMultiplier(hour: number, dayOfWeek: number): number {
    // Weekend premium (Saturday = 6, Sunday = 0)
    if (dayOfWeek === 0 || dayOfWeek === 6) {
        return 1.05;
    }

    // Happy hour discount (14:00 - 16:00)
    if (hour >= 14 && hour < 16) {
        return 0.9;
    }

    // Peak hours premium (18:00 - 20:00)
    if (hour >= 18 && hour < 20) {
        return 1.1;
    }

    return 1.0;
}

