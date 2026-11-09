import React from 'react';
import { useNavigate } from 'react-router-dom';
import { formatCompactNumber } from '../../../utils/formatting';
import { GlassKPICardProps } from '../types';
import { dashboardPanelClass } from '../shared/DashboardLayout';

export const GlassKPICard = ({ title, value, icon: Icon, sub, route, trend }: GlassKPICardProps) => {
    const navigate = useNavigate();
    return <article className={`${dashboardPanelClass} relative min-w-0 ${route ? 'transition-colors hover:bg-[var(--theme-bg-card-hover)]' : ''}`}>
        <div className="mb-4 flex items-start justify-between gap-3"><Icon size={20} className="text-[var(--theme-text-secondary)]" aria-hidden="true" />{trend && <span className="text-xs text-[var(--theme-text-secondary)]">{trend}</span>}</div>
        <p className="text-sm text-[var(--theme-text-secondary)]">{title}</p>
        <h3 className="mt-2 break-words text-2xl font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{typeof value === 'number' ? formatCompactNumber(value) : value}</h3>
        {sub && <p className="mt-2 text-xs leading-relaxed text-[var(--theme-text-secondary)]">{sub}</p>}
        {route && <button type="button" onClick={() => navigate(route)} className="absolute inset-0 rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--theme-accent)]" aria-label={`Open ${title}`} />}
    </article>;
};
