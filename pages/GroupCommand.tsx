import React from 'react';
import { Link } from 'react-router-dom';
import { useGroupCommand } from '../hooks/useGroupCommand';
export default function GroupCommand() {
    const data = useGroupCommand();
    if (!data.enabled) return <p role="alert">Group Command requires Group CEO access.</p>;
    return <main className="mx-auto max-w-7xl space-y-6 pb-8 text-[var(--theme-text-primary)]">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold">Group Command</h1><p className="mt-2 text-sm text-[var(--theme-text-secondary)]">Country performance and operating exceptions. Each country retains its own currency and data scope.</p></div><button className="min-h-11 rounded-xl border border-[var(--theme-border)] px-4 focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" onClick={data.refresh}>Refresh countries</button></header>
        <section aria-label="Country performance" className="space-y-4">{data.countries.map(({ country, query }) => <article key={country.code} className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5 sm:p-6"><h2 className="text-lg font-semibold">{country.name} · {country.currencyCode}</h2>
            {query.isError ? <p role="alert">This country’s summary is unavailable. Refresh to retry.</p> : !query.isSuccess ? <p role="status">Loading country summary…</p> : !query.data.regions.length ? <p className="mt-2 text-sm">No regions configured.</p> : <dl className="mt-4 grid grid-cols-2 gap-5 lg:grid-cols-4">
                {[[`Today sales (${country.currencyCode})`, query.data.rows.reduce((sum, row) => sum + row.today_sales_total, 0).toLocaleString()], [`Month sales (${country.currencyCode})`, query.data.rows.reduce((sum, row) => sum + row.monthly_sales_total, 0).toLocaleString()], ['Regions', query.data.regions.length], ['POs requiring country review', query.data.rows.reduce((sum, row) => sum + row.escalated_po_count, 0)], ['Pending receiving jobs', query.data.rows.reduce((sum, row) => sum + row.pending_receives, 0)], ['Low-stock items', query.data.rows.reduce((sum, row) => sum + row.low_stock_count, 0)]].map(([label, value]) => <div key={label}><dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd></div>)}
            </dl>}
        </article>)}</section>
        <p className="text-sm text-[var(--theme-text-secondary)]">Operating figures cover facilities assigned to regions. Use the top-bar country control to choose the country for detailed management.</p>
        <nav aria-label="Group workspaces" className="flex flex-wrap gap-3">{[['/country-command', 'Open selected country’s Country Command'], ['/admin', 'Selected country executive dashboard'], ['/approvals', 'Selected country approval inbox']].map(([to, label]) => <Link key={to} to={to} className="min-h-11 rounded-xl border border-[var(--theme-border)] px-4 py-3 text-sm focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">{label}</Link>)}</nav>
    </main>;
}
