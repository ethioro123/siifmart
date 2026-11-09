import React from 'react';
export const dashboardWorkspaceClass = 'w-full min-w-0 max-w-none space-y-3 sm:space-y-3.5 pb-6 text-[var(--theme-text-primary)]';
export const dashboardPanelBaseClass = 'rounded-2xl bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-2xs';
export const dashboardPanelClass = `${dashboardPanelBaseClass} p-3 sm:p-4`;
export const dashboardControlClass = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--theme-border)] px-3 py-1.5 text-xs font-semibold text-[var(--theme-text-primary)] transition-colors hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50';
export function DashboardLayout({ children, className = '' }: { children: React.ReactNode; className?: string }) {
    return <main className={`${dashboardWorkspaceClass} ${className}`} data-dashboard-workspace>{children}</main>;
}
export function DashboardHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
    return <header className="flex flex-wrap items-center justify-between gap-2.5" data-dashboard-header>
        <div className="min-w-0 flex-1"><h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[var(--theme-text-primary)]">{title}</h1>{description && <div className="mt-0.5 text-xs leading-snug text-[var(--theme-text-secondary)]">{description}</div>}</div>
        {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>;
}
export function DashboardPanel({ children, className = '', ...props }: React.HTMLAttributes<HTMLElement>) {
    return <section {...props} className={`${dashboardPanelClass} ${className}`}>{children}</section>;
}
export interface DashboardMetricItem {
    label: string;
    value: React.ReactNode;
    detail?: React.ReactNode;
    icon?: React.ComponentType<{ size?: number; className?: string }>;
    trend?: string;
    trendDirection?: 'up' | 'down' | 'neutral';
    status?: 'normal' | 'success' | 'warning' | 'danger' | 'info';
    route?: string;
    onClick?: () => void;
}

export function DashboardMetrics({
    items,
    surface = true,
    columns = 4,
    className = ''
}: {
    items: DashboardMetricItem[];
    surface?: boolean;
    columns?: 2 | 3 | 4;
    className?: string;
}) {
    const colClass = columns === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : columns === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-2 lg:grid-cols-4';

    return (
        <dl
            className={`${surface ? dashboardPanelClass : ''} grid ${colClass} gap-3 sm:gap-4 ${className}`}
            data-dashboard-metrics
        >
            {items.map((item, idx) => {
                const Icon = item.icon;
                const isInteractive = Boolean(item.route || item.onClick);
                const Tag = item.route ? 'a' : isInteractive ? 'button' : 'div';
                const tagProps = item.route
                    ? { href: item.route }
                    : item.onClick
                    ? { type: 'button' as const, onClick: item.onClick }
                    : {};

                return (
                    <Tag
                        key={`${item.label}-${idx}`}
                        {...tagProps}
                        className={`min-w-0 text-left transition-colors relative flex flex-col justify-between ${
                            isInteractive
                                ? 'cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] rounded-xl'
                                : ''
                        }`}
                    >
                        <div>
                            {(Icon || item.trend) && (
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    {Icon && (
                                        <div className="w-7 h-7 rounded-lg bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                                            <Icon size={14} aria-hidden="true" />
                                        </div>
                                    )}
                                    {item.trend && (
                                        <span
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium ${
                                                item.status === 'success' || item.trendDirection === 'up'
                                                    ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]'
                                                    : item.status === 'danger' || item.trendDirection === 'down'
                                                    ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)]'
                                                    : item.status === 'warning'
                                                    ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]'
                                                    : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)]'
                                            }`}
                                        >
                                            {item.trend}
                                        </span>
                                    )}
                                </div>
                            )}
                            <dt className="text-[11px] sm:text-xs font-medium text-[var(--theme-text-secondary)] tracking-tight">
                                {item.label}
                            </dt>
                            <dd className="mt-1 break-words text-lg sm:text-xl font-semibold tracking-tight tabular-nums font-mono text-[var(--theme-text-primary)]">
                                {item.value}
                            </dd>
                        </div>
                        {item.detail && (
                            <dd className="mt-1.5 text-[11px] leading-snug text-[var(--theme-text-secondary)]">
                                {item.detail}
                            </dd>
                        )}
                    </Tag>
                );
            })}
        </dl>
    );
}
