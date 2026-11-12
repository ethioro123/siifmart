import { TerritoryCharts } from '../dashboard/shared/TerritoryCharts';
import { DashboardLayout, DashboardHeader, DashboardMetrics } from '../dashboard/shared/DashboardLayout';
import { DASHBOARD_NAMES } from '../../utils/dashboardPresentation';
import { CountryBudgetReviews } from './CountryBudgetReviews';
import { CountryPayrollReviewQueue } from '../employees/CountryPayrollReviewQueue';
import React, { useState } from 'react';
import { CountryManagementLinks, CountryRegionComparison } from './CountryManagement';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react';
import { useTerritoryOverview } from '../../hooks/useTerritoryOverview';
import { useApprovalInbox } from '../../hooks/useApprovalInbox';
import { approvalSummaryLabel } from '../../utils/unifiedApprovalInbox';
import { facilityInspectionRoute } from '../../utils/territoryOverview';
import { getCountryProfile } from '../../utils/localization';
import type { RegionalOperatingSummaryRow } from '../../hooks/useRegionalOperatingSummary';
const control = 'ui-action ui-action--secondary max-w-full text-left';
export function TerritoryOverview({ mode }: { mode?: 'country' }) {
    const data = useTerritoryOverview(mode);
    const [facilityPage, setFacilityPage] = useState(0);
    const [facilitySearch, setFacilitySearch] = useState('');
    const matchingSites = data.sites.filter(site => `${site.name} ${site.code}`.toLowerCase().includes(facilitySearch.toLowerCase()));
    const page = Math.min(facilityPage, Math.max(0, Math.ceil(matchingSites.length / 25) - 1));
    const approvals = useApprovalInbox(true);
    const profile = getCountryProfile(data.country);
    const sum = (key: keyof Omit<RegionalOperatingSummaryRow, 'site_id'>) => data.rows.reduce((total, row) => total + row[key], 0);
    const title = mode === 'country' || (data.countryRole && !data.requestedRegion) ? DASHBOARD_NAMES.dashboard : DASHBOARD_NAMES.dashboard;
    const inspectionRow = data.inspection ? data.rows.find(row => row.site_id === data.inspection?.id) : undefined;
    return <DashboardLayout>
        <DashboardHeader title={data.requestedSite ? `Inspect facility: ${data.inspection?.name || 'Unavailable'}` : title} description={data.requestedSite ? 'Read-only facility detail. Your employee assignment and operational site have not changed.' : `${data.countryRole && !data.requestedRegion ? profile.name : data.regions[0]?.name || 'Assigned region'} · Performance, exceptions and approvals. No facility selection is required.`} actions={<button type="button" className={control} onClick={() => { data.refresh(); if (approvals.enabled) void approvals.refetch(); }}><RefreshCw size={16} />Refresh</button>} />
        {(data.requestedSite || data.requestedRegion) && <Link className={control} to={data.countryRole ? '/country-command' : '/regional-ops'}><ArrowLeft size={16} />Return to {data.countryRole ? DASHBOARD_NAMES.dashboard : DASHBOARD_NAMES.dashboard}</Link>}
        <section aria-label="Territory approvals" className="ui-panel space-y-3 p-4 sm:p-6">
            <h2 className="text-lg font-semibold">Your territory approvals</h2>
            <p className="text-sm">{!approvals.enabled ? 'No approval queues are assigned to this role.' : approvals.isError ? 'Approval totals are unavailable.' : approvals.data ? approvalSummaryLabel(approvals.data.total, approvals.data.unavailable) : 'Checking approvals…'}</p>
            <Link className={control} to="/approvals">Open approval inbox<ArrowRight size={16} aria-hidden="true" /></Link>
        </section>
        {mode === 'country' && <CountryManagementLinks role={data.user?.role} />}
        {data.error ? <p role="alert" className="ui-panel p-4 sm:p-6">This territory or facility is unavailable within your authorized scope. Refresh to retry.</p> : data.empty && !data.requestedSite ? <p className="ui-panel p-4 sm:p-6">No regions are configured for this territory.</p> : !data.complete ? <p role="status" className="ui-panel p-4 sm:p-6">Loading territory summaries…</p> : data.requestedSite ? <section className="ui-panel p-4 sm:p-6">
            <h2 className="font-semibold">{data.inspection?.code} · {data.inspection?.type} · {data.inspection?.status}</h2>
            {inspectionRow ? <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div><dt>Today sales ({profile.currency})</dt><dd>{inspectionRow.today_sales_total.toLocaleString()}</dd></div>
                <div><dt>Active staff</dt><dd>{inspectionRow.staff_count}</dd></div>
                <div><dt>Pending receiving jobs</dt><dd>{inspectionRow.pending_receives}</dd></div>
                <div><dt>Low-stock items</dt><dd>{inspectionRow.low_stock_count}</dd></div>
            </dl> : <p className="mt-3 text-sm">No regional operating summary is available for this facility.</p>}
        </section> : <>
            {mode === 'country' ? <DashboardMetrics items={[[`Today sales (${profile.currency})`, sum('today_sales_total').toLocaleString()], ['Regional facility staff', sum('staff_count')], ['Pending receiving jobs', sum('pending_receives')], ['Low-stock items', sum('low_stock_count')]].map(([label,value])=>({label:String(label),value}))} /> : <dl aria-label="Regional metrics" className="ui-panel grid min-w-0 grid-cols-2 gap-x-4 gap-y-5 p-4 sm:grid-cols-4 sm:gap-x-6 sm:p-6">
                {[[`Today sales (${profile.currency})`, sum('today_sales_total')], ['Facility staff', sum('staff_count')], ['Pending receiving', sum('pending_receives')], ['Low-stock items', sum('low_stock_count')]].map(([label, value]) => <div key={String(label)} className="min-w-0"><dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt><dd className="mt-1 break-words text-2xl font-semibold tabular-nums">{Number(value).toLocaleString()}</dd></div>)}
            </dl>}

            <TerritoryCharts data={data} currency={profile.currencyCode} />
            {mode === 'country' && <><CountryBudgetReviews regions={data.regions} country={data.country} /><CountryPayrollReviewQueue country={data.country} sites={data.sites} /></>}
            {mode === 'country' ? <CountryRegionComparison data={data} currency={profile.currency} /> : <section aria-label="Regional coverage" className="ui-panel space-y-3 p-4 sm:p-6"><h2 className="text-lg font-semibold">{data.countryRole ? 'Regions' : 'Your region'}</h2>
                {!data.regions.length && <p>No regional administrations are available in this territory.</p>}
                <div className="flex flex-wrap gap-3">{data.regions.map(region => <Link className={control} key={region.code} to={`/regional-ops?regionCode=${encodeURIComponent(region.code)}`}><span className="min-w-0 break-words">{region.name} · {region.status}</span><ArrowRight size={16} aria-hidden="true" className="shrink-0" /></Link>)}</div>
            </section>}
            <details className="ui-panel p-4 sm:p-6"><summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">Inspect a facility ({data.sites.length})</summary><section aria-label="Facility inspection" className="space-y-3 pt-3"><p className="text-sm text-[var(--theme-text-secondary)]">Optional detail for a specific store, warehouse or office.</p>
                <label className="block text-sm">Find a facility<input type="search" value={facilitySearch} onChange={event => { setFacilitySearch(event.target.value); setFacilityPage(0); }} className="ui-input mt-2 block w-full" /></label>
                {!matchingSites.length && <p>No matching facilities.</p>}
                <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">{matchingSites.slice(page * 25, (page + 1) * 25).map(site => <Link key={site.id} to={facilityInspectionRoute(site.id)} className="flex min-h-11 min-w-0 items-center justify-between gap-3 border-t border-[var(--theme-border)] py-3 text-sm hover:text-[var(--theme-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"><span className="min-w-0 break-words">{site.name}<span className="block text-xs text-[var(--theme-text-secondary)]">{site.code} · {site.type}</span></span><ArrowRight size={16} aria-hidden="true" className="shrink-0" /></Link>)}</div>
                {matchingSites.length > 25 && <nav aria-label="Facility pages" className="flex items-center gap-3"><button className={control} disabled={page === 0} onClick={() => setFacilityPage(page - 1)}>Previous</button><span className="text-sm">Page {page + 1} of {Math.ceil(matchingSites.length / 25)}</span><button className={control} disabled={(page + 1) * 25 >= matchingSites.length} onClick={() => setFacilityPage(page + 1)}>Next</button></nav>}
            </section></details>
            {(!data.countryRole || data.requestedRegion) && <Link className={control} to={`/regional-ops?desk=operations${data.requestedRegion ? `&regionCode=${encodeURIComponent(data.requestedRegion)}` : ''}`}>Open regional operations<ArrowRight size={16} /></Link>}
        </>}
    </DashboardLayout>;
}
