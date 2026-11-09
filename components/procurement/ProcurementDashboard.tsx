import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { DASHBOARD_NAMES } from '../../utils/dashboardPresentation';
import React from 'react';
import { DollarSign, Package, TrendingUp, Building, Clock, Calendar } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, AreaChart, Area, CartesianGrid, XAxis, YAxis } from 'recharts';
import DateRangeSelector from '../../components/DateRangeSelector';
import { formatCompactNumber } from '../../utils/formatting';
import { Supplier } from '../../types';
import { DateRangeOption } from '../../hooks/useDateFilter';

interface ProcurementMetrics {
    totalSpend: number;
    openPO: number;
    pendingValue: number;
    potentialRevenue: number;
    categoryData: any[];
    trendData: any[];
}

interface ProcurementDashboardProps {
    metrics: ProcurementMetrics;
    dateRange: DateRangeOption;
    setDateRange: (range: DateRangeOption) => void;
    suppliers: Supplier[];
    currencySymbol?: string;
}

export const ProcurementDashboard: React.FC<ProcurementDashboardProps> = ({
    metrics, dateRange, setDateRange, suppliers, currencySymbol = 'ETB'
}) => {
    const accentColor = 'var(--chart-series-1)';
    const COLORS = [
        'var(--chart-series-1)',
        'var(--chart-series-2)',
        'var(--chart-series-3)',
        'var(--chart-series-4)',
        'var(--chart-comparison)',
        'var(--chart-target)'
    ];

    const KpiCard = ({ title, value, sub, icon: Icon, className = '' }: any) => (
        <div className={`${dashboardPanelClass} group ${className}`}>
            <div className="flex justify-between items-start mb-2 sm:mb-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border-subtle)] flex items-center justify-center text-[var(--theme-text-secondary)] group-hover:text-[var(--theme-text-primary)] transition-colors">
                    <Icon size={16} className="sm:w-[18px] sm:h-[18px]" strokeWidth={2} />
                </div>
            </div>
            <h3 className="text-[10px] sm:text-[11px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider mb-1 sm:mb-1.5 break-words">{title}</h3>
            <div className="text-base xs:text-lg sm:text-2xl md:text-3xl font-semibold text-[var(--theme-text-primary)] font-mono tabular-nums tracking-tight mb-0.5 sm:mb-1 break-words leading-tight">{value}</div>
            <p className="text-[10px] sm:text-xs text-[var(--theme-text-secondary)] font-normal break-words leading-snug">{sub}</p>
        </div>
    );

    const getDateRangeLabels = () => {
        const now = new Date();
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

        switch (dateRange) {
            case 'This Month': return `${monthNames[now.getMonth()]} ${now.getFullYear()}`;
            case 'Last Month': {
                const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                return `${monthNames[lastMonth.getMonth()]} ${lastMonth.getFullYear()}`;
            }
            case 'This Quarter': {
                const q = Math.floor(now.getMonth() / 3) + 1;
                return `Q${q} ${now.getFullYear()}`;
            }
            case 'This Year': return `${now.getFullYear()}`;
            case 'Last Year': return `${now.getFullYear() - 1}`;
            case 'All Time': return 'Historical Data';
            default: return dateRange;
        }
    };

    const [isMounted, setIsMounted] = React.useState(false);

    React.useEffect(() => {
        setIsMounted(true);
    }, []);

    if (!isMounted) {
        return (
            <div className="space-y-6 animate-in fade-in">
                <div className="h-20 rounded-2xl bg-[var(--theme-bg-subtle)] animate-pulse border border-[var(--theme-border-subtle)]" />
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                    {[1, 2, 3, 4, 5].map(i => (
                        <div key={i} className="h-32 rounded-2xl bg-[var(--theme-bg-subtle)] animate-pulse border border-[var(--theme-border-subtle)]" />
                    ))}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="h-[400px] rounded-2xl bg-[var(--theme-bg-subtle)] animate-pulse border border-[var(--theme-border-subtle)]" />
                    <div className="h-[400px] rounded-2xl bg-[var(--theme-bg-subtle)] animate-pulse border border-[var(--theme-border-subtle)]" />
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in">
            {/* Date Analysis Filter */}
            <div className={`${dashboardPanelClass} flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10`}>
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border-subtle)] flex items-center justify-center text-[var(--theme-accent)]">
                        <Calendar size={18} strokeWidth={2} />
                    </div>
                    <div>
                        <h3 className="text-[var(--theme-text-primary)] font-semibold text-sm">{DASHBOARD_NAMES.procurement}</h3>
                        <p className="text-[var(--theme-text-secondary)] text-xs font-mono">{getDateRangeLabels()}</p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <span className="text-[var(--theme-text-secondary)] text-xs font-medium">Period:</span>
                    <DateRangeSelector
                        value={dateRange}
                        onChange={setDateRange}
                        options={[
                            'All Time', 'This Month', 'Last Month', 'This Quarter', 'This Year', 'Last Year',
                            'Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025',
                            'Q1 2024', 'Q2 2024', 'Q3 2024', 'Q4 2024'
                        ]}
                    />
                </div>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 relative z-0">
                <KpiCard
                    title={`Total Spend (${dateRange === 'All Time' ? 'Life' : dateRange.replace('This ', '')})`}
                    value={formatCompactNumber(metrics.totalSpend, { currency: currencySymbol })}
                    sub="Across all categories"
                    icon={DollarSign}
                />
                <KpiCard
                    title="Open Orders"
                    value={metrics.openPO}
                    sub={`Value: ${formatCompactNumber(metrics.pendingValue, { currency: currencySymbol })}`}
                    icon={Package}
                />
                <KpiCard
                    title="Potential Revenue"
                    value={formatCompactNumber(metrics.potentialRevenue, { currency: currencySymbol })}
                    sub="From current PO items"
                    icon={TrendingUp}
                />
                <KpiCard
                    title="Active Vendors"
                    value={suppliers.filter(s => s.status === 'Active').length}
                    sub="Sovereign approved"
                    icon={Building}
                />
                <KpiCard
                    title="On-Time Delivery"
                    value="94.2%"
                    sub="Rolling 30 Days"
                    icon={Clock}
                    className="col-span-2 md:col-span-1"
                />
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                <div className={`${dashboardPanelClass} bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-xs rounded-3xl p-4 sm:p-6`}>
                    <h3 className="font-semibold text-[var(--theme-text-primary)] mb-4 sm:mb-6 text-sm">Spend by Category</h3>
                    <div className="h-[240px] sm:h-[280px] w-full min-w-0 touch-pan-y">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240} initialDimension={{ width: 320, height: 260 }}>
                            <PieChart>
                                <Pie data={metrics.categoryData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={4} dataKey="value">
                                    {metrics.categoryData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} stroke="var(--theme-bg-panel)" strokeWidth={2} />
                                    ))}
                                </Pie>
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: 'var(--theme-bg-panel)',
                                        border: '1px solid var(--theme-border)',
                                        borderRadius: '12px',
                                        padding: '10px 12px',
                                        boxShadow: 'var(--theme-shadow-sm, 0 2px 8px rgba(0,0,0,0.08))',
                                        color: 'var(--theme-text-primary)',
                                        fontSize: '12px'
                                    }}
                                    itemStyle={{ color: 'var(--theme-text-primary)', fontWeight: 600 }}
                                    labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="flex justify-center gap-3 sm:gap-4 flex-wrap mt-3 sm:mt-4">
                        {metrics.categoryData.map((entry, index) => (
                            <div key={index} className="flex items-center gap-1.5 sm:gap-2 text-xs text-[var(--theme-text-secondary)]">
                                <div
                                    className={`w-2 h-2 ${index % 2 === 0 ? 'rounded-full' : 'rounded-xs'} shrink-0`}
                                    ref={(el) => { if (el) el.style.backgroundColor = COLORS[index % COLORS.length]; }}
                                />
                                <span className="text-[11px] sm:text-xs break-words leading-tight">{entry.name}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className={`${dashboardPanelClass} bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-xs rounded-3xl p-4 sm:p-6`}>
                    <h3 className="font-semibold text-[var(--theme-text-primary)] mb-4 sm:mb-6 text-sm">Monthly Spend Trend</h3>
                    <div className="h-[240px] sm:h-[280px] w-full min-w-0 touch-pan-y">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240} initialDimension={{ width: 320, height: 260 }}>
                            <AreaChart data={metrics.trendData}>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                                <XAxis dataKey="name" stroke="var(--theme-text-secondary)" fontSize={11} tickLine={false} axisLine={false} />
                                <YAxis stroke="var(--theme-text-secondary)" fontSize={11} tickLine={false} axisLine={false} />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: 'var(--theme-bg-panel)',
                                        border: '1px solid var(--theme-border)',
                                        borderRadius: '12px',
                                        padding: '10px 12px',
                                        boxShadow: 'var(--theme-shadow-sm, 0 2px 8px rgba(0,0,0,0.08))',
                                        color: 'var(--theme-text-primary)',
                                        fontSize: '12px'
                                    }}
                                    itemStyle={{ color: 'var(--theme-text-primary)', fontWeight: 600 }}
                                    labelStyle={{ color: 'var(--theme-text-secondary)', fontWeight: 600, marginBottom: '4px' }}
                                />
                                <Area type="monotone" dataKey="spend" stroke="var(--chart-series-1)" fillOpacity={0.12} fill="var(--chart-series-1)" strokeWidth={2} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>
        </div>
    );
};
