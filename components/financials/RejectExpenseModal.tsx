import React, { useState } from 'react';
import { Loader2, AlertTriangle, XCircle } from 'lucide-react';
import { useFinance } from './FinanceContext';
import Modal from '../Modal';

const QUICK_REASONS = [
    'Insufficient Supporting Receipt',
    'Outside Approved Operating Budget',
    'Duplicate Expense Request',
    'Incorrect Cost Center / Site',
    'Policy Non-Compliance'
];

export const RejectExpenseModal: React.FC = () => {
    const {
        isRejectExpenseModalOpen = false,
        setIsRejectExpenseModalOpen,
        expenseToReject,
        handleConfirmRejectExpense,
        isSubmitting,
        currencySymbol
    } = useFinance();

    const [reason, setReason] = useState('');

    const handleClose = () => {
        setReason('');
        setIsRejectExpenseModalOpen?.(false);
    };

    const handleConfirm = async () => {
        if (reason.trim().length < 3 || !handleConfirmRejectExpense) return;
        await handleConfirmRejectExpense(reason.trim());
        setReason('');
    };

    return (
        <Modal
            isOpen={isRejectExpenseModalOpen}
            onClose={handleClose}
            title="Reject Expense Request"
            size="md"
        >
            <div className="p-5 space-y-4">
                <div className="flex items-center gap-3.5 p-3.5 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-xl">
                    <div className="p-2.5 rounded-xl shrink-0 text-[var(--theme-status-danger-text)]">
                        <XCircle size={22} />
                    </div>
                    <div>
                        <h4 className="text-sm font-semibold text-[var(--theme-text-primary)]">Recorded Supervisory Rejection</h4>
                        <p className="text-[var(--theme-text-secondary)] text-xs mt-0.5 leading-relaxed">
                            Rejected expenses remain permanently in the audit ledger and are excluded from P&amp;L and disbursements.
                        </p>
                    </div>
                </div>

                {expenseToReject && (
                    <div className="bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl p-3.5 space-y-2 text-xs">
                        <div className="flex justify-between items-center">
                            <span className="text-[var(--theme-text-secondary)]">Voucher ID:</span>
                            <span className="font-mono text-[var(--theme-text-primary)] font-medium">#{expenseToReject.id.slice(0, 8)}</span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-[var(--theme-text-secondary)]">Amount &amp; Category:</span>
                            <span className="font-mono font-semibold text-[var(--theme-text-primary)] tabular-nums">
                                {currencySymbol} {Number(expenseToReject.amount || 0).toLocaleString()} ({expenseToReject.category})
                            </span>
                        </div>
                        <div className="flex justify-between items-center gap-3">
                            <span className="text-[var(--theme-text-secondary)]">Description:</span>
                            <span className="text-[var(--theme-text-primary)] truncate max-w-[220px]">{expenseToReject.description}</span>
                        </div>
                    </div>
                )}

                <div>
                    <label className="text-xs text-[var(--theme-text-secondary)] font-medium mb-2 flex items-center gap-1.5">
                        <AlertTriangle size={13} className="text-[var(--theme-status-danger-text)]" />
                        <span>Select or Enter Mandatory Rejection Reason</span>
                    </label>

                    <div className="flex flex-wrap gap-1.5 mb-2.5">
                        {QUICK_REASONS.map(qr => (
                            <button
                                key={qr}
                                type="button"
                                onClick={() => setReason(qr)}
                                className={`text-[11px] px-2.5 py-1.5 rounded-lg border transition-all ${
                                    reason === qr
                                        ? 'bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)] font-medium'
                                        : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                                }`}
                            >
                                {qr}
                            </button>
                        ))}
                    </div>

                    <textarea
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-primary)] rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--theme-border-focus)] transition-colors resize-none h-20 placeholder:text-[var(--theme-text-secondary)]/50"
                        placeholder="Provide clear audit reason for rejecting this expense..."
                        aria-label="Rejection Reason"
                    />
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        Minimum 3 characters required. Logged permanently under the reviewing supervisor.
                    </span>
                </div>

                <div className="flex justify-end items-center gap-2 pt-2 border-t border-[var(--theme-border)]">
                    <button
                        type="button"
                        onClick={handleClose}
                        className="min-h-11 px-3.5 py-2 text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors"
                        disabled={isSubmitting}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={reason.trim().length < 3 || isSubmitting}
                        className="min-h-11 px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
                    >
                        {isSubmitting && <Loader2 className="animate-spin" size={14} />}
                        <span>{isSubmitting ? 'Recording Rejection...' : 'Confirm Rejection'}</span>
                    </button>
                </div>
            </div>
        </Modal>
    );
};

export default RejectExpenseModal;
