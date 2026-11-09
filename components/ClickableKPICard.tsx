/**
 * Clickable KPI Card Component
 * Reusable metric card with navigation capability
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LucideIcon } from 'lucide-react';

interface ClickableKPICardProps {
  title: string;
  value: string | number;
  sub?: string;
  icon: LucideIcon;
  color: string;
  bg?: string;
  route?: string;
  onClick?: () => void;
  trend?: 'up' | 'down';
  trendValue?: string;
}

import { dashboardPanelClass } from './dashboard/shared/DashboardLayout';

export default function ClickableKPICard({
  title,
  value,
  sub,
  icon: Icon,
  color,
  bg,
  route,
  onClick,
  trend,
  trendValue
}: ClickableKPICardProps) {
  const navigate = useNavigate();

  const handleClick = () => {
    if (onClick) {
      onClick();
    } else if (route) {
      navigate(route);
    }
  };

  const isClickable = !!route || !!onClick;

  return (
    <div
      onClick={isClickable ? handleClick : undefined}
      className={`
        ${dashboardPanelClass}
        flex items-center justify-between transition-all duration-200
        ${isClickable ? 'cursor-pointer hover:border-[var(--theme-accent)]/40 hover:bg-[var(--theme-bg-card-hover)]' : ''}
        ${bg || ''}
      `}
    >
      <div className="flex-1 min-w-0 pr-4">
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-[var(--theme-text-secondary)] text-xs font-medium tracking-tight">{title}</p>
          {trend && trendValue && (
            <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium ${
              trend === 'up' ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]' : 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)]'
            }`}>
              {trend === 'up' ? '↑' : '↓'} {trendValue}
            </div>
          )}
        </div>
        <h3 className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{value}</h3>
        {sub && <p className="text-xs text-[var(--theme-text-secondary)] mt-1">{sub}</p>}
      </div>
      <div className={`w-10 h-10 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] ${color || 'text-[var(--theme-text-secondary)]'} flex items-center justify-center shrink-0`}>
        <Icon size={20} />
      </div>
    </div>
  );
}

