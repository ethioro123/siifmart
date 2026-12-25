import React from 'react';
import {
    TrendingUp, RefreshCw, AlertTriangle, XCircle, BarChart3, PieChart as PieIcon
} from 'lucide-react';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
    PieChart, Pie, Cell
} from 'recharts';
import { formatCompactNumber } from '../../utils/formatting';
import { getCountryProfile } from '../../utils/localization';
import { Product, ServerMetrics } from '../../types';
import { MeasuredChart } from '../dashboard/shared/MeasuredChart';

interface InventoryOverviewProps {
    totalInventoryValueCost: number;
    totalInventoryValueRetail: number;
    serverMetrics: ServerMetrics | null;
    filteredProducts: Product[];
    categoryData: Array<{ name: string; value: number }>;
    abcData: Array<{ name: string; value: number; color?: string }>;
    stockTurnoverRate?: number | null;
    deadStockValue?: number;
    lowStockCount?: number;
    currencySymbol?: string;
}

const CHART_COLORS = [
    'var(--chart-series-1)',
    'var(--chart-series-2)',
    'var(--chart-series-3)',
    'var(--chart-series-4)',
    'var(--chart-comparison)',
    'var(--chart-target)'
];

interface MetricCardProps {
    title: string;
    value: string | number;
    sub: string;
    icon: React.ElementType;
    color?: 'emerald' | 'sky' | 'amber' | 'red';
}

const MetricCard = ({ title, value, sub, icon: Icon, color = 'emerald' }: MetricCardProps) => {
    const isAmber = color === 'amber';
    const isRed = color === 'red';
    const isSky = color === 'sky';

    return (
        <div className="ui-card p-4 sm:p-5 shadow-2xs hover:border-[var(--theme-border-strong)] transition-colors group">
            <div className="flex justify-between items-start mb-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                    isRed
                        ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]'
                        : isAmber
                            ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]'
                            : isSky
                                ? 'bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] border-[var(--theme-status-info-border)]'
                                : 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                }`}>
                    <Icon size={16} />
                </div>
            </div>
            <div>
                <p className="text-xs text-[var(--theme-text-secondary)] font-medium">{title}</p>
                <h3 className="text-xl sm:text-2xl font-semibold font-mono tabular-nums text-[var(--theme-text-primary)] mt-1 tracking-tight">{value}</h3>
                <p className="text-[11px] text-[var(--theme-text-muted)] font-normal mt-0.5">{sub}</p>
            </div>
        </div>
    );
};

export const InventoryOverview: React.FC<InventoryOverviewProps> = ({
    totalInventoryValueRetail,
    categoryData,
    abcData,
    stockTurnoverRate = null,
    deadStockValue = 0,
    lowStockCount = 0,
    currencySymbol
}) => {
    const colors = CHART_COLORS;

    // Factual server-derived stock turnover rate (no fabricated multipliers)
    const displayTurnRate = stockTurnoverRate !== null ? `${stockTurnoverRate.toFixed(1)}x` : '—';
    const turnRateSub = stockTurnoverRate !== null ? 'Annualized velocity' : 'Requires server movement data';
    const activeCurrency = currencySymbol || getCountryProfile('ET').currencySymbol;
    const hasInventory = categoryData.length > 0 || abcData.some(d => (d.value || 0) > 0);

    return (
        <div className="space-y-4 sm:space-y-6 animate-in fade-in">
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <MetricCard
                    title="Potential revenue"
                    value={formatCompactNumber(totalInventoryValueRetail, { currency: activeCurrency })}
                    sub="Retail on-hand valuation"
                    icon={TrendingUp}
                    color="emerald"
                />
                <MetricCard
                    title="Stock turn rate"
                    value={displayTurnRate}
                    sub={turnRateSub}
                    icon={RefreshCw}
                    color="sky"
                />
                <MetricCard
                    title="Low stock SKUs"
                    value={lowStockCount}
                    sub="Below minimum threshold"
                    icon={AlertTriangle}
                    color="amber"
                />
                <MetricCard
                    title="Dead stock value"
                    value={formatCompactNumber(deadStockValue, { currency: activeCurrency })}
                    sub="> 90 days slow moving"
                    icon={XCircle}
                    color={deadStockValue > 0 ? "red" : "emerald"}
                />
            </div>

            {/* Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                {/* Value by Category */}
                <div className="lg:col-span-2 ui-panel p-4 sm:p-6 shadow-2xs">
                    <div className="flex items-center gap-2 mb-5">
                        <BarChart3 size={16} className="text-[var(--chart-series-1)]" />
                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                            Category inventory valuation
                        </h3>
                    </div>
                    {categoryData.length > 0 ? (
                        <div className="h-[220px] sm:h-[260px] w-full min-w-0">
                            <MeasuredChart>
                                <BarChart data={categoryData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                                    <XAxis
                                        dataKey="name"
                                        axisLine={false}
                                        tickLine={false}
                                        tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11, fontWeight: 500 }}
                                    />
                                    <YAxis
                                        axisLine={false}
                                        tickLine={false}
                                        tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11, fontWeight: 500 }}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: 'var(--theme-bg-panel)',
                                            border: '1px solid var(--theme-border)',
                                            borderRadius: '12px',
                                            padding: '10px 12px',
                                            boxShadow: 'var(--shadow-sm)',
                                            fontSize: '12px',
                                            color: 'var(--theme-text-primary)'
                                        }}
                                        itemStyle={{ color: 'var(--theme-text-primary)' }}
                                        labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                        cursor={{ fill: 'color-mix(in srgb, var(--theme-bg-card-hover) 35%, transparent)' }}
                                    />
                                    <Bar dataKey="value" fill="var(--chart-series-1)" radius={[4, 4, 0, 0]} maxBarSize={48} />
                                </BarChart>
                            </MeasuredChart>
                        </div>
                    ) : (
                        <div className="h-[220px] sm:h-[260px] flex flex-col items-center justify-center text-center p-6 border border-dashed border-[var(--theme-border)] rounded-2xl bg-[var(--theme-bg-subtle)]">
                            <BarChart3 size={32} className="text-[var(--theme-text-muted)] mb-2" />
                            <p className="text-xs font-semibold text-[var(--theme-text-primary)]">No category valuation</p>
                            <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">Stock is currently empty for this facility</p>
                        </div>
                    )}
                </div>

                {/* ABC Analysis */}
                <div className="ui-panel p-4 sm:p-6 shadow-2xs flex flex-col justify-between">
                    <div>
                        <div className="flex items-center gap-2 mb-4">
                            <PieIcon size={16} className="text-[var(--chart-series-2)]" />
                            <h3 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                                ABC inventory classification
                            </h3>
                        </div>
                        {hasInventory ? (
                            <div className="h-[180px] w-full min-w-0">
                                <MeasuredChart height={180}>
                                    <PieChart>
                                        <Pie
                                            data={abcData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={52}
                                            outerRadius={72}
                                            paddingAngle={4}
                                            dataKey="value"
                                        >
                                            {abcData.map((entry, index) => {
                                                const segmentColor = entry.color || colors[index % colors.length];
                                                return (
                                                    <Cell key={`cell-${index}`} fill={segmentColor} stroke="var(--theme-bg-panel)" strokeWidth={2} />
                                                );
                                            })}
                                        </Pie>
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: 'var(--theme-bg-panel)',
                                                border: '1px solid var(--theme-border)',
                                                borderRadius: '12px',
                                                padding: '10px 12px',
                                                boxShadow: 'var(--shadow-sm)',
                                                fontSize: '12px',
                                                color: 'var(--theme-text-primary)'
                                            }}
                                            itemStyle={{ color: 'var(--theme-text-primary)' }}
                                            labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                        />
                                    </PieChart>
                                </MeasuredChart>
                            </div>
                        ) : (
                            <div className="h-[180px] flex flex-col items-center justify-center text-center p-4 border border-dashed border-[var(--theme-border)] rounded-2xl bg-[var(--theme-bg-subtle)]">
                                <PieIcon size={32} className="text-[var(--theme-text-muted)] mb-2" />
                                <p className="text-xs font-semibold text-[var(--theme-text-primary)]">No SKUs to Classify</p>
                                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">Add products to populate ABC Pareto</p>
                            </div>
                        )}
                    </div>

                    <div className="space-y-2.5 pt-3 border-t border-[var(--theme-border)]">
                        {abcData.map((item, i) => {
                            const markerColor = item.color || colors[i % colors.length];
                            return (
                                <div key={i} className="flex justify-between items-center text-xs">
                                    <div className="flex items-center gap-2">
                                        <span
                                            style={{ backgroundColor: markerColor }}
                                            className="w-2 h-2 rounded-full inline-block shrink-0"
                                        />
                                        <span className="text-[11px] text-[var(--theme-text-secondary)] font-semibold">{item.name}</span>
                                    </div>
                                    <span className="font-mono tabular-nums text-xs font-semibold text-[var(--theme-text-primary)]">{item.value} SKUs</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
};
export default InventoryOverview;
