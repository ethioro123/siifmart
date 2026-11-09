import React from 'react';
export const dashboardWorkspaceClass = 'mx-auto w-full min-w-0 max-w-[1600px] space-y-6 pb-8 text-[var(--theme-text-primary)]';
export const dashboardPanelClass = 'rounded-3xl bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-xs p-4 sm:p-6';
export const dashboardControlClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--theme-border)] px-4 py-2 text-sm font-medium text-[var(--theme-text-primary)] transition-colors hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50';
export function DashboardLayout({ children, className = '' }: { children: React.ReactNode; className?: string }) {
    return <main className={`${dashboardWorkspaceClass} ${className}`} data-dashboard-workspace>{children}</main>;
}
export function DashboardHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
    return <header className="flex flex-wrap items-start justify-between gap-4" data-dashboard-header>
        <div className="min-w-0 flex-1"><h1 className="text-2xl font-semibold tracking-tight text-[var(--theme-text-primary)]">{title}</h1>{description && <div className="mt-2 text-sm leading-relaxed text-[var(--theme-text-secondary)]">{description}</div>}</div>
        {actions && <div className="flex max-w-full flex-wrap items-center gap-3">{actions}</div>}
    </header>;
}
export function DashboardPanel({ children, className = '', ...props }: React.HTMLAttributes<HTMLElement>) {
    return <section {...props} className={`${dashboardPanelClass} ${className}`}>{children}</section>;
}
export function DashboardMetrics({ items, surface = true }: { items: Array<{ label: string; value: React.ReactNode; detail?: string }>; surface?: boolean }) {
    return <dl className={`${surface ? dashboardPanelClass : ''} grid grid-cols-2 gap-5 lg:grid-cols-4`} data-dashboard-metrics>{items.map(item => <div key={item.label} className="min-w-0">
        <dt className="text-sm leading-snug text-[var(--theme-text-secondary)]">{item.label}</dt><dd className="mt-2 break-words text-2xl font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{item.value}</dd>{item.detail && <dd className="mt-1 text-xs text-[var(--theme-text-secondary)]">{item.detail}</dd>}
    </div>)}</dl>;
}
