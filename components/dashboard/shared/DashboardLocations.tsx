import React, { useMemo, useState } from 'react';
import { AlertTriangle, Building2, ChevronRight, ShieldAlert } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import Modal from '../../Modal';
import { StoreOperatingResults } from '../../store-financials/StoreOperatingResults';
import { canViewStoreFinancials } from '../../../utils/storeFinancialRoles';
import { DashboardPanel, dashboardControlClass } from './DashboardLayout';
import type { useDashboardData } from '../../../hooks/useDashboardData';
import { hasPermission } from '../../../utils/permissions';
import { getCountryProfile } from '../../../utils/localization';
import { summarizeOperatingRows } from '../../../utils/dashboardAnalytics';

type SiteTypeFilter = 'all' | 'store' | 'warehouse';

function matchesTypeFilter(siteType: string | undefined, filter: SiteTypeFilter): boolean {
    if (filter === 'all') return true;
    const normalized = (siteType || '').toLowerCase();
    if (filter === 'store') return normalized.includes('store') || normalized.includes('retail');
    return normalized.includes('warehouse') || normalized.includes('distribution');
}

export function DashboardLocations({ data }: { data: ReturnType<typeof useDashboardData> }) {
    const [params, setParams] = useSearchParams();
    const [page, setPage] = useState(0);
    const [search, setSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState<SiteTypeFilter>('all');

    const sites = data.territorial ? data.territory.sites : data.workplace.site ? [data.workplace.site] : [];
    const profile = getCountryProfile(data.country);
    const canSeeMoney = hasPermission(data.user?.role, 'VIEW_REVENUE');

    const rowBySiteId = useMemo(() => {
        const map = new Map<string, (typeof data.rows)[number]>();
        for (const row of data.rows) {
            map.set(row.site_id, row);
        }
        return map;
    }, [data.rows]);

    const matching = useMemo(
        () =>
            sites.filter(
                site =>
                    matchesTypeFilter(site.type, typeFilter) &&
                    `${site.name} ${site.code}`.toLowerCase().includes(search.toLowerCase())
            ),
        [sites, typeFilter, search]
    );

    const site = params.get('inspectSite')
        ? sites.find(candidate => candidate.id === params.get('inspectSite'))
        : undefined;
    const region = params.get('inspectRegion')
        ? data.territory.regions.find(candidate => candidate.code === params.get('inspectRegion'))
        : undefined;
    const requested = Boolean(params.get('inspectSite') || params.get('inspectRegion'));

    const open = (key: 'inspectSite' | 'inspectRegion', value: string) => {
        const next = new URLSearchParams();
        next.set(key, value);
        setParams(next);
    };
    const close = () => setParams(new URLSearchParams(), { replace: true });

    const row = site ? rowBySiteId.get(site.id) : undefined;
    const siteRollup = row ? summarizeOperatingRows([row]) : null;

    const regionSites = useMemo(
        () => (region ? sites.filter(candidate => candidate.region_code === region.code) : []),
        [region, sites]
    );
    const regionRollup = useMemo(() => {
        if (!region) return null;
        const matchedSummary = data.territory.regionalSummaries.find(
            item => item.region.code === region.code
        );
        const regionRows = matchedSummary
            ? matchedSummary.rows
            : data.rows.filter(candidate => regionSites.some(s => s.id === candidate.site_id));
        return summarizeOperatingRows(regionRows, [region]);
    }, [region, data.territory.regionalSummaries, data.rows, regionSites]);

    const currentPage = Math.min(page, Math.max(0, Math.ceil(matching.length / 25) - 1));

    return (
        <>
            <details>
                <summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">
                    Locations ({sites.length})
                </summary>
                <DashboardPanel className="mt-3 space-y-4">
                    {data.territorial && data.territory.regions.length > 0 && (
                        <div className="space-y-2">
                            <p className="text-xs font-medium text-[var(--theme-text-secondary)]">Inspect a region</p>
                            <div className="flex flex-wrap gap-2">
                                {data.territory.regions.map(r => (
                                    <button
                                        key={r.code}
                                        type="button"
                                        className={dashboardControlClass}
                                        onClick={() => open('inspectRegion', r.code)}
                                    >
                                        <Building2 size={14} aria-hidden="true" />
                                        <span>{r.name}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <label className="block flex-1 text-sm">
                            Find a facility
                            <input
                                type="search"
                                value={search}
                                onChange={event => {
                                    setSearch(event.target.value);
                                    setPage(0);
                                }}
                                placeholder="Search by name or facility code…"
                                className="mt-2 block min-h-11 w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] px-3 focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                            />
                        </label>
                        <div role="group" aria-label="Filter locations by type" className="flex flex-wrap gap-1.5">
                            {(
                                [
                                    ['all', 'All'],
                                    ['store', 'Stores'],
                                    ['warehouse', 'Warehouses'],
                                ] as const
                            ).map(([value, label]) => (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={typeFilter === value}
                                    onClick={() => {
                                        setTypeFilter(value);
                                        setPage(0);
                                    }}
                                    className={`${dashboardControlClass} ${
                                        typeFilter === value ? 'bg-[var(--theme-bg-card)] font-semibold' : ''
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        {matching.slice(currentPage * 25, currentPage * 25 + 25).map(candidate => {
                            const candidateRow = rowBySiteId.get(candidate.id);
                            const hasVariance = (candidateRow?.variance_shift_count || 0) > 0;
                            const hasStockout = (candidateRow?.out_of_stock_count || 0) > 0;
                            return (
                                <button
                                    key={candidate.id}
                                    type="button"
                                    className={`${dashboardControlClass} justify-between text-left`}
                                    onClick={() => open('inspectSite', candidate.id)}
                                >
                                    <span className="min-w-0">
                                        <span className="block truncate font-medium">{candidate.name}</span>
                                        <span className="block text-xs text-[var(--theme-text-secondary)]">
                                            {candidate.code} · {candidate.type}
                                        </span>
                                    </span>
                                    <span className="flex items-center gap-2 shrink-0">
                                        {hasVariance && (
                                            <span
                                                title="Cash variance flagged"
                                                className="inline-flex items-center gap-1 rounded-full bg-[var(--theme-status-danger-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--theme-status-danger-text)]"
                                            >
                                                <ShieldAlert size={11} aria-hidden="true" />
                                                Variance
                                            </span>
                                        )}
                                        {!hasVariance && hasStockout && (
                                            <span
                                                title="Out-of-stock SKUs"
                                                className="inline-flex items-center gap-1 rounded-full bg-[var(--theme-status-warning-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--theme-status-warning-text)]"
                                            >
                                                <AlertTriangle size={11} aria-hidden="true" />
                                                Stockout
                                            </span>
                                        )}
                                        <ChevronRight size={16} aria-hidden="true" />
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {!matching.length && <p className="text-sm text-[var(--theme-text-secondary)]">No matching facilities.</p>}
                    {matching.length > 25 && (
                        <nav aria-label="Location pages" className="flex items-center gap-3">
                            <button
                                type="button"
                                className={dashboardControlClass}
                                disabled={!currentPage}
                                onClick={() => setPage(currentPage - 1)}
                            >
                                Previous
                            </button>
                            <span className="text-sm">Page {currentPage + 1}</span>
                            <button
                                type="button"
                                className={dashboardControlClass}
                                disabled={(currentPage + 1) * 25 >= matching.length}
                                onClick={() => setPage(currentPage + 1)}
                            >
                                Next
                            </button>
                        </nav>
                    )}
                </DashboardPanel>
            </details>

            <Modal isOpen={requested} onClose={close} title={site?.name || region?.name || 'Location unavailable'} size="lg">
                {!site && !region ? (
                    <p role="alert">This location is unavailable within your authorised scope.</p>
                ) : site ? (
                    <div className="space-y-4">
                        <p className="text-sm font-medium">
                            {site.code} · {site.type} · {site.status}
                        </p>
                        <p className="text-sm text-[var(--theme-text-secondary)]">
                            Read-only location detail. Your workplace assignment has not changed.
                        </p>
                        {site.type === 'Store' && data.user && canViewStoreFinancials(data.user.role) && (
                            <StoreOperatingResults key={site.id} siteId={site.id} country={data.country} userId={data.user.id} role={data.user.role} />
                        )}
                        {siteRollup ? (
                            <dl className="grid grid-cols-2 gap-4 rounded-xl bg-[var(--theme-bg-subtle)] p-4 text-sm sm:grid-cols-3">
                                {canSeeMoney && (
                                    <>
                                        <div>
                                            <dt className="text-xs text-[var(--theme-text-secondary)]">Today sales ({profile.currencyCode})</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                                {siteRollup.todaySales.toLocaleString()} ({siteRollup.todaySalesCount} tx)
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs text-[var(--theme-text-secondary)]">Month sales ({profile.currencyCode})</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                                {siteRollup.monthlySales.toLocaleString()}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs text-[var(--theme-text-secondary)]">Inventory value ({profile.currencyCode})</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                                {siteRollup.inventoryValue.toLocaleString()}
                                            </dd>
                                        </div>
                                    </>
                                )}
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Active staff</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">{siteRollup.staffCount}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Open registers</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">{siteRollup.openRegisters}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Stock health</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                        {siteRollup.stockHealthPct !== null ? `${siteRollup.stockHealthPct}%` : '—'} · {siteRollup.lowStock} low / {siteRollup.outOfStock} OOS
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Pending receiving</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                        {siteRollup.pendingReceives} ({siteRollup.pendingPicks}P / {siteRollup.inProgressPacks}K)
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Pending / escalated POs</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                        {siteRollup.pendingPoCount + siteRollup.escalatedPoCount} ({siteRollup.escalatedPoCount} escalated)
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Variances / 24h overrides</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                        {siteRollup.varianceShiftCount} · {siteRollup.overrideRatePct}%
                                    </dd>
                                </div>
                            </dl>
                        ) : (
                            <p className="text-sm text-[var(--theme-text-secondary)]">
                                Operating evidence is unavailable for this facility.
                            </p>
                        )}
                    </div>
                ) : (
                    <div className="space-y-4">
                        <p className="text-sm font-medium">
                            {region?.code} · {region?.country} · {region?.status}
                        </p>
                        <p className="text-xs text-[var(--theme-text-secondary)]">
                            Regional PO limit: {region?.default_currency || profile.currencyCode}{' '}
                            {region?.autonomous_po_limit?.toLocaleString() ?? 'Not configured'}
                            {region?.monthly_procurement_budget
                                ? ` · Monthly cap: ${region.monthly_procurement_budget.toLocaleString()}`
                                : ''}
                        </p>
                        {regionRollup && (
                            <dl className="grid grid-cols-2 gap-4 rounded-xl bg-[var(--theme-bg-subtle)] p-4 text-sm sm:grid-cols-3">
                                {canSeeMoney && (
                                    <>
                                        <div>
                                            <dt className="text-xs text-[var(--theme-text-secondary)]">Today sales ({profile.currencyCode})</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                                {regionRollup.todaySales.toLocaleString()}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs text-[var(--theme-text-secondary)]">Month sales ({profile.currencyCode})</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                                {regionRollup.monthlySales.toLocaleString()}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs text-[var(--theme-text-secondary)]">Monthly PO spend</dt>
                                            <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                                {regionRollup.monthlyPoSpend.toLocaleString()}
                                                {regionRollup.budgetUtilizationPct !== null
                                                    ? ` (${regionRollup.budgetUtilizationPct}%)`
                                                    : ''}
                                            </dd>
                                        </div>
                                    </>
                                )}
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Facilities</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">{regionSites.length}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Active staff & tills</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                        {regionRollup.staffCount} · {regionRollup.openRegisters} tills
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Stock health</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                                        {regionRollup.stockHealthPct !== null ? `${regionRollup.stockHealthPct}%` : '—'} ({regionRollup.outOfStock} OOS)
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Fulfilment backlog</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">{regionRollup.totalBacklog}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Escalated POs</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">{regionRollup.escalatedPoCount}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-[var(--theme-text-secondary)]">Cash variances</dt>
                                    <dd className="mt-0.5 font-mono font-semibold tabular-nums">{regionRollup.varianceShiftCount}</dd>
                                </div>
                            </dl>
                        )}
                        {regionSites.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-xs font-medium text-[var(--theme-text-secondary)]">
                                    Facilities in {region?.name} ({regionSites.length})
                                </p>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {regionSites.slice(0, 12).map(candidate => (
                                        <button
                                            key={candidate.id}
                                            type="button"
                                            className={`${dashboardControlClass} justify-between text-left text-xs`}
                                            onClick={() => open('inspectSite', candidate.id)}
                                        >
                                            <span className="truncate">
                                                {candidate.name} · {candidate.code}
                                            </span>
                                            <ChevronRight size={14} aria-hidden="true" className="shrink-0" />
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Modal>
        </>
    );
}
