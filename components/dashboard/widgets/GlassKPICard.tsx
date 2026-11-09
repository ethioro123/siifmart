import React from 'react';
import { useNavigate } from 'react-router-dom';
import { formatCompactNumber } from '../../../utils/formatting';
import { GlassKPICardProps } from '../types';
import { dashboardPanelClass } from '../shared/DashboardLayout';

export const GlassKPICard = ({ title, value, icon: Icon, sub, route, trend }: GlassKPICardProps) => {
    const navigate = useNavigate();
    return (
        <article
            className={`${dashboardPanelClass} bg-[var(--theme-bg-card)] border-[var(--theme-border)] relative min-w-0 flex flex-col justify-between transition-all duration-200 ${
                route ? 'cursor-pointer hover:border-[var(--theme-accent)]/40 hover:bg-[var(--theme-bg-card-hover)]' : ''
            }`}
        >
            <div>
                <div className="mb-3 flex items-start justify-between gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                        <Icon size={18} aria-hidden="true" />
                    </div>
                    {trend && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)]">
                            {trend}
                        </span>
                    )}
                </div>
                <p className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">
                    {title}
                </p>
                <h3 className="mt-1.5 break-words text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums font-mono text-[var(--theme-text-primary)]">
                    {typeof value === 'number' ? formatCompactNumber(value) : value}
                </h3>
            </div>
            {sub && (
                <p className="mt-3 text-xs leading-relaxed text-[var(--theme-text-muted)] border-t border-[var(--theme-border)]/50 pt-2.5">
                    {sub}
                </p>
            )}
            {route && (
                <button
                    type="button"
                    onClick={() => navigate(route)}
                    className="absolute inset-0 rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--theme-accent)]"
                    aria-label={`Open ${title}`}
                />
            )}
        </article>
    );
};
