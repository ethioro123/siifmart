import React from 'react';
import { ChartExplorer, type ChartDataset } from './ChartExplorer';
import type { useTerritoryOverview } from '../../../hooks/useTerritoryOverview';
import { summarizeOperatingRows } from '../../../utils/dashboardAnalytics';

export function TerritoryCharts({
    data,
    currency,
}: {
    data: ReturnType<typeof useTerritoryOverview>;
    currency: string;
}) {
    const categories =
        data.countryRole && !data.requestedRegion
            ? data.regionalSummaries.map(item => ({
                  name: item.region.name,
                  rollup: summarizeOperatingRows(item.rows),
              }))
            : data.sites.map(site => ({
                  name: site.name,
                  rollup: summarizeOperatingRows(data.rows.filter(row => row.site_id === site.id)),
              }));

    const metric = (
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

    return (
        <ChartExplorer
            title={data.countryRole && !data.requestedRegion ? 'Regional comparison' : 'Facility comparison'}
            description="Compare observed operating values in this territory. These categories are regions or facilities, not a historical timeline."
            datasets={[
                metric('sales', 'Today sales', r => r.todaySales, currency),
                metric('month', 'Month sales', r => r.monthlySales, currency),
                metric('poSpend', 'Monthly PO spend', r => r.monthlyPoSpend, currency),
                metric('inventoryValue', 'Inventory value', r => r.inventoryValue, currency),
                metric('stockHealth', 'Inventory health', r => r.stockHealthPct ?? 0, '%'),
                metric('backlog', 'Fulfilment backlog', r => r.totalBacklog),
                metric('receiving', 'Pending receiving jobs', r => r.pendingReceives),
                metric('stock', 'Low-stock items', r => r.lowStock),
                metric('variances', 'Cash variance shifts', r => r.varianceShiftCount),
                metric('staff', 'Active facility staff', r => r.staffCount),
            ]}
        />
    );
}
