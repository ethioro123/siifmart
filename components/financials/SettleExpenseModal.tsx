import React, { useState } from 'react';
import { Loader2, CreditCard, ShieldCheck } from 'lucide-react';
import { useFinance } from './FinanceContext';
import Modal from '../Modal';

export const SettleExpenseModal: React.FC = () => {
    const {
        isSettleExpenseModalOpen = false,
        setIsSettleExpenseModalOpen,
        expenseToSettle,
        handleConfirmSettleExpense,
        isSubmitting,
        currencySymbol
    } = useFinance();

    const [paymentRef, setPaymentRef] = useState('');

    const handleClose = () => {
        setPaymentRef('');
        setIsSettleExpenseModalOpen?.(false);
    };

    const handleConfirm = async () => {
        if (paymentRef.trim().length < 4 || !handleConfirmSettleExpense) return;
        await handleConfirmSettleExpense(paymentRef.trim());
        setPaymentRef('');
    };

    return (
        <Modal
            isOpen={isSettleExpenseModalOpen}
            onClose={handleClose}
            title="Record Expense Settlement"
            size="md"
        >
            <div className="p-5 space-y-4">
                <div className="flex items-center gap-3.5 p-3.5 bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] rounded-xl">
                    <div className="p-2.5 rounded-xl shrink-0 text-[var(--theme-status-success-text)]">
                        <ShieldCheck size={22} />
                    </div>
                    <div>
                        <h4 className="text-sm font-semibold text-[var(--theme-text-primary)]">Verified Disbursement Reference</h4>
                        <p className="text-[var(--theme-text-secondary)] text-xs mt-0.5 leading-relaxed">
                            Only approved expenses can be marked Paid. Enter the manual bank transfer, mobile money, or voucher reference.
                        </p>
                    </div>
                </div>

                {expenseToSettle && (
                    <div className="bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl p-3.5 space-y-2 text-xs">
                        <div className="flex justify-between items-center">
                            <span className="text-[var(--theme-text-secondary)]">Voucher ID:</span>
                            <span className="font-mono text-[var(--theme-text-primary)] font-medium">#{expenseToSettle.id.slice(0, 8)}</span>
                        </div>
                        <div className="flex justify-between items-center">
                            <span className="text-[var(--theme-text-secondary)]">Approved Amount:</span>
                            <span className="font-mono font-semibold text-[var(--theme-text-primary)] tabular-nums">
                                {currencySymbol} {Number(expenseToSettle.amount || 0).toLocaleString()}
                            </span>
                        </div>
                        <div className="flex justify-between items-center gap-3">
                            <span className="text-[var(--theme-text-secondary)]">Approved By:</span>
                            <span className="text-[var(--theme-text-primary)]">{expenseToSettle.approvedBy || 'Verified Supervisor'}</span>
                        </div>
                    </div>
                )}

                <div>
                    <label className="text-xs text-[var(--theme-text-secondary)] font-medium mb-2 flex items-center gap-1.5">
                        <CreditCard size={13} className="text-[var(--theme-status-success-text)]" />
                        <span>Payment / Transfer Reference</span>
                    </label>
                    <input
                        type="text"
                        value={paymentRef}
                        onChange={(e) => setPaymentRef(e.target.value)}
                        className="w-full min-h-11 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-primary)] rounded-xl px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--theme-border-focus)] placeholder:text-[var(--theme-text-secondary)]/50"
                        placeholder="e.g., CBE-FT-261113-0042 or MPESA-TXN-8821"
                        aria-label="Payment Reference"
                    />
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        Minimum 4 characters required. Recorded atomically in the ledger and audit log.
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
                        disabled={paymentRef.trim().length < 4 || isSubmitting}
                        className="min-h-11 px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
                    >
                        {isSubmitting && <Loader2 className="animate-spin" size={14} />}
                        <span>{isSubmitting ? 'Recording Payment...' : 'Confirm Settlement'}</span>
                    </button>
                </div>
            </div>
        </Modal>
    );
};

export default SettleExpenseModal;
