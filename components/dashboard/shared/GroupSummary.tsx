import React from 'react';
import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    Globe,
    Package,
    ShieldAlert,
    Truck,
    Users,
} from 'lucide-react';
import type { useGroupCommand } from '../../../hooks/useGroupCommand';
import { summarizeOperatingRows, type OperatingRiskLevel } from '../../../utils/dashboardAnalytics';
import { ChartExplorer } from './ChartExplorer';
import { DashboardMetrics, DashboardPanel } from './DashboardLayout';

function riskBadgeProps(level: OperatingRiskLevel) {
    if (level === 'attention') {
        return {
            label: 'Attention needed',
            icon: ShieldAlert,
            cls: 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]',
        };
    }
    if (level === 'watch') {
        return {
            label: 'Watch',
            icon: AlertTriangle,
            cls: 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]',
        };
    }
    return {
        label: 'Operating normally',
        icon: CheckCircle2,
        cls: 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]',
    };
}

export function GroupSummary({ group }: { group: ReturnType<typeof useGroupCommand> }) {
    if (!group.enabled) return null;

    const evaluated = group.countries.map(item => {
        const ready = item.query.isSuccess && Boolean(item.query.data);
        const regions = item.query.data?.regions || [];
        const rows = item.query.data?.rows || [];
        const rollup = ready ? summarizeOperatingRows(rows, regions) : null;
        return { ...item, ready, regions, rows, rollup };
    });

    const active = evaluated.filter(item => item.ready && item.regions.length > 0 && item.rollup);
    const allSucceeded = evaluated.length > 0 && evaluated.every(item => item.ready);

    // Non-currency group pulse only (never sums or converts currencies across borders)
    const totalRegions = active.reduce((sum, item) => sum + item.regions.length, 0);
    const totalStaff = active.reduce((sum, item) => sum + (item.rollup?.staffCount || 0), 0);
    const totalOpenRegisters = active.reduce((sum, item) => sum + (item.rollup?.openRegisters || 0), 0);
    const totalBacklog = active.reduce((sum, item) => sum + (item.rollup?.totalBacklog || 0), 0);
    const totalRiskFlags = active.reduce(
        (sum, item) => sum + (item.rollup?.varianceShiftCount || 0) + (item.rollup?.escalatedPoCount || 0),
        0
    );

    return (
        <section aria-label="Country operating figures" className="space-y-5">
            {allSucceeded && active.length > 0 && (
                <DashboardMetrics
                    columns={4}
                    items={[
                        {
                            label: 'Active sovereign markets',
                            value: `${active.length} / ${evaluated.length}`,
                            detail: `${totalRegions} configured ${totalRegions === 1 ? 'region' : 'regions'}`,
                            icon: Globe,
                        },
                        {
                            label: 'Total facility workforce',
                            value: totalStaff.toLocaleString(),
                            detail: `${totalOpenRegisters.toLocaleString()} open POS registers`,
                            icon: Users,
                        },
                        {
                            label: 'Cross-market fulfilment queue',
                            value: totalBacklog.toLocaleString(),
                            detail: 'Active picks, packs & receiving jobs',
                            icon: Truck,
                            status: totalBacklog > 0 ? 'info' : 'normal',
                        },
                        {
                            label: 'Governance & LP escalations',
                            value: totalRiskFlags.toLocaleString(),
                            detail: 'Cash variances + POs above regional caps',
                            icon: ShieldAlert,
                            status: totalRiskFlags > 0 ? 'danger' : 'success',
                            trend: totalRiskFlags > 0 ? 'Review required' : 'Clear',
                        },
                    ]}
                />
            )}

            {allSucceeded && (
                <ChartExplorer
                    title="Operating comparison"
                    description="Country operating counts and percentages are compared separately. Financial figures retain each country’s own currency below."
                    datasets={[
                        {
                            id: 'receiving',
                            label: 'Pending receiving jobs',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.pendingReceives,
                            })),
                        },
                        {
                            id: 'backlog',
                            label: 'Total fulfilment backlog',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.totalBacklog,
                            })),
                        },
                        {
                            id: 'stockHealth',
                            label: 'Inventory health',
                            unit: '%',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.stockHealthPct ?? 0,
                            })),
                        },
                        {
                            id: 'stock',
                            label: 'Low-stock items',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.lowStock,
                            })),
                        },
                        {
                            id: 'stockouts',
                            label: 'Out-of-stock SKUs',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.outOfStock,
                            })),
                        },
                        {
                            id: 'reviews',
                            label: 'POs requiring country review',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.escalatedPoCount,
                            })),
                        },
                        {
                            id: 'variances',
                            label: 'Cash variance shifts',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.varianceShiftCount,
                            })),
                        },
                        {
                            id: 'overrides',
                            label: '24h override rate',
                            unit: '%',
                            values: active.map(item => ({
                                name: item.country.name,
                                value: item.rollup!.overrideRatePct,
                            })),
                        },
                    ]}
                />
            )}

            <h2 className="text-lg font-semibold">Across countries</h2>
            <div className="grid gap-5 xl:grid-cols-2">
                {evaluated.map(({ country, query, regions, rollup }) => {
                    const badge = rollup ? riskBadgeProps(rollup.riskLevel) : null;
                    const BadgeIcon = badge?.icon;

                    return (
                        <DashboardPanel
                            key={country.code}
                            aria-label={`${country.name} figures`}
                            className="space-y-4"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Building2 size={16} aria-hidden="true" className="text-[var(--theme-text-secondary)] shrink-0" />
                                    <h3 className="font-semibold text-[var(--theme-text-primary)]">
                                        {country.name} · {country.currencyCode}
                                    </h3>
                                </div>
                                {badge && BadgeIcon && regions.length > 0 && (
                                    <span
                                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badge.cls}`}
                                    >
                                        <BadgeIcon size={12} aria-hidden="true" />
                                        {badge.label}
                                    </span>
                                )}
                            </div>

                            {query.isError ? (
                                <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">
                                    Country figures are unavailable. Refresh to retry.
                                </p>
                            ) : !query.isSuccess || !rollup ? (
                                <p role="status" className="text-sm text-[var(--theme-text-secondary)]">
                                    Loading country figures…
                                </p>
                            ) : !regions.length ? (
                                <p className="text-sm text-[var(--theme-text-secondary)]">No regions are configured.</p>
                            ) : (
                                <>
                                    <DashboardMetrics
                                        surface={false}
                                        columns={2}
                                        items={[
                                            {
                                                label: `Today sales (${country.currencyCode})`,
                                                value: rollup.todaySales.toLocaleString(),
                                                detail: rollup.todaySalesCount > 0
                                                    ? `${rollup.todaySalesCount.toLocaleString()} tx · Avg ${rollup.avgBasket.toLocaleString()}`
                                                    : 'No sales recorded today',
                                            },
                                            {
                                                label: `Month sales (${country.currencyCode})`,
                                                value: rollup.monthlySales.toLocaleString(),
                                                detail: `PO spend: ${rollup.monthlyPoSpend.toLocaleString()} ${country.currencyCode}`,
                                            },
                                            {
                                                label: `Inventory value (${country.currencyCode})`,
                                                value: rollup.inventoryValue.toLocaleString(),
                                                detail: rollup.stockHealthPct !== null
                                                    ? `${rollup.stockHealthPct}% optimal · ${rollup.outOfStock} out of stock`
                                                    : `${rollup.lowStock} low stock`,
                                                icon: Package,
                                                status: rollup.outOfStock > 0 ? 'danger' : rollup.lowStock > 0 ? 'warning' : 'success',
                                            },
                                            {
                                                label: 'Regions & staff',
                                                value: `${regions.length} ${regions.length === 1 ? 'region' : 'regions'}`,
                                                detail: `${rollup.staffCount.toLocaleString()} staff · ${rollup.openRegisters} open tills`,
                                                icon: Users,
                                            },
                                        ]}
                                    />

                                    {rollup.monthlyBudget > 0 && rollup.budgetUtilizationPct !== null && (
                                        <div className="space-y-1.5 rounded-xl bg-[var(--theme-bg-subtle)] p-3">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="text-[var(--theme-text-secondary)]">
                                                    Regional PO budget utilization
                                                </span>
                                                <span className="font-mono font-semibold tabular-nums text-[var(--theme-text-primary)]">
                                                    {rollup.monthlyPoSpend.toLocaleString()} / {rollup.monthlyBudget.toLocaleString()} {country.currencyCode} ({rollup.budgetUtilizationPct}%)
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--theme-border)]">
                                                <div
                                                    className={`h-full rounded-full ${
                                                        rollup.budgetUtilizationPct > 100
                                                            ? 'bg-[var(--theme-status-danger)]'
                                                            : rollup.budgetUtilizationPct >= 85
                                                            ? 'bg-[var(--theme-status-warning)]'
                                                            : 'bg-[var(--theme-accent)]'
                                                    }`}
                                                    style={{ width: `${Math.min(100, Math.max(0, rollup.budgetUtilizationPct))}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <dl className="grid grid-cols-3 gap-3 border-t border-[var(--theme-border)] pt-3 text-xs">
                                        <div>
                                            <dt className="text-[var(--theme-text-secondary)]">Pending receiving</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[var(--theme-text-primary)]">
                                                {rollup.pendingReceives.toLocaleString()}
                                                <span className="ml-1 font-normal text-[var(--theme-text-secondary)]">
                                                    ({rollup.pendingPicks}P/{rollup.inProgressPacks}K)
                                                </span>
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-[var(--theme-text-secondary)]">Escalated POs</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[var(--theme-text-primary)]">
                                                {rollup.escalatedPoCount.toLocaleString()}
                                                <span className="ml-1 font-normal text-[var(--theme-text-secondary)]">
                                                    / {rollup.pendingPoCount + rollup.escalatedPoCount}
                                                </span>
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-[var(--theme-text-secondary)]">Variances / Overrides</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[var(--theme-text-primary)]">
                                                {rollup.varianceShiftCount.toLocaleString()}
                                                <span className="ml-1 font-normal text-[var(--theme-text-secondary)]">
                                                    · {rollup.overrideRatePct}%
                                                </span>
                                            </dd>
                                        </div>
                                    </dl>
                                </>
                            )}
                        </DashboardPanel>
                    );
                })}
            </div>
        </section>
    );
}
