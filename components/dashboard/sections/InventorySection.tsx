import { dashboardPanelClass } from '../shared/DashboardLayout';
import React from 'react';
import { Box, ShoppingCart, Undo, Clock, Truck, AlertTriangle, PieChart as PieChartIcon } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { GlassKPICard } from '../widgets/GlassKPICard';
import { DashboardSection } from '../widgets/DashboardSection';
import { TopProductsWidget } from '../widgets/TopProductsWidget';
import WidgetErrorBoundary from '../../WidgetErrorBoundary';
import { formatCompactNumber } from '../../../utils/formatting';
import { DashboardMetrics, METRIC_ROUTES } from '../../../utils/metrics';

interface InventorySectionProps {
    metrics: DashboardMetrics;
    activeAlerts: number;
    stockStatusData: Array<{ name: string; value: number; color: string }>;
    topProducts: Array<{ name: string; sales: number; count: number }>;
    tooltipBg: string;
    tooltipBorder: string;
    tooltipText: string;
    currencySymbol: string;
    navigate: (route: string) => void;
    embedded?: boolean;
}

export const InventorySection = ({
    metrics,
    activeAlerts,
    stockStatusData,
    topProducts,
    tooltipBg,
    tooltipBorder,
    tooltipText,
    currencySymbol,
    navigate,
    embedded = false
}: InventorySectionProps) => {
    const totalSkus = stockStatusData.reduce((sum, entry) => sum + entry.value, 0);
    const optimalSkus = stockStatusData.find(entry => entry.name === 'Optimal')?.value ?? 0;
    const stockHealthPct = totalSkus > 0 ? Math.round((optimalSkus / totalSkus) * 100) : 0;

    return (
        <DashboardSection title="Inventory & Logistics Hub" icon={Box} className="col-span-1 md:col-span-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
                <WidgetErrorBoundary title="Active Orders">
                    <GlassKPICard
                        title="Active Orders"
                        value={metrics.pendingPicks + metrics.inProgressPacks}
                        sub="Pending Fulfillment"
                        icon={ShoppingCart}
                        swatch="silk"
                    />
                </WidgetErrorBoundary>
                <WidgetErrorBoundary title="Return Rate">
                    <GlassKPICard
                        title="Return Rate"
                        value={`${metrics.returnRate.toFixed(1)}%`}
                        sub={`${formatCompactNumber(metrics.totalReturnedValue, { currency: currencySymbol })} Refunded`}
                        icon={Undo}
                        swatch="slate"
                    />
                </WidgetErrorBoundary>
                <WidgetErrorBoundary title="Cycle Time">
                    <GlassKPICard
                        title="Avg. Cycle Time"
                        value={metrics.avgCycleTime || '0m'}
                        sub="Processing Speed"
                        icon={Clock}
                        swatch="graphite"
                    />
                </WidgetErrorBoundary>
                <WidgetErrorBoundary title="Inbound POs">
                    <GlassKPICard
                        title="Inbound POs"
                        value={metrics.pendingPOs}
                        sub="Pending Shipments"
                        icon={Truck}
                        swatch="obsidian"
                    />
                </WidgetErrorBoundary>
            </div>

            <div className={`grid grid-cols-1 ${embedded ? 'lg:grid-cols-2' : 'lg:grid-cols-4'} gap-6 min-h-[360px]`}>
                {/* Stock Health */}
                <div className={`${dashboardPanelClass} ${embedded ? 'lg:col-span-1' : 'lg:col-span-1'} relative flex flex-col bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-xs rounded-3xl p-4 sm:p-6`}>
                    <WidgetErrorBoundary title="Stock Health">
                        <h3 className="font-bold text-[var(--theme-text-primary)] mb-2 flex items-center gap-2 text-sm">
                            <PieChartIcon className="text-[var(--chart-series-2)]" size={16} />
                            Stock Health
                        </h3>
                        <div className="flex-1 w-full min-h-0 relative">
                            <ResponsiveContainer width="100%" height={260}>
                                <PieChart>
                                    <Pie data={stockStatusData} innerRadius={40} outerRadius={60} paddingAngle={5} dataKey="value">
                                        {stockStatusData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />)}
                                    </Pie>
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: 'var(--theme-bg-panel)',
                                            border: '1px solid var(--theme-border)',
                                            borderRadius: '12px',
                                            padding: '10px 12px',
                                            boxShadow: 'var(--shadow-sm)',
                                            color: 'var(--theme-text-primary)',
                                            fontSize: '12px'
                                        }}
                                        itemStyle={{ color: 'var(--theme-text-primary)' }}
                                        labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                    />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <span className="text-lg font-bold text-[var(--theme-text-primary)]">{stockHealthPct}%</span>
                            </div>
                        </div>
                    </WidgetErrorBoundary>
                </div>

                {/* Critical Alerts */}
                <div className={`${dashboardPanelClass} ${embedded ? 'lg:col-span-1' : 'lg:col-span-1'} relative flex flex-col justify-between group bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-xs rounded-3xl p-4 sm:p-6`}>
                    <h3 className="font-bold text-[var(--theme-text-primary)] flex items-center gap-2 text-sm">
                        <AlertTriangle className="text-[var(--theme-status-danger-text)]" size={16} />
                        Critical Alerts
                    </h3>
                    <div>
                        <p className="text-4xl font-mono font-bold text-[var(--theme-status-danger-text)] tabular-nums">{activeAlerts}</p>
                        <p className="text-xs text-[var(--theme-status-warning-text)] mt-1 font-medium">{metrics.lowStockCount} Low Stock Items</p>
                        <p className="text-xs text-[var(--theme-status-danger-text)] font-semibold">{metrics.outOfStockCount} Out of Stock</p>
                    </div>
                    <button onClick={() => navigate(METRIC_ROUTES.lowStock)} className="w-full py-2 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-primary)] text-xs font-semibold rounded-xl border border-[var(--theme-border)] transition-colors active:scale-[0.98] cursor-pointer">
                        View Alerts
                    </button>
                </div>

                {/* Top Products (Only in standalone view mode) */}
                {!embedded && (
                    <div className="lg:col-span-2">
                        <WidgetErrorBoundary title="Top Products">
                            <TopProductsWidget products={topProducts} />
                        </WidgetErrorBoundary>
                    </div>
                )}
            </div>
        </DashboardSection>
    );
};
