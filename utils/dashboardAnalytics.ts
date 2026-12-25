import type { RegionalOperatingSummaryRow } from '../hooks/useRegionalOperatingSummary';
import type { Region } from '../types';

export const OVERRIDE_BREACH_THRESHOLD_PCT = 3;

export type OperatingRiskLevel = 'healthy' | 'watch' | 'attention';

export interface OperatingSummaryRollup {
    todaySales: number;
    todaySalesCount: number;
    avgBasket: number;
    monthlySales: number;
    monthlyPoSpend: number;
    monthlyBudget: number;
    budgetUtilizationPct: number | null;
    staffCount: number;
    openRegisters: number;
    pendingPoCount: number;
    escalatedPoCount: number;
    varianceShiftCount: number;
    overrides24h: number;
    sales24h: number;
    overrideRatePct: number;
    pendingPicks: number;
    inProgressPacks: number;
    pendingReceives: number;
    totalBacklog: number;
    inventoryValue: number;
    optimalStock: number;
    lowStock: number;
    outOfStock: number;
    totalSkus: number;
    stockHealthPct: number | null;
    riskLevel: OperatingRiskLevel;
}

const num = (value: unknown): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

export function summarizeOperatingRows(
    rows: ReadonlyArray<Partial<RegionalOperatingSummaryRow>>,
    regions?: ReadonlyArray<Pick<Region, 'monthly_procurement_budget'>>
): OperatingSummaryRollup {
    let todaySales = 0;
    let todaySalesCount = 0;
    let monthlySales = 0;
    let monthlyPoSpend = 0;
    let staffCount = 0;
    let openRegisters = 0;
    let pendingPoCount = 0;
    let escalatedPoCount = 0;
    let varianceShiftCount = 0;
    let overrides24h = 0;
    let sales24h = 0;
    let pendingPicks = 0;
    let inProgressPacks = 0;
    let pendingReceives = 0;
    let inventoryValue = 0;
    let optimalStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    let totalSkus = 0;

    for (const row of rows) {
        todaySales += num(row.today_sales_total);
        todaySalesCount += num(row.today_sales_count);
        monthlySales += num(row.monthly_sales_total);
        monthlyPoSpend += num(row.monthly_po_spend);
        staffCount += num(row.staff_count);
        openRegisters += num(row.open_register_count);
        pendingPoCount += num(row.pending_po_count);
        escalatedPoCount += num(row.escalated_po_count);
        varianceShiftCount += num(row.variance_shift_count);
        overrides24h += num(row.overrides_24h);
        sales24h += num(row.sales_24h);
        pendingPicks += num(row.pending_picks);
        inProgressPacks += num(row.in_progress_packs);
        pendingReceives += num(row.pending_receives);
        inventoryValue += num(row.inventory_value);
        optimalStock += num(row.optimal_stock_count);
        lowStock += num(row.low_stock_count);
        outOfStock += num(row.out_of_stock_count);
        totalSkus += num(row.total_skus);
    }

    const monthlyBudget = (regions || []).reduce(
        (sum, region) => sum + Math.max(0, num(region.monthly_procurement_budget)),
        0
    );

    const avgBasket = todaySalesCount > 0 ? Math.round(todaySales / todaySalesCount) : 0;
    const budgetUtilizationPct = monthlyBudget > 0
        ? Math.round((monthlyPoSpend / monthlyBudget) * 100)
        : null;
    const overrideRatePct = sales24h > 0
        ? Number(((overrides24h / sales24h) * 100).toFixed(1))
        : 0;
    const totalBacklog = pendingPicks + inProgressPacks + pendingReceives;
    const denominatorSkus = totalSkus > 0 ? totalSkus : optimalStock + lowStock + outOfStock;
    const stockHealthPct = denominatorSkus > 0
        ? Math.round((optimalStock / denominatorSkus) * 100)
        : null;

    let riskLevel: OperatingRiskLevel = 'healthy';
    if (
        varianceShiftCount > 0 ||
        escalatedPoCount > 0 ||
        outOfStock > 0 ||
        (sales24h > 0 && overrideRatePct >= OVERRIDE_BREACH_THRESHOLD_PCT) ||
        (budgetUtilizationPct !== null && budgetUtilizationPct > 100)
    ) {
        riskLevel = 'attention';
    } else if (
        lowStock > 0 ||
        pendingPoCount > 0 ||
        totalBacklog > 0 ||
        (budgetUtilizationPct !== null && budgetUtilizationPct >= 85)
    ) {
        riskLevel = 'watch';
    }

    return {
        todaySales,
        todaySalesCount,
        avgBasket,
        monthlySales,
        monthlyPoSpend,
        monthlyBudget,
        budgetUtilizationPct,
        staffCount,
        openRegisters,
        pendingPoCount,
        escalatedPoCount,
        varianceShiftCount,
        overrides24h,
        sales24h,
        overrideRatePct,
        pendingPicks,
        inProgressPacks,
        pendingReceives,
        totalBacklog,
        inventoryValue,
        optimalStock,
        lowStock,
        outOfStock,
        totalSkus: denominatorSkus,
        stockHealthPct,
        riskLevel,
    };
}

export interface DailySalesPoint {
    dateKey: string;
    label: string;
    revenue: number;
    transactions: number;
}

export interface DailySalesTrendSummary {
    points: DailySalesPoint[];
    totalRevenue: number;
    totalTransactions: number;
    averageDailyRevenue: number;
    peakDay: DailySalesPoint | null;
}

export interface TrendSaleInput {
    date?: string;
    created_at?: string;
    total?: number;
    status?: string;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortUtcDate(dateKey: string): string {
    const [, monthStr, dayStr] = dateKey.split('-');
    const monthIndex = Number(monthStr) - 1;
    const dayNum = Number(dayStr);
    if (monthIndex < 0 || monthIndex > 11 || !Number.isFinite(dayNum)) return dateKey;
    return `${MONTH_SHORT[monthIndex]} ${dayNum}`;
}

export function buildDailySalesTrend(
    sales: ReadonlyArray<TrendSaleInput>,
    maxPoints = 30
): DailySalesTrendSummary {
    const buckets = new Map<string, { revenue: number; transactions: number }>();

    for (const sale of sales) {
        const status = (sale.status || '').toLowerCase();
        if (status === 'void' || status === 'voided' || status === 'cancelled' || status === 'refunded') continue;

        const rawDate = sale.date || sale.created_at;
        if (!rawDate) continue;
        const parsed = new Date(rawDate);
        if (Number.isNaN(parsed.getTime())) continue;

        const dateKey = parsed.toISOString().slice(0, 10);
        const existing = buckets.get(dateKey) || { revenue: 0, transactions: 0 };
        existing.revenue += num(sale.total);
        existing.transactions += 1;
        buckets.set(dateKey, existing);
    }

    const sortedKeys = Array.from(buckets.keys()).sort();
    const trimmedKeys = maxPoints > 0 && sortedKeys.length > maxPoints
        ? sortedKeys.slice(sortedKeys.length - maxPoints)
        : sortedKeys;

    const points: DailySalesPoint[] = trimmedKeys.map(dateKey => {
        const bucket = buckets.get(dateKey)!;
        return {
            dateKey,
            label: formatShortUtcDate(dateKey),
            revenue: Math.round(bucket.revenue),
            transactions: bucket.transactions,
        };
    });

    let totalRevenue = 0;
    let totalTransactions = 0;
    let peakDay: DailySalesPoint | null = null;

    for (const point of points) {
        totalRevenue += point.revenue;
        totalTransactions += point.transactions;
        if (!peakDay || point.revenue > peakDay.revenue) {
            peakDay = point;
        }
    }

    const averageDailyRevenue = points.length > 0 ? Math.round(totalRevenue / points.length) : 0;

    return {
        points,
        totalRevenue,
        totalTransactions,
        averageDailyRevenue,
        peakDay,
    };
}
