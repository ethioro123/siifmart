import { dashboardPanelClass } from '../shared/DashboardLayout';
import React from 'react';
import { Map as MapIcon, Users, ShoppingBag, Truck, Package } from 'lucide-react';
import { GlassKPICard } from '../widgets/GlassKPICard';
import { DashboardSection } from '../widgets/DashboardSection';
import WidgetErrorBoundary from '../../WidgetErrorBoundary';
import { formatCompactNumber } from '../../../utils/formatting';
import { DashboardMetrics } from '../../../utils/metrics';
import { SitePerformance } from '../types';
import type { SaleRecord } from '../../../types';

interface NetworkSectionProps {
    metrics: DashboardMetrics;
    sitePerformance: SitePerformance[];
    allSales: SaleRecord[];
    currencySymbol: string;
}

export const NetworkSection = ({
    metrics,
    sitePerformance,
    allSales,
    currencySymbol
}: NetworkSectionProps) => {
    const completedSales = (allSales || []).filter(sale => {
        const status = (sale.status || 'Completed').toLowerCase();
        return status !== 'void' && status !== 'voided' && status !== 'cancelled' && status !== 'refunded';
    });
    const avgBasketSize = completedSales.length > 0
        ? (completedSales.reduce((acc, sale) => acc + (sale.items?.reduce((iAcc, item) => iAcc + item.quantity, 0) || 0), 0) / completedSales.length).toFixed(1)
        : '0.0';

    return (
        <DashboardSection title="Network & Resource Management" icon={MapIcon} className="col-span-1 md:col-span-4">
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                {/* Site Matrix */}
                <div className={`${dashboardPanelClass} lg:col-span-2 overflow-hidden flex flex-col relative h-[400px]`}>
                    <WidgetErrorBoundary title="Network Performance">
                        <h3 className="font-bold text-[var(--theme-text-primary)] mb-6 flex items-center gap-2">
                            <MapIcon className="text-[var(--theme-accent)]" size={20} />
                            Network Performance
                        </h3>
                        <div className="overflow-y-auto custom-scrollbar pr-2">
                            <div className="space-y-3">
                                {sitePerformance.map((site) => (
                                    <div key={site.id} className="flex items-center justify-between p-4 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] rounded-xl transition-all duration-200 border border-[var(--theme-border)] group hover:border-[var(--theme-border-focus)] active:scale-[0.99] cursor-pointer">
                                        <div className="flex items-center gap-4">
                                            <div className="p-2 rounded-lg bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] border border-[var(--theme-accent)]/20">
                                                <Package size={16} />
                                            </div>
                                            <div>
                                                <p className="font-bold text-[var(--theme-text-primary)] text-sm">{site.name}</p>
                                                <p className="text-xs text-[var(--theme-text-secondary)] font-mono">{site.type} • {site.staffCount} Staff</p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-mono font-bold text-[var(--theme-text-primary)] text-sm tabular-nums">{formatCompactNumber(site.revenue, { currency: currencySymbol })}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </WidgetErrorBoundary>
                </div>

                {/* KPIs */}
                <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <WidgetErrorBoundary title="Staff Efficiency">
                        <GlassKPICard
                            title="Staff Efficiency"
                            value={formatCompactNumber(metrics.totalEmployees > 0 ? metrics.totalNetworkRevenue / metrics.totalEmployees : 0, { currency: currencySymbol })}
                            sub="Rev. Per Employee"
                            icon={Users}
                            swatch="silk"
                        />
                    </WidgetErrorBoundary>
                    <WidgetErrorBoundary title="Active Staff">
                        <GlassKPICard
                            title="Active Staff"
                            value={metrics.activeEmployees || 0}
                            sub="Currently On-Site"
                            icon={Users}
                            swatch="slate"
                        />
                    </WidgetErrorBoundary>
                    <WidgetErrorBoundary title="Basket Size">
                        <GlassKPICard
                            title="Avg Basket Size"
                            value={avgBasketSize}
                            sub="Items Per Order"
                            icon={ShoppingBag}
                            swatch="graphite"
                        />
                    </WidgetErrorBoundary>
                    <WidgetErrorBoundary title="Inbound Velocity">
                        <GlassKPICard
                            title="Inbound Shipments"
                            value={metrics.inboundPOs || metrics.pendingPOs || 0}
                            sub="Pending Deliveries"
                            icon={Truck}
                            swatch="obsidian"
                            route="/procurement"
                        />
                    </WidgetErrorBoundary>
                </div>
            </div>
        </DashboardSection>
    );
};
