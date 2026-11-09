import React from 'react';
import { Link } from 'react-router-dom';
import { useSiteCommand } from '../hooks/useSiteCommand';
import { canAccessModule } from '../utils/permissions';
import { getDefaultFulfillmentTab } from '../utils/fulfillmentTabPermissions';
import { getCountryProfile } from '../utils/localization';
export default function SiteCommand() {
    const { user, site, allowed, region, query, assigned } = useSiteCommand();
    if (!allowed || !site) return <main className="p-5"><h1 className="text-2xl font-semibold">Site Command</h1><p role="status" className="mt-3">{assigned ? 'Your assigned facility is unavailable or still loading.' : 'A store or warehouse assignment is required for Site Command.'}</p></main>;
    const store = site.type === 'Store';
    const profile = getCountryProfile(site.country);
    const row = query.data;
    const controls = store ? [['/pos-dashboard', 'POS Command', 'pos'], ['/pos', 'POS terminal', 'pos'], ['/sales', 'Site sales', 'sales']]
        : [['/wms-dashboard', 'Warehouse dashboard', 'warehouse'], [`/wms-ops?tab=${getDefaultFulfillmentTab(user?.role)}`, 'Fulfilment operations', 'warehouse'], ['/inventory', 'Site inventory', 'inventory']];
    return <main className="mx-auto max-w-7xl space-y-6 pb-8 text-[var(--theme-text-primary)]">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold">Site Command · {site.name}</h1><p className="mt-2 text-sm text-[var(--theme-text-secondary)]">{site.code} · {site.type} · {site.country} · {region || 'Region unavailable'}</p><p className="mt-1 text-sm text-[var(--theme-text-secondary)]">Management of your assigned facility.</p></div><button className="min-h-11 rounded-xl border border-[var(--theme-border)] px-4 focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" disabled={!region} onClick={() => void query.refetch()}>Refresh site</button></header>
        {!region || query.isError || (query.isSuccess && !row) ? <p role="alert">Site operating evidence is unavailable. No totals are assumed.</p> : !row ? <p role="status">Loading site summary…</p> : <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[[`Today sales (${profile.currencyCode})`,row.today_sales_total.toLocaleString()],['Active staff',row.staff_count],['Pending receiving jobs',row.pending_receives],['Low-stock items',row.low_stock_count]].map(([label,value])=><div key={label} className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5"><dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt><dd className="mt-2 text-xl font-semibold">{value}</dd></div>)}</dl>}
        <section aria-label="Site management workspaces" className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5"><h2 className="text-lg font-semibold">Manage this facility</h2><nav className="mt-3 flex flex-wrap gap-3">{[...controls, ['/employees','Site team','employees'],['/approvals','My approval inbox','profile']].filter(([, , module])=>canAccessModule(user?.role,module)).map(([to,label])=><Link key={to} to={to} className="inline-flex min-h-11 items-center rounded-xl border border-[var(--theme-border)] px-4 py-2 text-sm focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">{label}</Link>)}</nav></section>
    </main>;
}
