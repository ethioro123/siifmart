import React from 'react';
import { ChartExplorer, type ChartDataset } from './ChartExplorer';
import type { useDashboardData } from '../../../hooks/useDashboardData';
import { hasPermission } from '../../../utils/permissions';
import { summarizeOperatingRows } from '../../../utils/dashboardAnalytics';

export function DashboardCharts({
    data,
    currency,
}: {
    data: ReturnType<typeof useDashboardData>;
    currency: string;
}) {
    const { rows, territory, territorial, countryWide, user } = data;
    const summary = summarizeOperatingRows(rows);
    const categories = territorial
        ? countryWide
            ? territory.regionalSummaries.map(item => ({
                  name: item.region.name,
                  rollup: summarizeOperatingRows(item.rows),
              }))
            : territory.sites.map(site => ({
                  name: site.name,
                  rollup: summarizeOperatingRows(rows.filter(row => row.site_id === site.id)),
              }))
        : [];

    const byCategory = (
        id: string,
        label: string,
        pick: (rollup: ReturnType<typeof summarizeOperatingRows>) => number,
        unit?: string
    ): ChartDataset => ({
        id,
        label,
        unit,
        values: categories.map(item => ({ name: item.name, value: pick(item.rollup) })),
    });

    const datasets: ChartDataset[] = [
        {
            id: 'inventory',
            label: 'Inventory health',
            values: [
                { name: 'Optimal stock', value: summary.optimalStock },
                { name: 'Low stock', value: summary.lowStock },
                { name: 'Out of stock', value: summary.outOfStock },
            ],
        },
        {
            id: 'work',
            label: 'Active work queues',
            values: [
                { name: 'Picking', value: summary.pendingPicks },
                { name: 'Packing', value: summary.inProgressPacks },
                { name: 'Receiving', value: summary.pendingReceives },
            ],
        },
    ];

    if (territorial) {
        const locationLabel = countryWide ? 'region' : 'location';
        datasets.unshift(
            byCategory('stockHealth', `Inventory health by ${locationLabel}`, r => r.stockHealthPct ?? 0, '%'),
            byCategory('backlog', `Fulfilment backlog by ${locationLabel}`, r => r.totalBacklog),
            byCategory('receiving', `Receiving by ${locationLabel}`, r => r.pendingReceives),
            byCategory('stock', `Low stock by ${locationLabel}`, r => r.lowStock),
            byCategory('stockouts', `Out of stock by ${locationLabel}`, r => r.outOfStock),
            byCategory('variances', `Cash variances by ${locationLabel}`, r => r.varianceShiftCount),
            byCategory('staff', `People by ${locationLabel}`, r => r.staffCount)
        );
    }

    if (territorial && hasPermission(user?.role, 'VIEW_REVENUE')) {
        const locationLabel = countryWide ? 'region' : 'location';
        datasets.unshift(
            byCategory('sales', `Today sales by ${locationLabel}`, r => r.todaySales, currency),
            byCategory('monthSales', `Month sales by ${locationLabel}`, r => r.monthlySales, currency),
            byCategory('poSpend', `Monthly PO spend by ${locationLabel}`, r => r.monthlyPoSpend, currency),
            byCategory('inventoryValue', `Inventory value by ${locationLabel}`, r => r.inventoryValue, currency)
        );
    }

    return (
        <ChartExplorer
            title="Operating picture"
            description="Explore observed values for your authorised scope. Region, facility and queue comparisons are categories, not a historical timeline."
            datasets={datasets}
        />
    );
}
