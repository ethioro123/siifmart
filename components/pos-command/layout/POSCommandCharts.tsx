import React, { useState } from 'react';
import { usePOSCommand } from '../POSCommandContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useStore } from '../../../contexts/CentralStore';
import { posCommandSurfaceClass } from '../presentation';
import { TrendingUp, PieChart as PieChartIcon, ShieldCheck } from 'lucide-react';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
    PieChart, Pie, Cell
} from 'recharts';

export const POSCommandCharts: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useStore();
    const { hourlyData, paymentChartData = [] } = usePOSCommand();
    const [isMounted, setIsMounted] = useState(false);

    const isCentralHQ = ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'country_operations_director', 'country_finance_director'].includes(user?.role?.toLowerCase() || '');

    const COLORS = ['var(--chart-series-1)', 'var(--chart-series-2)', 'var(--chart-series-3)', 'var(--chart-series-4)'];

    React.useEffect(() => {
        setIsMounted(true);
    }, []);

    const cardClass = `${posCommandSurfaceClass} isolate`;

    if (!isMounted) {
        return (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <div className={`${cardClass} h-[320px] animate-pulse`} />
                <div className={`${cardClass} h-[320px] animate-pulse`} />
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Hourly Orders Chart */}
            <div className={`${cardClass} relative overflow-hidden`}>
                <div className="flex items-center justify-between mb-4 sm:mb-6">
                    <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] flex items-center gap-2.5 select-none">
                        <div className="w-9 h-9 rounded-2xl bg-[var(--chart-series-1)]/10 text-[var(--chart-series-1)] flex items-center justify-center shrink-0">
                            <TrendingUp size={17} />
                        </div>
                        <span>{t('posCommand.hourlyPerformance')}</span>
                    </h3>
                </div>

                <div className="h-[240px] sm:h-[280px] w-full relative overflow-hidden flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={200}>
                        <BarChart data={hourlyData} barGap={0} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                            <XAxis
                                dataKey="hour"
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: 'var(--theme-text-secondary)', fontSize: 12, fontWeight: 500 }}
                            />
                            <YAxis
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: 'var(--theme-text-secondary)', fontSize: 12, fontWeight: 500 }}
                            />
                            <Tooltip
                                content={({ active, payload }) => {
                                    if (active && payload && payload.length) {
                                        return (
                                            <div className="bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] p-2.5 rounded-xl shadow-md text-[var(--theme-text-primary)] text-xs">
                                                <p className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider mb-0.5">{payload[0].payload.hour}</p>
                                                <p className="font-semibold">{payload[0].value} Transactions</p>
                                            </div>
                                        );
                                    }
                                    return null;
                                }}
                            />
                            <Bar dataKey="count" fill="var(--chart-series-1)" radius={[3, 3, 0, 0]} maxBarSize={22} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Payment Methods (Managers) / Shift Integrity (Cashiers) */}
            <div className={`${cardClass} relative overflow-hidden`}>
                <div className="flex items-center justify-between mb-4 sm:mb-6">
                    <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] flex items-center gap-2.5 select-none">
                        <div className="w-9 h-9 rounded-2xl bg-[var(--chart-series-2)]/10 text-[var(--chart-series-2)] flex items-center justify-center shrink-0">
                            <PieChartIcon size={17} />
                        </div>
                        <span>{isCentralHQ ? t('posCommand.paymentMethods') : t('posCommand.shiftIntegrityAndSecurity')}</span>
                    </h3>
                </div>

                {isCentralHQ ? (
                    <div className="h-[220px] sm:h-[260px] w-full flex items-center justify-center gap-6">
                        <div className="w-[150px] h-[150px] sm:w-[208px] sm:h-[208px] relative overflow-hidden shrink-0 flex items-center justify-center">
                            <ResponsiveContainer width="100%" height="100%" minWidth={96} minHeight={96}>
                                <PieChart>
                                    <Pie
                                        data={paymentChartData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius="52%"
                                        outerRadius="80%"
                                        paddingAngle={3}
                                        dataKey="value"
                                    >
                                        {paymentChartData.map((_entry: { name: string; value: number }, index: number) => (
                                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip
                                        content={({ active, payload }) => {
                                            if (active && payload && payload.length) {
                                                return (
                                                    <div className="bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] p-2.5 rounded-xl shadow-md text-[var(--theme-text-primary)] text-xs">
                                                        <p className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider mb-0.5">{payload[0].name}</p>
                                                        <p className="font-semibold">{payload[0].value}%</p>
                                                    </div>
                                                );
                                            }
                                            return null;
                                        }}
                                    />
                                </PieChart>
                            </ResponsiveContainer>
                        </div>

                        {/* Compact Side Legend */}
                        <div className="flex-1 min-w-0 flex flex-col justify-center gap-3 pr-2">
                            {paymentChartData.map((entry: { name: string; value: number }, index: number) => {
                                const dotColor = COLORS[index % COLORS.length];
                                return (
                                    <div key={entry.name} className="flex items-center justify-between gap-2 min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
                                            <span className="text-xs text-[var(--theme-text-secondary)] font-medium truncate">{entry.name}</span>
                                        </div>
                                        <span className="text-sm text-[var(--theme-text-primary)] font-semibold font-mono tabular-nums shrink-0">{entry.value}%</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : (
                    <div className="h-[220px] sm:h-[260px] w-full flex items-center gap-4 px-3">
                        <div className="w-12 h-12 rounded-2xl bg-[var(--theme-bg-subtle)] flex items-center justify-center text-[var(--theme-text-primary)] shrink-0">
                            <ShieldCheck size={22} className="text-[var(--theme-status-success)]" />
                        </div>
                        <div className="min-w-0 space-y-1">
                            <h4 className="text-sm font-semibold text-[var(--theme-text-primary)] leading-tight">
                                {t('posCommand.blindReconciliationProtocol')}
                            </h4>
                            <p className="text-sm text-[var(--theme-text-secondary)] leading-relaxed">
                                {t('posCommand.blindReconciliationDesc')}
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
