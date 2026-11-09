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
const control = 'min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2 border border-[var(--theme-border)] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]';
export function TerritoryOverview({ mode }: { mode?: 'country' }) {
    const data = useTerritoryOverview(mode);
    const [facilityPage, setFacilityPage] = useState(0);
    const [facilitySearch, setFacilitySearch] = useState('');
    const matchingSites = data.sites.filter(site => `${site.name} ${site.code}`.toLowerCase().includes(facilitySearch.toLowerCase()));
    const page = Math.min(facilityPage, Math.max(0, Math.ceil(matchingSites.length / 25) - 1));
    const approvals = useApprovalInbox(true);
    const profile = getCountryProfile(data.country);
    const sum = (key: keyof Omit<RegionalOperatingSummaryRow, 'site_id'>) => data.rows.reduce((total, row) => total + row[key], 0);
    const title = mode === 'country' ? `${profile.name} Country Command` : data.countryRole && !data.requestedRegion ? `${profile.name} country overview` : `${data.regions[0]?.name || 'Regional'} overview`;
    const inspectionRow = data.inspection ? data.rows.find(row => row.site_id === data.inspection?.id) : undefined;
    return <main className="mx-auto max-w-7xl space-y-6 pb-8 text-[var(--theme-text-primary)]">
        <header className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-2xl font-semibold">{data.requestedSite ? `Inspect facility: ${data.inspection?.name || 'Unavailable'}` : title}</h1>
                <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">{data.requestedSite ? 'Read-only facility detail. Your employee assignment and operational site have not changed.' : 'Performance, exceptions and approvals across your territory. No facility selection is required.'}</p></div>
            <button type="button" className={control} onClick={() => { data.refresh(); if (approvals.enabled) void approvals.refetch(); }}><RefreshCw size={16} />Refresh</button>
        </header>
        {(data.requestedSite || data.requestedRegion) && <Link className={control} to={data.countryRole ? '/country-command' : '/regional-ops'}><ArrowLeft size={16} />Return to {data.countryRole ? 'country' : 'regional'} overview</Link>}
        <section aria-label="Territory approvals" className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5 space-y-3">
            <h2 className="text-lg font-semibold">Your territory approvals</h2>
            <p className="text-sm">{!approvals.enabled ? 'No approval queues are assigned to this role.' : approvals.isError ? 'Approval totals are unavailable.' : approvals.data ? approvalSummaryLabel(approvals.data.total, approvals.data.unavailable) : 'Checking approvals…'}</p>
            <Link className={control} to="/approvals">Open approval inbox<ArrowRight size={16} /></Link>
        </section>
        {mode === 'country' && <CountryManagementLinks role={data.user?.role} />}
        {data.error ? <p role="alert">This territory or facility is unavailable within your authorized scope. Refresh to retry.</p> : data.empty && !data.requestedSite ? <p>No regions are configured for this territory.</p> : !data.complete ? <p role="status">Loading territory summaries…</p> : data.requestedSite ? <section className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5">
            <h2 className="font-semibold">{data.inspection?.code} · {data.inspection?.type} · {data.inspection?.status}</h2>
            {inspectionRow ? <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div><dt>Today sales ({profile.currency})</dt><dd>{inspectionRow.today_sales_total.toLocaleString()}</dd></div>
                <div><dt>Active staff</dt><dd>{inspectionRow.staff_count}</dd></div>
                <div><dt>Pending receiving jobs</dt><dd>{inspectionRow.pending_receives}</dd></div>
                <div><dt>Low-stock items</dt><dd>{inspectionRow.low_stock_count}</dd></div>
            </dl> : <p className="mt-3 text-sm">No regional operating summary is available for this facility.</p>}
        </section> : <>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[[`Today sales (${profile.currency})`, sum('today_sales_total').toLocaleString()], ['Regional facility staff', sum('staff_count')], ['Pending receiving jobs', sum('pending_receives')], ['Low-stock items', sum('low_stock_count')]].map(([label, value]) => <div key={label} className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5"><dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt><dd className="mt-2 text-xl font-semibold">{value}</dd></div>)}
            </dl>
            {mode === 'country' && <><CountryBudgetReviews regions={data.regions} country={data.country} /><CountryPayrollReviewQueue country={data.country} sites={data.sites} /></>}
            {mode === 'country' ? <CountryRegionComparison data={data} currency={profile.currency} /> : <section aria-label="Regional coverage" className="space-y-3"><h2 className="text-lg font-semibold">{data.countryRole ? 'Regions' : 'Your region'}</h2>
                {!data.regions.length && <p>No regional administrations are available in this territory.</p>}
                <div className="flex flex-wrap gap-3">{data.regions.map(region => <Link className={control} key={region.code} to={`/regional-ops?regionCode=${encodeURIComponent(region.code)}`}>{region.name} · {region.status}<ArrowRight size={16} /></Link>)}</div>
            </section>}
            <details className="space-y-3"><summary className="min-h-11 cursor-pointer py-3 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">Inspect a facility ({data.sites.length})</summary><section aria-label="Facility inspection" className="space-y-3"><h2 className="text-lg font-semibold">Inspect a facility</h2><p className="text-sm text-[var(--theme-text-secondary)]">Optional detail for a specific store, warehouse or office.</p>
                <label className="block text-sm">Find a facility<input type="search" value={facilitySearch} onChange={event => { setFacilitySearch(event.target.value); setFacilityPage(0); }} className="mt-2 block min-h-11 w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] px-3 text-[var(--theme-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" /></label>
                {!matchingSites.length && <p>No matching facilities.</p>}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{matchingSites.slice(page * 25, (page + 1) * 25).map(site => <Link key={site.id} to={facilityInspectionRoute(site.id)} className={`${control} justify-between`}><span>{site.name}<span className="block text-xs text-[var(--theme-text-secondary)]">{site.code} · {site.type}</span></span><ArrowRight size={16} /></Link>)}</div>
                {matchingSites.length > 25 && <nav aria-label="Facility pages" className="flex items-center gap-3"><button className={control} disabled={page === 0} onClick={() => setFacilityPage(page - 1)}>Previous</button><span className="text-sm">Page {page + 1} of {Math.ceil(matchingSites.length / 25)}</span><button className={control} disabled={(page + 1) * 25 >= matchingSites.length} onClick={() => setFacilityPage(page + 1)}>Next</button></nav>}
            </section></details>
            {(!data.countryRole || data.requestedRegion) && <Link className={control} to={`/regional-ops?desk=operations${data.requestedRegion ? `&regionCode=${encodeURIComponent(data.requestedRegion)}` : ''}`}>Open detailed regional workspace<ArrowRight size={16} /></Link>}
        </>}
    </main>;
}
