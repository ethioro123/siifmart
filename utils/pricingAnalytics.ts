/**
 * Smart Pricing Engine & Financial Utilities - Profit and Analytics Helpers
 */

import { Product, PricingRule, SaleRecord, ExpenseRecord } from '../types';

// ============================================================================
// PROFIT ANALYSIS
// ============================================================================

export interface ProfitAnalysis {
    revenue: number;
    cogs: number; // Cost of Goods Sold
    grossProfit: number;
    grossMargin: number; // Percentage
    netProfit: number;
    netMargin: number; // Percentage
}

/**
 * Calculate profit metrics for a period
 */
export function calculateProfitAnalysis(
    sales: SaleRecord[],
    expenses: ExpenseRecord[],
    products: Product[]
): ProfitAnalysis {
    // Calculate revenue
    const revenue = sales.reduce((sum, sale) => sum + sale.total, 0);

    // Calculate COGS (Cost of Goods Sold)
    let cogs = 0;
    for (const sale of sales) {
        for (const item of sale.items) {
            const product = products.find(p => p.id === item.id);
            const costPrice = product?.costPrice || product?.price || 0;
            cogs += costPrice * item.quantity;
        }
    }

    // Calculate gross profit
    const grossProfit = revenue - cogs;
    const grossMargin = revenue > 0 ? (grossProfit / revenue) * 100 : 0;

    // Calculate total recognized operating expenses (Approved & Paid only)
    const totalExpenses = expenses
        .filter(exp => exp.status === 'Approved' || exp.status === 'Paid')
        .reduce((sum, exp) => sum + exp.amount, 0);

    // Calculate net profit
    const netProfit = grossProfit - totalExpenses;
    const netMargin = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    return {
        revenue: Math.round(revenue * 100) / 100,
        cogs: Math.round(cogs * 100) / 100,
        grossProfit: Math.round(grossProfit * 100) / 100,
        grossMargin: Math.round(grossMargin * 100) / 100,
        netProfit: Math.round(netProfit * 100) / 100,
        netMargin: Math.round(netMargin * 100) / 100
    };
}

/**
 * Calculate profit per product
 */
export function calculateProductProfit(
    product: Product,
    sales: SaleRecord[]
): { unitProfit: number; totalProfit: number; margin: number } {
    if (!product.costPrice || product.costPrice <= 0 || !product.price || product.price <= 0) {
        return { unitProfit: 0, totalProfit: 0, margin: 0 };
    }
    const costPrice = product.costPrice;
    const unitProfit = product.price - costPrice;
    const margin = (unitProfit / product.price) * 100;

    // Calculate total profit from sales
    const totalSold = sales.reduce((sum, sale) => {
        const item = sale.items.find(i => i.id === product.id);
        return sum + (item?.quantity || 0);
    }, 0);

    const totalProfit = unitProfit * totalSold;

    return {
        unitProfit: Math.round(unitProfit),
        totalProfit: Math.round(totalProfit),
        margin: Math.round(margin)
    };
}

// ============================================================================
// BREAK-EVEN ANALYSIS
// ============================================================================

export interface BreakEvenAnalysis {
    breakEvenUnits: number;
    breakEvenRevenue: number;
    currentUnits: number;
    unitsToBreakEven: number;
}

/**
 * Calculate break-even point
 */
export function calculateBreakEven(
    product: Product,
    fixedCosts: number,
    sales: SaleRecord[]
): BreakEvenAnalysis {
    // Current units sold
    const currentUnits = sales.reduce((sum, sale) => {
        const item = sale.items.find(i => i.id === product.id);
        return sum + (item?.quantity || 0);
    }, 0);

    if (!product.costPrice || product.costPrice <= 0 || !product.price || product.price <= 0) {
        return {
            breakEvenUnits: 0,
            breakEvenRevenue: 0,
            currentUnits,
            unitsToBreakEven: 0
        };
    }

    const sellingPrice = product.price;
    const variableCost = product.costPrice;
    const contributionMargin = sellingPrice - variableCost;

    // Break-even units = Fixed Costs / Contribution Margin
    const breakEvenUnits = contributionMargin > 0
        ? Math.ceil(fixedCosts / contributionMargin)
        : 0;

    const breakEvenRevenue = breakEvenUnits * sellingPrice;
    const unitsToBreakEven = Math.max(0, breakEvenUnits - currentUnits);

    return {
        breakEvenUnits,
        breakEvenRevenue: Math.round(breakEvenRevenue),
        currentUnits,
        unitsToBreakEven
    };
}

// ============================================================================
// MULTI-CURRENCY SUPPORT
// ============================================================================

export interface ExchangeRate {
    from: string;
    to: string;
    rate: number;
    lastUpdated: Date;
}

/**
 * Convert amount between currencies
 */
export function convertCurrency(
    amount: number,
    fromCurrency: string,
    toCurrency: string,
    exchangeRates: ExchangeRate[]
): number {
    const normalizedFrom = fromCurrency.trim().toUpperCase();
    const normalizedTo = toCurrency.trim().toUpperCase();

    if (
        (normalizedFrom === 'ETB' && normalizedTo === 'KES') ||
        (normalizedFrom === 'KES' && normalizedTo === 'ETB')
    ) {
        throw new Error('Cross-border currency conversion between ETB and KES is prohibited (Country Sovereignty Policy).');
    }

    if (normalizedFrom === normalizedTo) return amount;

    // Find exchange rate
    const rate = exchangeRates.find(r =>
        r.from === fromCurrency && r.to === toCurrency
    );

    if (!rate) {
        // Try reverse rate
        const reverseRate = exchangeRates.find(r =>
            r.from === toCurrency && r.to === fromCurrency
        );

        if (reverseRate) {
            return Math.round((amount / reverseRate.rate) * 100) / 100;
        }

        throw new Error(`Exchange rate not found for ${fromCurrency} to ${toCurrency}`);
    }

    return Math.round((amount * rate.rate) * 100) / 100;
}

/**
 * Get current exchange rates (mock - in production, fetch from API)
 */
export function getCurrentExchangeRates(): ExchangeRate[] {
    return [
        { from: 'USD', to: 'ETB', rate: 55.5, lastUpdated: new Date() },
        { from: 'USD', to: 'KES', rate: 130.0, lastUpdated: new Date() },
        { from: 'EUR', to: 'ETB', rate: 60.2, lastUpdated: new Date() },
        { from: 'EUR', to: 'KES', rate: 141.0, lastUpdated: new Date() },
    ];
}

// ============================================================================
// PRICING OPTIMIZATION
// ============================================================================

export interface PriceOptimization {
    currentPrice: number;
    optimalPrice: number;
    expectedRevenue: number;
    expectedProfit: number;
    priceElasticity: number;
}

/**
 * Calculate optimal price point
 * Uses price elasticity of demand
 */
export function calculateOptimalPrice(
    product: Product,
    sales: SaleRecord[],
    priceElasticity: number = -1.5 // Typical elasticity
): PriceOptimization {
    const currentPrice = product.price;

    // Calculate current demand
    const currentDemand = sales.reduce((sum, sale) => {
        const item = sale.items.find(i => i.id === product.id);
        return sum + (item?.quantity || 0);
    }, 0);

    if (!product.costPrice || product.costPrice <= 0 || !currentPrice || currentPrice <= 0) {
        return {
            currentPrice: Math.round(currentPrice || 0),
            optimalPrice: Math.round(currentPrice || 0),
            expectedRevenue: Math.round((currentPrice || 0) * currentDemand),
            expectedProfit: 0,
            priceElasticity
        };
    }

    const costPrice = product.costPrice;
    const minMarginPrice = Math.ceil(costPrice / 0.85);

    // Optimal price = Cost / (1 + 1/elasticity) when demand is elastic (elasticity < -1)
    const rawOptimalPrice = Number.isFinite(priceElasticity) && priceElasticity < -1
        ? costPrice / (1 + 1 / priceElasticity)
        : Math.max(Math.round(currentPrice), minMarginPrice);
    const optimalPrice = Math.max(minMarginPrice, Math.round(rawOptimalPrice));

    // Estimate new demand at optimal price (guard against negative demand)
    const priceChange = (optimalPrice - currentPrice) / currentPrice;
    const demandChange = Number.isFinite(priceElasticity) ? priceElasticity * priceChange : 0;
    const newDemand = Math.max(0, currentDemand * (1 + demandChange));

    // Calculate expected revenue and profit
    const expectedRevenue = optimalPrice * newDemand;
    const expectedProfit = (optimalPrice - costPrice) * newDemand;

    return {
        currentPrice: Math.round(currentPrice),
        optimalPrice,
        expectedRevenue: Math.round(expectedRevenue),
        expectedProfit: Math.round(expectedProfit),
        priceElasticity
    };
}

// ============================================================================
// BUNDLE PRICING
// ============================================================================

export interface Bundle {
    id: string;
    name: string;
    productIds: string[];
    bundlePrice: number;
    discount: number; // Percentage
}

/**
 * Calculate bundle price with discount
 */
export function calculateBundlePrice(
    products: Product[],
    discountPercentage: number
): number {
    const totalPrice = products.reduce((sum, p) => sum + p.price, 0);
    const bundlePrice = totalPrice * (1 - discountPercentage / 100);
    return Math.round(bundlePrice);
}

/**
 * Suggest product bundles based on purchase patterns
 */
export function suggestBundles(
    sales: SaleRecord[],
    minSupport: number = 0.1 // 10% of transactions
): { products: string[]; frequency: number }[] {
    const itemSets: Map<string, number> = new Map();

    // Find frequently bought together items
    for (const sale of sales) {
        const itemIds = sale.items.map(i => i.id).sort();

        // Generate all pairs
        for (let i = 0; i < itemIds.length; i++) {
            for (let j = i + 1; j < itemIds.length; j++) {
                const key = `${itemIds[i]},${itemIds[j]}`;
                itemSets.set(key, (itemSets.get(key) || 0) + 1);
            }
        }
    }

    // Filter by minimum support
    const minTransactions = sales.length * minSupport;
    const bundles: { products: string[]; frequency: number }[] = [];

    for (const [key, count] of itemSets.entries()) {
        if (count >= minTransactions) {
            bundles.push({
                products: key.split(','),
                frequency: count
            });
        }
    }

    // Sort by frequency
    return bundles.sort((a, b) => b.frequency - a.frequency);
}

// ============================================================================
// TAX CALCULATIONS
// ============================================================================

export interface TaxCalculation {
    subtotal: number;
    taxAmount: number;
    total: number;
    taxRate: number;
}

/**
 * Calculate tax for a sale
 */
export function calculateTax(
    subtotal: number,
    taxRate: number,
    taxExemptItems: number = 0
): TaxCalculation {
    const taxableAmount = subtotal - taxExemptItems;
    const taxAmount = taxableAmount * (taxRate / 100);
    const total = subtotal + taxAmount;

    return {
        subtotal: Math.round(subtotal * 100) / 100,
        taxAmount: Math.round(taxAmount * 100) / 100,
        total: Math.round(total * 100) / 100,
        taxRate
    };
}

/**
 * Calculate tax by jurisdiction (for multi-location)
 */
export function calculateTaxByJurisdiction(
    subtotal: number,
    jurisdiction: string
): TaxCalculation {
    // Tax rates by jurisdiction (example)
    const taxRates: Record<string, number> = {
        'ETB': 15,    // Ethiopia VAT
        'KES': 16,    // Kenya VAT
        'UGX': 18,    // Uganda VAT
        'TZS': 18,    // Tanzania VAT
        'USD': 0,     // Export (no tax)
    };

    const taxRate = taxRates[jurisdiction] || 15;
    return calculateTax(subtotal, taxRate);
}
