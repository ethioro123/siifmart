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
            className={`${surface ? dashboardPanelClass : ''} grid ${colClass} gap-4 sm:gap-6 ${className}`}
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
                                ? 'cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] rounded-2xl'
                                : ''
                        }`}
                    >
                        <div>
                            {(Icon || item.trend) && (
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    {Icon && (
                                        <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                                            <Icon size={16} aria-hidden="true" />
                                        </div>
                                    )}
                                    {item.trend && (
                                        <span
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium ${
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
                            <dt className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">
                                {item.label}
                            </dt>
                            <dd className="mt-1.5 break-words text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums font-mono text-[var(--theme-text-primary)]">
                                {item.value}
                            </dd>
                        </div>
                        {item.detail && (
                            <dd className="mt-2 text-xs leading-relaxed text-[var(--theme-text-secondary)]">
                                {item.detail}
                            </dd>
                        )}
                    </Tag>
                );
            })}
        </dl>
    );
}
