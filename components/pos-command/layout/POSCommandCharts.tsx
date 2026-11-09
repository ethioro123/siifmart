import React, { useState } from 'react';
import { usePOSCommand } from '../POSCommandContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useStore } from '../../../contexts/CentralStore';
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

    const cardClass = "bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] rounded-2xl p-3 sm:p-3.5 shadow-2xs isolate";

    if (!isMounted) {
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 sm:gap-3.5">
                <div className={`${cardClass} h-[184px] animate-pulse`} />
                <div className={`${cardClass} h-[184px] animate-pulse`} />
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 sm:gap-3.5">
            {/* Compact Hourly Orders Graphic Card */}
            <div className={`${cardClass} relative overflow-hidden`}>
                <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[11px] font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider flex items-center gap-2 select-none">
                        <div className="w-6 h-6 rounded-lg bg-[var(--chart-series-1)]/10 text-[var(--chart-series-1)] flex items-center justify-center shrink-0">
                            <TrendingUp size={13} />
                        </div>
                        <span>{t('posCommand.hourlyPerformance')}</span>
                    </h3>
                </div>

                <div className="h-[132px] sm:h-[144px] w-full relative overflow-hidden flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={120}>
                        <BarChart data={hourlyData} barGap={0} margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                            <XAxis
                                dataKey="hour"
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: 'var(--theme-text-secondary)', fontSize: 10, fontWeight: 500 }}
                            />
                            <YAxis
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: 'var(--theme-text-secondary)', fontSize: 10, fontWeight: 500 }}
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

            {/* Compact Payment Methods Graphic Card (Managers) / Shift Integrity Graphic Card (Cashiers) */}
            <div className={`${cardClass} relative overflow-hidden`}>
                <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[11px] font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider flex items-center gap-2 select-none">
                        <div className="w-6 h-6 rounded-lg bg-[var(--chart-series-2)]/10 text-[var(--chart-series-2)] flex items-center justify-center shrink-0">
                            <PieChartIcon size={13} />
                        </div>
                        <span>{isCentralHQ ? t('posCommand.paymentMethods') : t('posCommand.shiftIntegrityAndSecurity')}</span>
                    </h3>
                </div>

                {isCentralHQ ? (
                    <div className="h-[132px] sm:h-[144px] w-full flex items-center justify-between gap-3">
                        <div className="w-[116px] sm:w-[128px] h-[116px] sm:h-[128px] relative overflow-hidden shrink-0 flex items-center justify-center">
                            <ResponsiveContainer width="100%" height="100%" minWidth={96} minHeight={96}>
                                <PieChart>
                                    <Pie
                                        data={paymentChartData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={32}
                                        outerRadius={48}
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
                        <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5 pr-1">
                            {paymentChartData.map((entry: { name: string; value: number }, index: number) => {
                                const dotColor = COLORS[index % COLORS.length];
                                return (
                                    <div key={entry.name} className="flex items-center justify-between gap-2 min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                            <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
                                            <span className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-medium tracking-wide truncate">{entry.name}</span>
                                        </div>
                                        <span className="text-[11px] text-[var(--theme-text-primary)] font-semibold font-mono tabular-nums shrink-0">{entry.value}%</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : (
                    <div className="h-[132px] sm:h-[144px] w-full flex items-center gap-3 px-2">
                        <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] flex items-center justify-center text-[var(--theme-text-primary)] shrink-0">
                            <ShieldCheck size={20} className="text-[var(--theme-status-success)]" />
                        </div>
                        <div className="min-w-0 space-y-1">
                            <h4 className="text-xs font-bold text-[var(--theme-text-primary)] uppercase tracking-wider leading-tight">
                                {t('posCommand.blindReconciliationProtocol')}
                            </h4>
                            <p className="text-[11px] text-[var(--theme-text-secondary)] leading-snug">
                                {t('posCommand.blindReconciliationDesc')}
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
