import React, { useEffect, useState, useCallback } from 'react';
import {
    Banknote,
    CheckCircle2,
    Clock,
    FileCheck2,
    Loader2,
    RefreshCw,
    ShieldAlert,
    XCircle
} from 'lucide-react';
import { useFinance } from './FinanceContext';
import { accountsPayableService } from '../../services/accounts-payable.service';
import type { PaymentRun } from '../../types';

interface PaymentRunsPanelProps {
    refreshToken: number;
    canManageRuns: boolean;
    onRunsUpdated: () => void;
}

const RUN_STATUS_FILTERS = ['All', 'Pending_Approval', 'Approved', 'Completed', 'Cancelled'] as const;

function statusPillClass(status: PaymentRun['status']): string {
    if (status === 'Completed') {
        return 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]';
    }
    if (status === 'Approved' || status === 'Processing') {
        return 'bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] border-[var(--theme-status-info-border)]';
    }
    if (status === 'Cancelled') {
        return 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]';
    }
    return 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]';
}

export const PaymentRunsPanel: React.FC<PaymentRunsPanelProps> = ({
    refreshToken,
    canManageRuns,
    onRunsUpdated
}) => {
    const { user, effectiveCountry, addNotification } = useFinance();
    const [runs, setRuns] = useState<PaymentRun[]>([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState<string>('All');
    const [busyRunId, setBusyRunId] = useState<string | null>(null);

    const [settleTarget, setSettleTarget] = useState<PaymentRun | null>(null);
    const [settlementRef, setSettlementRef] = useState('');
    const [settlementNotes, setSettlementNotes] = useState('');

    const [cancelTarget, setCancelTarget] = useState<PaymentRun | null>(null);
    const [cancelReason, setCancelReason] = useState('');

    const currentActorId = user?.id || user?.employeeId || '';
    const currentActor = {
        id: currentActorId || 'FIN-001',
        name: user?.name || 'Finance Staff'
    };

    const loadRuns = useCallback(async () => {
        setLoading(true);
        try {
            const data = await accountsPayableService.getPaymentRuns(effectiveCountry, {
                status: statusFilter
            });
            setRuns(data);
        } catch {
            addNotification('alert', 'Failed to load AP payment runs');
        } finally {
            setLoading(false);
        }
    }, [effectiveCountry, statusFilter, addNotification]);

    useEffect(() => {
        loadRuns();
    }, [loadRuns, refreshToken]);

    const handleApprove = async (run: PaymentRun) => {
        setBusyRunId(run.id);
        try {
            const updated = await accountsPayableService.approvePaymentRun(run.id, currentActor);
            addNotification('success', `Approved Payment Run #${updated.runNumber}`);
            await loadRuns();
            onRunsUpdated();
        } catch (err: any) {
            addNotification('alert', err?.message || 'Failed to approve payment run');
        } finally {
            setBusyRunId(null);
        }
    };

    const handleConfirmSettle = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!settleTarget) return;
        setBusyRunId(settleTarget.id);
        try {
            const updated = await accountsPayableService.settlePaymentRun(
                settleTarget.id,
                settlementRef,
                currentActor,
                settlementNotes
            );
            addNotification(
                'success',
                `Settled Payment Run #${updated.runNumber} (${updated.currency} ${updated.totalAmount.toLocaleString()})`
            );
            setSettleTarget(null);
            setSettlementRef('');
            setSettlementNotes('');
            await loadRuns();
            onRunsUpdated();
        } catch (err: any) {
            addNotification('alert', err?.message || 'Failed to settle payment run');
        } finally {
            setBusyRunId(null);
        }
    };

    const handleConfirmCancel = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!cancelTarget) return;
        setBusyRunId(cancelTarget.id);
        try {
            const updated = await accountsPayableService.cancelPaymentRun(
                cancelTarget.id,
                cancelReason,
                currentActor
            );
            addNotification(
                'info',
                `Cancelled Payment Run #${updated.runNumber} and released linked invoices`
            );
            setCancelTarget(null);
            setCancelReason('');
            await loadRuns();
            onRunsUpdated();
        } catch (err: any) {
            addNotification('alert', err?.message || 'Failed to cancel payment run');
        } finally {
            setBusyRunId(null);
        }
    };

    return (
        <div className="ui-card overflow-hidden shadow-xs">
            <div className="p-4 border-b border-[var(--theme-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--theme-bg-card)]">
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] flex items-center justify-center text-[var(--theme-accent)]">
                        <Banknote size={16} />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                            Payment Run Approval &amp; Settlement Queue ({effectiveCountry})
                        </h3>
                        <p className="text-[11px] text-[var(--theme-text-secondary)]">
                            4-eyes finance sign-off with manual bank or mobile-money reference tracking
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <select
                        aria-label="Filter payment runs by status"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-xs font-medium text-[var(--theme-text-primary)] rounded-xl px-3 h-8 outline-none cursor-pointer"
                    >
                        {RUN_STATUS_FILTERS.map((st) => (
                            <option key={st} value={st}>
                                {st === 'All' ? 'All Runs' : st.replace(/_/g, ' ')}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={loadRuns}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-hover)] text-xs font-medium text-[var(--theme-text-primary)] transition-colors"
                    >
                        <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                        <span>Refresh</span>
                    </button>
                </div>
            </div>

            {settleTarget && (
                <form
                    onSubmit={handleConfirmSettle}
                    className="p-4 bg-[var(--theme-bg-subtle)] border-b border-[var(--theme-border)] space-y-3"
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--theme-text-primary)]">
                            Record Manual Settlement for {settleTarget.runNumber} ({settleTarget.currency}{' '}
                            {settleTarget.totalAmount.toLocaleString()})
                        </span>
                        <button
                            type="button"
                            onClick={() => setSettleTarget(null)}
                            className="text-xs text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                        >
                            Close
                        </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <input
                            type="text"
                            required
                            minLength={4}
                            value={settlementRef}
                            onChange={(e) => setSettlementRef(e.target.value)}
                            placeholder={
                                effectiveCountry === 'KE'
                                    ? 'M-Pesa / RTGS / EFT Reference (min 4 chars)'
                                    : 'Bank TT / Telebirr / CBE Birr Reference (min 4 chars)'
                            }
                            className="w-full px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] text-xs text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-accent)]"
                        />
                        <input
                            type="text"
                            value={settlementNotes}
                            onChange={(e) => setSettlementNotes(e.target.value)}
                            placeholder="Optional treasury remark or value date"
                            className="w-full px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] text-xs text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-accent)]"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setSettleTarget(null)}
                            className="px-3 py-1.5 rounded-xl border border-[var(--theme-border)] text-xs font-medium text-[var(--theme-text-secondary)]"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={busyRunId === settleTarget.id || settlementRef.trim().length < 4}
                            className="px-4 py-1.5 rounded-xl bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5"
                        >
                            {busyRunId === settleTarget.id && <Loader2 size={12} className="animate-spin" />}
                            <FileCheck2 size={13} />
                            <span>Confirm Settlement &amp; Mark Invoices Paid</span>
                        </button>
                    </div>
                </form>
            )}

            {cancelTarget && (
                <form
                    onSubmit={handleConfirmCancel}
                    className="p-4 bg-[var(--theme-status-danger-bg)]/40 border-b border-[var(--theme-border)] space-y-3"
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--theme-status-danger-text)]">
                            Cancel Payment Run {cancelTarget.runNumber} &amp; Release Invoices
                        </span>
                        <button
                            type="button"
                            onClick={() => setCancelTarget(null)}
                            className="text-xs text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]"
                        >
                            Close
                        </button>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                        <input
                            type="text"
                            required
                            minLength={4}
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Reason for cancelling payment run (min 4 chars)"
                            className="flex-1 px-3 py-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] text-xs text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-status-danger-border)]"
                        />
                        <button
                            type="submit"
                            disabled={busyRunId === cancelTarget.id || cancelReason.trim().length < 4}
                            className="px-4 py-2 rounded-xl bg-[var(--theme-status-danger-text)] text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                        >
                            {busyRunId === cancelTarget.id && <Loader2 size={12} className="animate-spin" />}
                            <span>Confirm Cancel</span>
                        </button>
                    </div>
                </form>
            )}

            {loading ? (
                <div className="py-10 text-center text-xs text-[var(--theme-text-secondary)]">
                    <Loader2 className="animate-spin inline mr-2 text-[var(--theme-accent)]" size={16} />
                    Loading country payment runs...
                </div>
            ) : runs.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-[var(--theme-text-secondary)]">
                    No payment runs recorded for {effectiveCountry} under the selected filter.
                </div>
            ) : (
                <div className="divide-y divide-[var(--theme-border)]">
                    {runs.map((run) => {
                        const isOpen =
                            run.status === 'Pending_Approval' ||
                            run.status === 'Approved' ||
                            run.status === 'Processing';
                        const isOwnRun = Boolean(
                            currentActorId && run.createdById && currentActorId === run.createdById
                        );
                        const isBusy = busyRunId === run.id;

                        return (
                            <div
                                key={run.id}
                                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[var(--theme-bg-subtle)]/40 transition-colors"
                            >
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono text-xs font-bold text-[var(--theme-text-primary)]">
                                            {run.runNumber}
                                        </span>
                                        <span
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${statusPillClass(run.status)}`}
                                        >
                                            {run.status === 'Completed' && <CheckCircle2 size={11} />}
                                            {run.status === 'Cancelled' && <XCircle size={11} />}
                                            {isOpen && <Clock size={11} />}
                                            <span>{run.status.replace(/_/g, ' ')}</span>
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)]">
                                            {run.paymentChannel.replace(/_/g, ' ')}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--theme-text-secondary)]">
                                        <span>
                                            Maker:{' '}
                                            <strong className="text-[var(--theme-text-primary)]">
                                                {run.createdByName || 'Finance Staff'}
                                            </strong>
                                        </span>
                                        <span>
                                            Invoices:{' '}
                                            <strong className="font-mono text-[var(--theme-text-primary)]">
                                                {run.totalInvoices}
                                            </strong>
                                        </span>
                                        {run.approvedByName && (
                                            <span>
                                                Approver:{' '}
                                                <strong className="text-[var(--theme-text-primary)]">
                                                    {run.approvedByName}
                                                </strong>
                                            </span>
                                        )}
                                        {run.bankReference && (
                                            <span className="font-mono text-[var(--theme-status-success-text)]">
                                                Ref: {run.bankReference}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
                                    <div className="text-left lg:text-right">
                                        <div className="font-mono text-sm font-bold tabular-nums text-[var(--theme-text-primary)]">
                                            {run.currency} {run.totalAmount.toLocaleString()}
                                        </div>
                                        {run.notes && (
                                            <div className="text-[11px] text-[var(--theme-text-secondary)] max-w-xs truncate">
                                                {run.notes}
                                            </div>
                                        )}
                                    </div>

                                    {isOpen && canManageRuns && (
                                        <div className="flex flex-wrap items-center gap-2">
                                            {isOwnRun ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)]">
                                                    <ShieldAlert size={12} />
                                                    <span>4-Eyes: Other approver needed</span>
                                                </span>
                                            ) : (
                                                <>
                                                    {run.status === 'Pending_Approval' && (
                                                        <button
                                                            type="button"
                                                            disabled={isBusy}
                                                            onClick={() => handleApprove(run)}
                                                            className="px-3 py-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)] text-xs font-semibold text-[var(--theme-text-primary)] disabled:opacity-50"
                                                        >
                                                            Approve
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => {
                                                            setCancelTarget(null);
                                                            setSettleTarget(run);
                                                            setSettlementRef('');
                                                            setSettlementNotes('');
                                                        }}
                                                        className="px-3 py-1.5 rounded-xl bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] text-xs font-semibold disabled:opacity-50"
                                                    >
                                                        Record Settlement
                                                    </button>
                                                </>
                                            )}
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => {
                                                    setSettleTarget(null);
                                                    setCancelTarget(run);
                                                    setCancelReason('');
                                                }}
                                                className="px-3 py-1.5 rounded-xl border border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)] text-xs font-semibold hover:bg-[var(--theme-status-danger-bg)] disabled:opacity-50"
                                            >
                                                Cancel Run
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};
