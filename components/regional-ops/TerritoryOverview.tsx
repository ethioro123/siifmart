import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react';
import { useTerritoryOverview } from '../../hooks/useTerritoryOverview';
import { useApprovalInbox } from '../../hooks/useApprovalInbox';
import { approvalSummaryLabel } from '../../utils/unifiedApprovalInbox';
import { facilityInspectionRoute } from '../../utils/territoryOverview';
import { getCountryProfile } from '../../utils/localization';
import type { RegionalOperatingSummaryRow } from '../../hooks/useRegionalOperatingSummary';
const control = 'min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2 border border-[var(--theme-border)] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]';
export function TerritoryOverview() {
    const data = useTerritoryOverview();
    const approvals = useApprovalInbox(true);
    const profile = getCountryProfile(data.country);
    const sum = (key: keyof Omit<RegionalOperatingSummaryRow, 'site_id'>) => data.rows.reduce((total, row) => total + row[key], 0);
    const title = data.countryRole && !data.requestedRegion ? `${profile.name} country overview` : `${data.regions[0]?.name || 'Regional'} overview`;
    const inspectionRow = data.inspection ? data.rows.find(row => row.site_id === data.inspection?.id) : undefined;
    return <main className="mx-auto max-w-7xl space-y-6 pb-8 text-[var(--theme-text-primary)]">
        <header className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-2xl font-semibold">{data.requestedSite ? `Inspect facility: ${data.inspection?.name || 'Unavailable'}` : title}</h1>
                <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">{data.requestedSite ? 'Read-only facility detail. Your employee assignment and operational site have not changed.' : 'Performance, exceptions and approvals across your territory. No facility selection is required.'}</p></div>
            <button type="button" className={control} onClick={data.refresh}><RefreshCw size={16} />Refresh</button>
        </header>
        {(data.requestedSite || data.requestedRegion) && <Link className={control} to="/regional-ops"><ArrowLeft size={16} />Return to {data.countryRole ? 'country' : 'regional'} overview</Link>}
        <section aria-label="Territory approvals" className="rounded-2xl bg-[var(--theme-bg-subtle)] p-5 space-y-3">
            <h2 className="text-lg font-semibold">Your territory approvals</h2>
            <p className="text-sm">{!approvals.enabled ? 'No approval queues are assigned to this role.' : approvals.isError ? 'Approval totals are unavailable.' : approvals.data ? approvalSummaryLabel(approvals.data.total, approvals.data.unavailable) : 'Checking approvals…'}</p>
            <Link className={control} to="/approvals">Open approval inbox<ArrowRight size={16} /></Link>
        </section>
        {data.error ? <p role="alert">This territory or facility is unavailable within your authorized scope. Refresh to retry.</p> : data.empty && !data.requestedSite ? <p>No regions are configured for this territory.</p> : !data.complete ? <p role="status">Loading territory summaries…</p> : data.requestedSite ? <section className="rounded-2xl bg-[var(--theme-bg-subtle)] p-5">
            <h2 className="font-semibold">{data.inspection?.code} · {data.inspection?.type} · {data.inspection?.status}</h2>
            {inspectionRow ? <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div><dt>Today sales ({profile.currency})</dt><dd>{inspectionRow.today_sales_total.toLocaleString()}</dd></div>
                <div><dt>Active staff</dt><dd>{inspectionRow.staff_count}</dd></div>
                <div><dt>Pending receiving jobs</dt><dd>{inspectionRow.pending_receives}</dd></div>
                <div><dt>Low-stock items</dt><dd>{inspectionRow.low_stock_count}</dd></div>
            </dl> : <p className="mt-3 text-sm">No regional operating summary is available for this facility.</p>}
        </section> : <>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[[`Today sales (${profile.currency})`, sum('today_sales_total').toLocaleString()], ['Regional facility staff', sum('staff_count')], ['Pending receiving jobs', sum('pending_receives')], ['Low-stock items', sum('low_stock_count')]].map(([label, value]) => <div key={label} className="rounded-2xl bg-[var(--theme-bg-subtle)] p-5"><dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt><dd className="mt-2 text-xl font-semibold">{value}</dd></div>)}
            </dl>
            <section aria-label="Regional coverage" className="space-y-3"><h2 className="text-lg font-semibold">{data.countryRole ? 'Regions' : 'Your region'}</h2>
                {!data.regions.length && <p>No regional administrations are available in this territory.</p>}
                <div className="flex flex-wrap gap-3">{data.regions.map(region => <Link className={control} key={region.code} to={`/regional-ops?regionCode=${encodeURIComponent(region.code)}`}>{region.name} · {region.status}<ArrowRight size={16} /></Link>)}</div>
            </section>
            <section aria-label="Facility inspection" className="space-y-3"><h2 className="text-lg font-semibold">Inspect a facility</h2><p className="text-sm text-[var(--theme-text-secondary)]">Optional detail for a specific store, warehouse or office.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{data.sites.map(site => <Link key={site.id} to={facilityInspectionRoute(site.id)} className={`${control} justify-between`}><span>{site.name}<span className="block text-xs text-[var(--theme-text-secondary)]">{site.code} · {site.type}</span></span><ArrowRight size={16} /></Link>)}</div>
            </section>
            {(!data.countryRole || data.requestedRegion) && <Link className={control} to={`/regional-ops?desk=operations${data.requestedRegion ? `&regionCode=${encodeURIComponent(data.requestedRegion)}` : ''}`}>Open detailed regional workspace<ArrowRight size={16} /></Link>}
        </>}
    </main>;
}
