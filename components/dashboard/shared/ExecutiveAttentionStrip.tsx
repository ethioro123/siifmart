import React from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    FileWarning,
    PackageX,
    ShieldAlert,
    Truck,
} from 'lucide-react';
import { OVERRIDE_BREACH_THRESHOLD_PCT, type OperatingSummaryRollup } from '../../../utils/dashboardAnalytics';
import { DashboardPanel } from './DashboardLayout';

interface AttentionPill {
    id: string;
    label: string;
    value: string;
    severity: 'danger' | 'warning' | 'info';
    icon: React.ComponentType<{ size?: number; className?: string }>;
}

interface ExecutiveAttentionStripProps {
    summary: OperatingSummaryRollup;
    facilityCount: number;
    scopeLabel: string;
}

export function ExecutiveAttentionStrip({
    summary,
    facilityCount,
    scopeLabel,
}: ExecutiveAttentionStripProps) {
    const items: AttentionPill[] = [];

    if (summary.varianceShiftCount > 0) {
        items.push({
            id: 'variances',
            label: 'Cash variance shifts',
            value: String(summary.varianceShiftCount),
            severity: 'danger',
            icon: ShieldAlert,
        });
    }

    if (summary.sales24h > 0 && summary.overrideRatePct >= OVERRIDE_BREACH_THRESHOLD_PCT) {
        items.push({
            id: 'overrides',
            label: '24h override rate',
            value: `${summary.overrideRatePct}% (${summary.overrides24h}/${summary.sales24h})`,
            severity: 'danger',
            icon: AlertTriangle,
        });
    }

    if (summary.escalatedPoCount > 0) {
        items.push({
            id: 'escalated-pos',
            label: 'POs above regional limit',
            value: String(summary.escalatedPoCount),
            severity: 'warning',
            icon: FileWarning,
        });
    }

    if (summary.outOfStock > 0) {
        items.push({
            id: 'stockouts',
            label: 'Out-of-stock SKUs',
            value: String(summary.outOfStock),
            severity: 'danger',
            icon: PackageX,
        });
    }

    if (summary.budgetUtilizationPct !== null && summary.budgetUtilizationPct >= 85) {
        items.push({
            id: 'budget',
            label: summary.budgetUtilizationPct > 100 ? 'Regional budget exceeded' : 'Near regional budget cap',
            value: `${summary.budgetUtilizationPct}%`,
            severity: summary.budgetUtilizationPct > 100 ? 'danger' : 'warning',
            icon: AlertTriangle,
        });
    }

    if (summary.totalBacklog > 0) {
        items.push({
            id: 'backlog',
            label: 'Fulfilment backlog',
            value: `${summary.totalBacklog} (${summary.pendingPicks}P · ${summary.inProgressPacks}K · ${summary.pendingReceives}R)`,
            severity: 'info',
            icon: Truck,
        });
    }

    if (items.length === 0) {
        return (
            <DashboardPanel
                aria-label="Operational exceptions"
                className="flex flex-wrap items-center justify-between gap-3 py-3 sm:py-3.5"
            >
                <div className="flex items-center gap-2.5 text-sm text-[var(--theme-status-success-text)]">
                    <CheckCircle2 size={16} aria-hidden="true" className="shrink-0" />
                    <span className="font-medium">
                        No active operational exceptions across {facilityCount} {facilityCount === 1 ? 'facility' : 'facilities'}
                    </span>
                </div>
                <span className="text-xs text-[var(--theme-text-secondary)]">{scopeLabel}</span>
            </DashboardPanel>
        );
    }

    return (
        <DashboardPanel aria-label="Operational exceptions" className="space-y-2.5 py-3.5 sm:py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                    Active operational exceptions
                </h2>
                <span className="text-xs text-[var(--theme-text-secondary)]">
                    {scopeLabel} · {facilityCount} {facilityCount === 1 ? 'facility' : 'facilities'}
                </span>
            </div>
            <ul className="flex flex-wrap gap-2">
                {items.map(item => {
                    const Icon = item.icon;
                    const tone =
                        item.severity === 'danger'
                            ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]'
                            : item.severity === 'warning'
                            ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]'
                            : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] border-[var(--theme-border)]';
                    return (
                        <li
                            key={item.id}
                            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium ${tone}`}
                        >
                            <Icon size={14} aria-hidden="true" className="shrink-0" />
                            <span>{item.label}:</span>
                            <span className="font-mono font-semibold tabular-nums">{item.value}</span>
                        </li>
                    );
                })}
            </ul>
        </DashboardPanel>
    );
}
