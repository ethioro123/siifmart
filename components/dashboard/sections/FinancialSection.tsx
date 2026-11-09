import { dashboardPanelClass } from '../shared/DashboardLayout';
import React from 'react';
import { DollarSign, Award, TrendingUp, Package, Activity, Layers } from 'lucide-react';
import {
    AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { GlassKPICard } from '../widgets/GlassKPICard';
import { DashboardSection } from '../widgets/DashboardSection';
import { EmptyState } from '../widgets/EmptyState';
import WidgetErrorBoundary from '../../WidgetErrorBoundary';
import { formatCompactNumber } from '../../../utils/formatting';
import { DashboardMetrics } from '../../../utils/metrics';

interface FinancialSectionProps {
    metrics: DashboardMetrics;
    revenueBySiteData: any[];
    revenueByCategory: any[];
    accentColor: string;
    chartGridColor: string;
    chartAxisColor: string;
    tooltipBg: string;
    tooltipBorder: string;
    tooltipText: string;
    currencySymbol: string;
    dateRange: string;
    inventoryValue: number;
    embedded?: boolean;
}

export const FinancialSection = ({
    metrics,
    revenueBySiteData,
    revenueByCategory,
    accentColor,
    chartGridColor,
    chartAxisColor,
    tooltipBg,
    tooltipBorder,
    tooltipText,
    currencySymbol,
    dateRange,
    inventoryValue,
    embedded = false
}: FinancialSectionProps) => {
    if (embedded) {
        return (
            <div className={`${dashboardPanelClass} p-4 sm:p-6`}>
                <WidgetErrorBoundary title="Category Performance">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="font-bold text-[var(--theme-text-primary)] flex items-center gap-2 text-sm">
                            <Layers className="text-[var(--chart-series-2)]" size={18} />
                            Revenue by Product Category
                        </h3>
                        <span className="text-xs font-mono text-[var(--theme-text-secondary)]">Portfolio Distribution</span>
                    </div>
                    <div className="w-full h-[260px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={revenueByCategory} layout="vertical">
                                <XAxis type="number" hide />
                                <YAxis dataKey="name" type="category" width={110} tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} />
                                <Tooltip
                                    cursor={{ fill: 'rgba(128,128,128,0.06)' }}
                                    contentStyle={{
                                        backgroundColor: 'var(--theme-bg-panel)',
                                        border: '1px solid var(--theme-border)',
                                        borderRadius: '12px',
                                        padding: '10px 12px',
                                        boxShadow: 'var(--theme-shadow-sm, 0 2px 8px rgba(0,0,0,0.08))',
                                        color: 'var(--theme-text-primary)'
                                    }}
                                    itemStyle={{ color: 'var(--theme-text-primary)' }}
                                    labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                    formatter={(val: any) => [`${currencySymbol} ${Number(val).toLocaleString()}`, 'Revenue']}
                                />
                                <Bar dataKey="value" fill="var(--chart-series-2)" barSize={14} radius={[0, 6, 6, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </WidgetErrorBoundary>
            </div>
        );
    }
    return (
        <DashboardSection title="Financial Command Center" icon={DollarSign} className="col-span-1 md:col-span-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
                <WidgetErrorBoundary title="Total Revenue">
                    <GlassKPICard
                        title={dateRange === 'All Time' ? "Total Revenue" : `${dateRange} Revenue`}
                        value={formatCompactNumber(metrics.totalNetworkRevenue, { currency: currencySymbol })}
                        sub="vs. Last Month"
                        icon={DollarSign}
                        swatch="silk"
                    />
                </WidgetErrorBoundary>
                <WidgetErrorBoundary title="Net Profit">
                    <GlassKPICard
                        title="Net Profit"
                        value={formatCompactNumber(metrics.netProfit, { currency: currencySymbol })}
                        sub="Net Earnings"
                        icon={Award}
                        swatch="slate"
                    />
                </WidgetErrorBoundary>
                <WidgetErrorBoundary title="Profit Margin">
                    <GlassKPICard
                        title="Profit Margin"
                        value={`${metrics.profitMargin.toFixed(1)}%`}
                        sub="Efficiency Rate"
                        icon={TrendingUp}
                        swatch="graphite"
                    />
                </WidgetErrorBoundary>
                <WidgetErrorBoundary title="Inventory Value">
                    <GlassKPICard
                        title="Network Asset Value"
                        value={formatCompactNumber(inventoryValue, { currency: currencySymbol })}
                        sub={`Valued at Base Cost (Retail: ${formatCompactNumber(metrics.totalNetworkStockValueRetail || 0, { currency: currencySymbol })})`}
                        icon={Package}
                        swatch="obsidian"
                    />
                </WidgetErrorBoundary>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 min-h-[400px]">
                {/* Revenue Velocity Chart */}
                <div className="lg:col-span-3 bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] rounded-3xl p-4 sm:p-6 relative overflow-hidden group shadow-xs">
                    <WidgetErrorBoundary title="Revenue Chart">
                        {revenueBySiteData.length === 0 && <EmptyState message="No revenue data available" />}
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="font-bold text-[var(--theme-text-primary)] flex items-center gap-2">
                                <Activity className="text-[var(--chart-series-1)]" size={20} />
                                Revenue Velocity <span className="text-xs font-normal text-[var(--theme-text-muted)] ml-2">(Top 10 Sites)</span>
                            </h3>
                        </div>
                        <ResponsiveContainer width="100%" height={280}>
                            <AreaChart data={revenueBySiteData}>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                                <XAxis dataKey="name" stroke="var(--theme-text-secondary)" fontSize={11} tickLine={false} axisLine={false} />
                                <YAxis stroke="var(--theme-text-secondary)" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} domain={[0, (dataMax: number) => Math.max(dataMax, 1000)]} tickFormatter={(val) => val === 0 ? '0' : `${val >= 1000 ? (val / 1000).toLocaleString() : val}k`} />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: 'var(--theme-bg-panel)',
                                        border: '1px solid var(--theme-border)',
                                        borderRadius: '12px',
                                        padding: '10px 12px',
                                        boxShadow: 'var(--theme-shadow-sm, 0 2px 8px rgba(0,0,0,0.08))',
                                        color: 'var(--theme-text-primary)'
                                    }}
                                    itemStyle={{ color: 'var(--theme-text-primary)', fontSize: '12px' }}
                                    labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                />
                                <Area type="monotone" dataKey="revenue" stroke="var(--chart-series-1)" strokeWidth={2} fillOpacity={0.12} fill="var(--chart-series-1)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </WidgetErrorBoundary>
                </div>

                {/* Category Sales Bar Chart */}
                <div className={`${dashboardPanelClass} lg:col-span-1 flex flex-col overflow-hidden relative bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-xs rounded-3xl p-4 sm:p-6`}>
                    <WidgetErrorBoundary title="Category Performance">
                        <h3 className="font-bold text-[var(--theme-text-primary)] mb-4 flex items-center gap-2 text-sm">
                            <Layers className="text-[var(--chart-series-2)]" size={18} />
                            Category Sales
                        </h3>
                        <div className="flex-1 w-full min-h-0">
                            <ResponsiveContainer width="100%" height={300}>
                                <BarChart data={revenueByCategory} layout="vertical">
                                    <XAxis type="number" hide />
                                    <YAxis dataKey="name" type="category" width={80} tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} />
                                    <Tooltip
                                        cursor={{ fill: 'rgba(128,128,128,0.06)' }}
                                        contentStyle={{
                                            backgroundColor: 'var(--theme-bg-panel)',
                                            border: '1px solid var(--theme-border)',
                                            borderRadius: '12px',
                                            padding: '10px 12px',
                                            boxShadow: 'var(--theme-shadow-sm, 0 2px 8px rgba(0,0,0,0.08))',
                                            color: 'var(--theme-text-primary)'
                                        }}
                                        itemStyle={{ color: 'var(--theme-text-primary)' }}
                                        labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                    />
                                    <Bar dataKey="value" fill="var(--chart-series-2)" barSize={12} radius={[0, 4, 4, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </WidgetErrorBoundary>
                </div>
            </div>
        </DashboardSection>
    );
};
