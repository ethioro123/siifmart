import { describe, expect, it } from 'vitest';
import {
    OVERRIDE_BREACH_THRESHOLD_PCT,
    buildDailySalesTrend,
    summarizeOperatingRows,
} from '../../utils/dashboardAnalytics';

describe('dashboardAnalytics', () => {
    describe('summarizeOperatingRows', () => {
        it('aggregates operating rows, computes stock health, override rate, and budget utilization', () => {
            const rollup = summarizeOperatingRows(
                [
                    {
                        site_id: 's1',
                        today_sales_total: 12000,
                        today_sales_count: 10,
                        monthly_sales_total: 240000,
                        monthly_po_spend: 45000,
                        open_register_count: 2,
                        staff_count: 14,
                        pending_po_count: 2,
                        escalated_po_count: 1,
                        variance_shift_count: 1,
                        pending_picks: 4,
                        in_progress_packs: 3,
                        pending_receives: 2,
                        overrides_24h: 3,
                        sales_24h: 50,
                        inventory_value: 500000,
                        low_stock_count: 10,
                        out_of_stock_count: 5,
                        optimal_stock_count: 85,
                        total_skus: 100,
                    },
                    {
                        site_id: 's2',
                        today_sales_total: 8000,
                        today_sales_count: 10,
                        monthly_sales_total: 160000,
                        monthly_po_spend: 45000,
                        open_register_count: 1,
                        staff_count: 6,
                        pending_po_count: 1,
                        escalated_po_count: 0,
                        variance_shift_count: 0,
                        pending_picks: 1,
                        in_progress_packs: 1,
                        pending_receives: 1,
                        overrides_24h: 0,
                        sales_24h: 10,
                        inventory_value: 300000,
                        low_stock_count: 5,
                        out_of_stock_count: 0,
                        optimal_stock_count: 95,
                        total_skus: 100,
                    },
                ],
                [{ monthly_procurement_budget: 100000 }]
            );

            expect(rollup.todaySales).toBe(20000);
            expect(rollup.todaySalesCount).toBe(20);
            expect(rollup.avgBasket).toBe(1000);
            expect(rollup.monthlySales).toBe(400000);
            expect(rollup.monthlyPoSpend).toBe(90000);
            expect(rollup.monthlyBudget).toBe(100000);
            expect(rollup.budgetUtilizationPct).toBe(90);
            expect(rollup.staffCount).toBe(20);
            expect(rollup.openRegisters).toBe(3);
            expect(rollup.totalBacklog).toBe(12);
            expect(rollup.stockHealthPct).toBe(90);
            expect(rollup.overrideRatePct).toBe(5);
            expect(rollup.riskLevel).toBe('attention');
        });

        it('returns healthy status and null percentages when no SKUs or budgets are configured', () => {
            const rollup = summarizeOperatingRows([
                { site_id: 's1', today_sales_total: 500, staff_count: 4 },
            ]);

            expect(rollup.stockHealthPct).toBeNull();
            expect(rollup.budgetUtilizationPct).toBeNull();
            expect(rollup.overrideRatePct).toBe(0);
            expect(rollup.riskLevel).toBe('healthy');
        });

        it('applies the unified 3% SOP-MGT-020 override breach threshold', () => {
            expect(OVERRIDE_BREACH_THRESHOLD_PCT).toBe(3);

            const breached = summarizeOperatingRows([
                { site_id: 's1', overrides_24h: 1, sales_24h: 30 }, // 3.3%
            ]);
            expect(breached.overrideRatePct).toBe(3.3);
            expect(breached.riskLevel).toBe('attention');

            const clear = summarizeOperatingRows([
                { site_id: 's1', overrides_24h: 1, sales_24h: 40 }, // 2.5%
            ]);
            expect(clear.overrideRatePct).toBe(2.5);
            expect(clear.riskLevel).toBe('healthy');
        });
    });

    describe('buildDailySalesTrend', () => {
        it('groups completed sales chronologically by UTC day and excludes voided or cancelled sales', () => {
            const trend = buildDailySalesTrend([
                { date: '2026-12-12T08:00:00Z', total: 1500, status: 'Completed' },
                { date: '2026-12-10T09:00:00Z', total: 500, status: 'Completed' },
                { date: '2026-12-10T14:00:00Z', total: 700, status: 'Completed' },
                { date: '2026-12-10T16:00:00Z', total: 9999, status: 'Voided' },
                { date: '2026-12-11T10:00:00Z', total: 800, status: 'Cancelled' },
            ]);

            expect(trend.points).toHaveLength(2);
            expect(trend.points[0]).toMatchObject({ dateKey: '2026-12-10', label: 'Dec 10', revenue: 1200, transactions: 2 });
            expect(trend.points[1]).toMatchObject({ dateKey: '2026-12-12', label: 'Dec 12', revenue: 1500, transactions: 1 });
            expect(trend.totalRevenue).toBe(2700);
            expect(trend.totalTransactions).toBe(3);
            expect(trend.averageDailyRevenue).toBe(1350);
            expect(trend.peakDay?.dateKey).toBe('2026-12-12');
        });
    });
});
