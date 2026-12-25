import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
    Activity,
    Banknote,
    FileCheck,
    Package,
    RefreshCw,
    ShieldAlert,
    Truck,
    Users,
} from 'lucide-react';
import { ExistingDashboardContent } from '../components/dashboard/shared/ExistingDashboardContent';
import { useDashboardData } from '../hooks/useDashboardData';
import { useApprovalInbox } from '../hooks/useApprovalInbox';
import { getCountryProfile } from '../utils/localization';
import { hasPermission } from '../utils/permissions';
import { approvalSummaryLabel } from '../utils/unifiedApprovalInbox';
import { OVERRIDE_BREACH_THRESHOLD_PCT, summarizeOperatingRows } from '../utils/dashboardAnalytics';
import {
    DashboardLayout,
    DashboardHeader,
    DashboardMetrics,
    DashboardPanel,
    dashboardControlClass,
    type DashboardMetricItem,
} from '../components/dashboard/shared/DashboardLayout';
import { DashboardCharts } from '../components/dashboard/shared/DashboardCharts';
import { DashboardWork } from '../components/dashboard/shared/DashboardWork';
import { DashboardLocations } from '../components/dashboard/shared/DashboardLocations';
import { GroupSummary } from '../components/dashboard/shared/GroupSummary';
import { ExecutiveAttentionStrip } from '../components/dashboard/shared/ExecutiveAttentionStrip';
import { CountryBudgetReviews } from '../components/regional-ops/CountryBudgetReviews';
import { CountryPayrollReviewQueue } from '../components/employees/CountryPayrollReviewQueue';

export default function Dashboard() {
    const data = useDashboardData();
    const approvals = useApprovalInbox(true);
    const profile = getCountryProfile(data.country);
    const storeDashboard =
        data.workplace.allowed &&
        data.workplace.site?.type === 'Store' &&
        hasPermission(data.user?.role, 'VIEW_POS_DASHBOARD');
    const money = hasPermission(data.user?.role, 'VIEW_REVENUE');

    const summary = useMemo(
        () => summarizeOperatingRows(data.rows, data.territory.regions),
        [data.rows, data.territory.regions]
    );

    const facilityCount = data.territorial
        ? data.territory.sites.length
        : data.workplace.site
        ? 1
        : 0;

    const primaryMetrics: DashboardMetricItem[] = [
        ...(money
            ? [
                  {
                      label: `Today sales (${profile.currencyCode})`,
                      value: summary.todaySales.toLocaleString(),
                      detail:
                          summary.todaySalesCount > 0
                              ? `${summary.todaySalesCount.toLocaleString()} tx · Avg ${summary.avgBasket.toLocaleString()}`
                              : 'Observed daily sales total',
                      icon: Banknote,
                  },
                  {
                      label: `Month sales (${profile.currencyCode})`,
                      value: summary.monthlySales.toLocaleString(),
                      detail:
                          summary.monthlyBudget > 0 && summary.budgetUtilizationPct !== null
                              ? `PO spend ${summary.monthlyPoSpend.toLocaleString()} (${summary.budgetUtilizationPct}% of cap)`
                              : `PO spend: ${summary.monthlyPoSpend.toLocaleString()} ${profile.currencyCode}`,
                      icon: Activity,
                      status:
                          summary.budgetUtilizationPct !== null && summary.budgetUtilizationPct > 100
                              ? ('danger' as const)
                              : summary.budgetUtilizationPct !== null && summary.budgetUtilizationPct >= 85
                              ? ('warning' as const)
                              : ('normal' as const),
                  },
              ]
            : []),
        {
            label: 'Active facility staff',
            value: summary.staffCount.toLocaleString(),
            detail: `${summary.openRegisters.toLocaleString()} open registers · ${facilityCount} ${facilityCount === 1 ? 'facility' : 'facilities'}`,
            icon: Users,
        },
        {
            label: 'Pending receiving',
            value: summary.pendingReceives.toLocaleString(),
            detail: `${summary.pendingPicks.toLocaleString()} picks · ${summary.inProgressPacks.toLocaleString()} packs`,
            icon: Truck,
        },
    ];

    const operationalMetrics: DashboardMetricItem[] = [
        {
            label: 'Low-stock items',
            value: summary.lowStock.toLocaleString(),
            detail:
                summary.stockHealthPct !== null
                    ? `${summary.stockHealthPct}% optimal · ${summary.outOfStock.toLocaleString()} out of stock`
                    : `${summary.outOfStock.toLocaleString()} out of stock`,
            icon: Package,
            status: summary.outOfStock > 0 ? 'danger' : summary.lowStock > 0 ? 'warning' : 'success',
            trend: summary.stockHealthPct !== null ? `${summary.stockHealthPct}% healthy` : undefined,
        },
        {
            label: 'Pending PO reviews',
            value: (summary.pendingPoCount + summary.escalatedPoCount).toLocaleString(),
            detail: `${summary.escalatedPoCount.toLocaleString()} above regional limits`,
            icon: FileCheck,
            status: summary.escalatedPoCount > 0 ? 'warning' : 'normal',
        },
        {
            label: 'Shifts with variance',
            value: summary.varianceShiftCount.toLocaleString(),
            detail:
                summary.sales24h > 0
                    ? `${summary.overrides24h.toLocaleString()} overrides / 24h (${summary.overrideRatePct}%)`
                    : `${summary.overrides24h.toLocaleString()} overrides / 24h`,
            icon: ShieldAlert,
            status:
                summary.varianceShiftCount > 0 || (summary.sales24h > 0 && summary.overrideRatePct >= OVERRIDE_BREACH_THRESHOLD_PCT)
                    ? 'danger'
                    : 'success',
            trend: summary.varianceShiftCount > 0 ? 'Audit required' : 'Clear',
        },
        money
            ? {
                  label: `Inventory value (${profile.currencyCode})`,
                  value: summary.inventoryValue.toLocaleString(),
                  detail: `${summary.totalSkus.toLocaleString()} SKUs tracked`,
                  icon: Package,
              }
            : {
                  label: 'POs above regional limits',
                  value: summary.escalatedPoCount.toLocaleString(),
                  detail: `${summary.totalSkus.toLocaleString()} SKUs tracked`,
                  icon: FileCheck,
              },
    ];

    const refresh = () => {
        data.refresh();
        if (approvals.enabled) void approvals.refetch();
    };

    return (
        <DashboardLayout>
            <DashboardHeader
                title="Dashboard"
                description={`${profile.name} · ${data.scopeLabel}`}
                actions={
                    <button type="button" className={dashboardControlClass} onClick={refresh}>
                        <RefreshCw size={15} aria-hidden="true" />
                        <span>Refresh</span>
                    </button>
                }
            />
            {approvals.enabled && (
                <DashboardPanel
                    aria-label="Your approvals"
                    className="flex flex-wrap items-center justify-between gap-4"
                >
                    <div>
                        <h2 className="font-semibold">Your approvals</h2>
                        <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">
                            {approvals.isError
                                ? 'Approval totals are unavailable.'
                                : approvals.data
                                ? approvalSummaryLabel(approvals.data.total, approvals.data.unavailable)
                                : 'Checking approvals…'}
                        </p>
                    </div>
                    <Link className={dashboardControlClass} to="/approvals">
                        Review approvals
                    </Link>
                </DashboardPanel>
            )}
            {!storeDashboard &&
                (data.error ? (
                    <p role="alert">Operating figures are unavailable. Refresh to retry.</p>
                ) : data.complete ? (
                    <>
                        <DashboardMetrics items={primaryMetrics} />
                        <ExecutiveAttentionStrip
                            summary={summary}
                            facilityCount={facilityCount}
                            scopeLabel={data.scopeLabel}
                        />
                        {data.territorial && (
                            <p className="text-xs text-[var(--theme-text-secondary)]">
                                Operating figures cover facilities assigned to regions. Unassigned headquarters figures are excluded.
                            </p>
                        )}
                        <DashboardCharts data={data} currency={profile.currencyCode} />
                        <DashboardMetrics items={operationalMetrics} />
                    </>
                ) : (
                    <p role="status">
                        {data.territorial && data.territory.empty
                            ? 'No regional operating figures are configured for this scope.'
                            : !data.territorial && data.workplace.assigned && !data.workplace.allowed
                            ? 'Operating figures are available to facility and regional leadership. Use Your work below to open your assigned modules.'
                            : data.workplace.assigned && !data.workplace.region && !data.territorial
                            ? 'Operating figures require an assigned facility with a configured region.'
                            : data.territorial || (data.workplace.allowed && Boolean(data.workplace.region))
                            ? 'Loading authorised operating figures…'
                            : 'A workplace assignment is required for operating figures.'}
                    </p>
                ))}
            <GroupSummary group={data.group} />
            {data.countryWide && data.complete && (
                <CountryBudgetReviews regions={data.territory.regions} country={data.country} />
            )}
            {data.countryWide && (
                <CountryPayrollReviewQueue country={data.country} sites={data.territory.sites} />
            )}
            <ExistingDashboardContent data={data} />
            <DashboardWork role={data.user?.role} />
            {data.complete && <DashboardLocations data={data} />}
        </DashboardLayout>
    );
}
