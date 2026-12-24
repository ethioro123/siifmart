import React, { useEffect, useState } from 'react';
import {
    ShieldCheck,
    AlertTriangle,
    Eye,
    Shield,
    Clock,
    Loader2,
    RefreshCw
} from 'lucide-react';
import { useFinance } from '../FinanceContext';
import { drawerReconciliationService } from '../../../services/drawer-reconciliation.service';
import type { DrawerReconciliationRecord } from '../../../types';

interface InternalAuditDeskProps {
    currencySymbol: string;
}

export const InternalAuditDesk: React.FC<InternalAuditDeskProps> = ({
    currencySymbol
}) => {
    const {
        user,
        effectiveCountry,
        overrideCountPeriod = 0,
        salesCount = 0,
        expenseStatusCounts
    } = useFinance();
    const isAuditor = user?.role === 'auditor';
    const isManager = Boolean(user?.role && ['country_compliance_manager', 'auditor', 'country_finance_director', 'country_managing_director', 'group_ceo'].includes(user.role));

    const [loading, setLoading] = useState(true);
    const [flaggedShifts, setFlaggedShifts] = useState<DrawerReconciliationRecord[]>([]);

    const loadAuditData = async () => {
        setLoading(true);
        try {
            const shifts = await drawerReconciliationService.getQueue({
                countryCode: effectiveCountry,
                onlyFlaggedVariances: true
            });
            setFlaggedShifts(shifts);
        } catch {
            setFlaggedShifts([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadAuditData();
    }, [effectiveCountry]);

    const overrideVelocity = salesCount > 0
        ? ((overrideCountPeriod / salesCount) * 100).toFixed(1)
        : '0.0';
    const voidedCount = expenseStatusCounts?.voided ?? 0;

    return (
        <div className="space-y-5 animate-in fade-in">
            <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] flex flex-wrap justify-between items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                        <ShieldCheck size={20} />
                    </div>
                    <div>
                        <h4 className="text-base font-semibold text-[var(--theme-text-primary)] tracking-tight">
                            Zero-Trust Internal Audit &amp; Velocity Sentinel
                        </h4>
                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                            Live override velocity, voided expenses, and flagged drawer variances in {effectiveCountry}.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] border border-[var(--theme-border-accent)] text-[11px] font-semibold">
                        {isAuditor ? <Eye size={12} /> : isManager ? <Shield size={12} /> : <Clock size={12} />}
                        <span>{isAuditor ? 'Independent Auditor' : isManager ? 'Supervisory Review' : 'Staff Telemetry'}</span>
                    </span>
                    <button
                        type="button"
                        onClick={() => void loadAuditData()}
                        className="p-2 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                        aria-label="Refresh audit metrics"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Supervisory Override Velocity
                    </span>
                    <div className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                        Number(overrideVelocity) > 3 ? 'text-[var(--theme-status-danger-text)]' : 'text-[var(--theme-status-success-text)]'
                    }`}>
                        {overrideVelocity}%
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        {overrideCountPeriod} override{overrideCountPeriod === 1 ? '' : 's'} / {salesCount} sales
                    </span>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Voided Expenses (Selected Period)
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-accent)] mt-1">
                        {voidedCount} Record{voidedCount === 1 ? '' : 's'}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        Recorded soft-void audit entries
                    </span>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Flagged Drawer Variances
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-status-warning-text)] mt-1">
                        {loading ? '…' : `${flaggedShifts.length} Shift${flaggedShifts.length === 1 ? '' : 's'}`}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        Exceeding variance threshold
                    </span>
                </div>
            </div>

            <div className="rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] overflow-hidden shadow-sm">
                <div className="p-4 border-b border-[var(--theme-border)]">
                    <h5 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                        Flagged Drawer Variance Stream
                    </h5>
                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        Live shifts flagged for supervisory co-inspection in {effectiveCountry}.
                    </p>
                </div>

                {loading ? (
                    <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)]">
                        <Loader2 size={16} className="inline animate-spin mr-2" /> Loading audit stream…
                    </div>
                ) : flaggedShifts.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)]">
                        No flagged drawer variances recorded for {effectiveCountry}.
                    </div>
                ) : (
                    <div className="divide-y divide-[var(--theme-border)] text-xs">
                        {flaggedShifts.slice(0, 15).map(shift => (
                            <div key={shift.id} className="p-4 flex items-center justify-between gap-3 hover:bg-[var(--theme-bg-subtle)] transition-colors">
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] flex items-center justify-center shrink-0">
                                        <AlertTriangle size={16} />
                                    </div>
                                    <div>
                                        <span className="font-semibold text-[var(--theme-text-primary)] block">
                                            Shift #{shift.shiftNumber} · {shift.cashierName}
                                        </span>
                                        <span className="text-[11px] text-[var(--theme-text-secondary)]">
                                            Variance: {shift.variance > 0 ? '+' : ''}{currencySymbol} {shift.variance.toLocaleString()}
                                            {shift.discrepancyReason ? ` · ${shift.discrepancyReason}` : ''}
                                        </span>
                                    </div>
                                </div>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border border-[var(--theme-status-warning-border)]">
                                    {shift.reconciliationStatus.toUpperCase()}
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default InternalAuditDesk;
