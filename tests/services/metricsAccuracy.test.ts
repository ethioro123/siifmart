import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpcMock = vi.fn();

vi.mock('../../lib/supabase', () => ({
    supabase: {
        rpc: (...args: unknown[]) => rpcMock(...args),
    },
}));

vi.mock('../../utils/logger', () => ({
    logger: {
        error: vi.fn(),
        warn: vi.fn(),
        info: vi.fn(),
        debug: vi.fn(),
    },
}));

import { productsService } from '../../services/products.service';
import { getMetrics as getProcurementMetrics } from '../../services/purchase-orders.read';
import { getABCClass } from '../../hooks/useInventoryOverviewData';
import type { Product } from '../../types';

describe('Metrics accuracy and country isolation', () => {
    beforeEach(() => {
        rpcMock.mockReset();
    });

    it('passes site and country code to get_inventory_metrics', async () => {
        rpcMock.mockResolvedValue({ data: { avg_cycle_time: '0m', stock_turnover_rate: 0 }, error: null });
        const result = await productsService.getMetrics('site-123', 'KE');
        expect(rpcMock).toHaveBeenCalledWith('get_inventory_metrics', {
            p_site_id: 'site-123',
            p_country_code: 'KE',
        });
        expect(result.avg_cycle_time).toBe('0m');
    });

    it('passes null site and country code for HQ inventory metrics', async () => {
        rpcMock.mockResolvedValue({ data: { total_count: 0 }, error: null });
        await productsService.getMetrics('All', 'ET');
        expect(rpcMock).toHaveBeenCalledWith('get_inventory_metrics', {
            p_site_id: null,
            p_country_code: 'ET',
        });
    });

    it('passes country code to get_financial_metrics', async () => {
        rpcMock.mockResolvedValue({
            data: { total_revenue: 1000, total_cogs: 600, gross_profit: 400 },
            error: null,
        });
        await productsService.getFinancialMetrics('All', '2026-10-01', '2026-12-25', 'KE');
        expect(rpcMock).toHaveBeenCalledWith('get_financial_metrics', {
            p_site_id: null,
            p_start_date: '2026-10-01',
            p_end_date: '2026-12-25',
            p_country_code: 'KE',
        });
    });

    it('passes country code and date bounds to get_procurement_metrics', async () => {
        rpcMock.mockResolvedValue({
            data: { totalSpend: 5000, openPO: 2, pendingValue: 2000, pendingSignOffs: 1, potentialRevenue: 6200, categoryData: [], trendData: [] },
            error: null,
        });
        const res = await getProcurementMetrics(undefined, {
            startDate: '2026-10-01',
            endDate: '2026-12-25',
            countryCode: 'ET',
        });
        expect(rpcMock).toHaveBeenCalledWith('get_procurement_metrics', {
            p_start_date: '2026-10-01T00:00:00',
            p_end_date: '2026-12-25T23:59:59',
            p_country_code: 'ET',
        });
        expect(res.pendingSignOffs).toBe(1);
        expect(res.potentialRevenue).toBe(6200);
    });

    it('returns zeroed fallback including pendingSignOffs when get_procurement_metrics errors', async () => {
        rpcMock.mockResolvedValue({ data: null, error: new Error('db down') });
        const res = await getProcurementMetrics('All', { countryCode: 'KE' });
        expect(res).toEqual({
            totalSpend: 0,
            openPO: 0,
            pendingValue: 0,
            pendingSignOffs: 0,
            potentialRevenue: 0,
            categoryData: [],
            trendData: [],
        });
    });

    it('aligns ABC classification thresholds (A > 8%, B > 2%, C <= 2%) with SQL RPC', () => {
        const make = (price: number, stock: number) => ({ price, stock } as Product);
        expect(getABCClass(make(100, 9), 10000)).toBe('A'); // 9%
        expect(getABCClass(make(100, 8), 10000)).toBe('B'); // 8% (not > 8%)
        expect(getABCClass(make(100, 2), 10000)).toBe('C'); // 2% (not > 2%)
    });

    it('reconciles P&L waterfall math cleanly with COGS, bonuses, and net tax', () => {
        const totalRevenue = 10000;
        const totalRefunds = 500;
        const totalCOGS = 6000;
        const totalOpEx = 1000;
        const totalSalaries = 800;
        const totalBonuses = 200;
        const estimatedTaxLiability = 1425;
        const inputTaxCredit = 130;

        const netRevenue = Math.max(0, totalRevenue - totalRefunds);
        const grossProfit = netRevenue - totalCOGS;
        const ebitda = grossProfit - totalOpEx - totalSalaries - totalBonuses;
        const netTaxPayable = Math.max(0, estimatedTaxLiability - inputTaxCredit);
        const netProfit = ebitda - netTaxPayable;

        expect(netRevenue).toBe(9500);
        expect(grossProfit).toBe(3500);
        expect(ebitda).toBe(1500);
        expect(netTaxPayable).toBe(1295);
        expect(netProfit).toBe(205);
        expect(grossProfit - (totalOpEx + totalSalaries + totalBonuses) - netTaxPayable).toBe(netProfit);
    });
});
