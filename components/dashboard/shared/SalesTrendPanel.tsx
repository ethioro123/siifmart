import React, { useMemo, useState } from 'react';
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    ReferenceLine,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { CalendarRange, TrendingUp } from 'lucide-react';
import { buildDailySalesTrend, type TrendSaleInput } from '../../../utils/dashboardAnalytics';
import { formatCompactNumber } from '../../../utils/formatting';
import { DashboardPanel, dashboardControlClass } from './DashboardLayout';
import { MeasuredChart } from './MeasuredChart';

type TrendMetric = 'revenue' | 'transactions';
type TrendStyle = 'area' | 'bar';

interface SalesTrendPanelProps {
    sales: ReadonlyArray<TrendSaleInput>;
    currencySymbol: string;
    dateRange: string;
}

export function SalesTrendPanel({ sales, currencySymbol, dateRange }: SalesTrendPanelProps) {
    const [metric, setMetric] = useState<TrendMetric>('revenue');
    const [style, setStyle] = useState<TrendStyle>('area');

    const trend = useMemo(() => buildDailySalesTrend(sales, 30), [sales]);

    const formatAxis = (val: number) =>
        new Intl.NumberFormat(undefined, { maximumFractionDigits: 0, notation: 'compact' }).format(val);

    const seriesColor = metric === 'revenue' ? 'var(--chart-series-1)' : 'var(--chart-series-2)';
    const averageValue =
        metric === 'revenue'
            ? trend.averageDailyRevenue
            : trend.points.length > 0
            ? Math.round(trend.totalTransactions / trend.points.length)
            : 0;

    return (
        <DashboardPanel aria-label="Sales performance timeline" className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="flex items-center gap-2 text-sm sm:text-base font-semibold text-[var(--theme-text-primary)]">
                        <TrendingUp size={16} aria-hidden="true" className="text-[var(--chart-series-1)] shrink-0" />
                        <span>Revenue & order timeline</span>
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--theme-text-secondary)]">
                        Observed daily {metric === 'revenue' ? `sales (${currencySymbol})` : 'completed transactions'} · {dateRange}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div role="group" aria-label="Timeline metric" className="flex items-center gap-1">
                        <button
                            type="button"
                            aria-pressed={metric === 'revenue'}
                            onClick={() => setMetric('revenue')}
                            className={`${dashboardControlClass} ${metric === 'revenue' ? 'bg-[var(--theme-bg-card)] font-semibold' : ''}`}
                        >
                            Revenue
                        </button>
                        <button
                            type="button"
                            aria-pressed={metric === 'transactions'}
                            onClick={() => setMetric('transactions')}
                            className={`${dashboardControlClass} ${metric === 'transactions' ? 'bg-[var(--theme-bg-card)] font-semibold' : ''}`}
                        >
                            Transactions
                        </button>
                    </div>
                    <div role="group" aria-label="Timeline chart type" className="flex items-center gap-1">
                        <button
                            type="button"
                            aria-pressed={style === 'area'}
                            onClick={() => setStyle('area')}
                            className={`${dashboardControlClass} ${style === 'area' ? 'bg-[var(--theme-bg-card)] font-semibold' : ''}`}
                        >
                            Area
                        </button>
                        <button
                            type="button"
                            aria-pressed={style === 'bar'}
                            onClick={() => setStyle('bar')}
                            className={`${dashboardControlClass} ${style === 'bar' ? 'bg-[var(--theme-bg-card)] font-semibold' : ''}`}
                        >
                            Bar
                        </button>
                    </div>
                </div>
            </div>

            {trend.points.length === 0 ? (
                <p role="status" className="flex items-center gap-2 py-8 text-sm text-[var(--theme-text-secondary)]">
                    <CalendarRange size={16} aria-hidden="true" className="shrink-0" />
                    <span>No completed sales recorded in the selected period.</span>
                </p>
            ) : (
                <>
                    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl bg-[var(--theme-bg-subtle)] p-3">
                        <div className="min-w-0">
                            <dt className="text-[11px] font-medium text-[var(--theme-text-secondary)]">Period total</dt>
                            <dd className="mt-0.5 text-sm sm:text-base font-semibold font-mono tabular-nums text-[var(--theme-text-primary)]">
                                {metric === 'revenue'
                                    ? formatCompactNumber(trend.totalRevenue, { currency: currencySymbol })
                                    : `${trend.totalTransactions.toLocaleString()} orders`}
                            </dd>
                        </div>
                        <div className="min-w-0">
                            <dt className="text-[11px] font-medium text-[var(--theme-text-secondary)]">
                                Active-day average ({trend.points.length}d)
                            </dt>
                            <dd className="mt-0.5 text-sm sm:text-base font-semibold font-mono tabular-nums text-[var(--theme-text-primary)]">
                                {metric === 'revenue'
                                    ? formatCompactNumber(averageValue, { currency: currencySymbol })
                                    : `${averageValue.toLocaleString()} / day`}
                            </dd>
                        </div>
                        <div className="min-w-0">
                            <dt className="text-[11px] font-medium text-[var(--theme-text-secondary)]">Peak day</dt>
                            <dd className="mt-0.5 text-sm sm:text-base font-semibold font-mono tabular-nums text-[var(--theme-text-primary)]">
                                {trend.peakDay
                                    ? `${trend.peakDay.label} · ${formatCompactNumber(trend.peakDay.revenue, { currency: currencySymbol })}`
                                    : '—'}
                            </dd>
                        </div>
                    </dl>

                    <div className="h-[220px] w-full min-w-0" role="img" aria-label={`Daily ${metric} chart for ${dateRange}`}>
                        <MeasuredChart>
                            {style === 'area' ? (
                                <AreaChart data={trend.points} margin={{ top: 10, right: 14, left: 0, bottom: 4 }}>
                                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                                    <XAxis
                                        dataKey="label"
                                        axisLine={false}
                                        tickLine={false}
                                        tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11 }}
                                    />
                                    <YAxis
                                        axisLine={false}
                                        tickLine={false}
                                        tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11 }}
                                        tickFormatter={formatAxis}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: 'var(--theme-bg-panel)',
                                            borderColor: 'var(--theme-border)',
                                            borderRadius: 12,
                                            padding: '10px 12px',
                                            color: 'var(--theme-text-primary)',
                                        }}
                                        formatter={(value: number | string) => [
                                            metric === 'revenue'
                                                ? `${currencySymbol} ${Number(value).toLocaleString()}`
                                                : `${Number(value).toLocaleString()} orders`,
                                            metric === 'revenue' ? 'Revenue' : 'Transactions',
                                        ]}
                                    />
                                    {averageValue > 0 && (
                                        <ReferenceLine
                                            y={averageValue}
                                            stroke="var(--chart-target)"
                                            strokeDasharray="4 4"
                                        />
                                    )}
                                    <Area
                                        type="monotone"
                                        dataKey={metric}
                                        stroke={seriesColor}
                                        fill={seriesColor}
                                        fillOpacity={0.14}
                                        strokeWidth={2}
                                        isAnimationActive={false}
                                    />
                                </AreaChart>
                            ) : (
                                <BarChart data={trend.points} margin={{ top: 10, right: 14, left: 0, bottom: 4 }}>
                                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                                    <XAxis
                                        dataKey="label"
                                        axisLine={false}
                                        tickLine={false}
                                        tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11 }}
                                    />
                                    <YAxis
                                        axisLine={false}
                                        tickLine={false}
                                        tick={{ fill: 'var(--theme-text-secondary)', fontSize: 11 }}
                                        tickFormatter={formatAxis}
                                    />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: 'var(--theme-bg-panel)',
                                            borderColor: 'var(--theme-border)',
                                            borderRadius: 12,
                                            padding: '10px 12px',
                                            color: 'var(--theme-text-primary)',
                                        }}
                                        formatter={(value: number | string) => [
                                            metric === 'revenue'
                                                ? `${currencySymbol} ${Number(value).toLocaleString()}`
                                                : `${Number(value).toLocaleString()} orders`,
                                            metric === 'revenue' ? 'Revenue' : 'Transactions',
                                        ]}
                                    />
                                    {averageValue > 0 && (
                                        <ReferenceLine
                                            y={averageValue}
                                            stroke="var(--chart-target)"
                                            strokeDasharray="4 4"
                                        />
                                    )}
                                    <Bar
                                        dataKey={metric}
                                        fill={seriesColor}
                                        radius={[4, 4, 0, 0]}
                                        maxBarSize={40}
                                        isAnimationActive={false}
                                    />
                                </BarChart>
                            )}
                        </MeasuredChart>
                    </div>

                    <details className="text-sm">
                        <summary className="min-h-11 cursor-pointer py-2 font-medium text-[var(--theme-text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">
                            View daily sales table ({trend.points.length} days)
                        </summary>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs sm:text-sm">
                                <caption className="sr-only">Daily sales breakdown for {dateRange}</caption>
                                <thead className="text-[var(--theme-text-secondary)]">
                                    <tr>
                                        <th scope="col" className="py-2 pr-4">Date</th>
                                        <th scope="col" className="py-2 pr-4">Revenue ({currencySymbol})</th>
                                        <th scope="col" className="py-2">Transactions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {trend.points.map(point => (
                                        <tr key={point.dateKey} className="border-t border-[var(--theme-border)]">
                                            <th scope="row" className="py-2 pr-4 font-normal">{point.label}</th>
                                            <td className="py-2 pr-4 font-mono tabular-nums">{point.revenue.toLocaleString()}</td>
                                            <td className="py-2 font-mono tabular-nums">{point.transactions.toLocaleString()}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </details>
                </>
            )}
        </DashboardPanel>
    );
}
