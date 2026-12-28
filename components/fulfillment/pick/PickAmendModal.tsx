import { useSubmitPickAdjustments } from '../../../hooks/useSubmitPickAdjustments';
import { parsePickAmendedQuantity, recordedPickedQuantity } from '../../../utils/pickRecordedQuantity';
import React, { useState, useEffect, useRef } from 'react';
import {
    X, Edit3, AlertTriangle, CheckCircle, Loader2, FileEdit, ShieldAlert, ArrowRight, Send
} from 'lucide-react';
import { WMSJob, User } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { useLanguage } from '../../../contexts/LanguageContext';
import {
    PICK_AMEND_REASON_CODES,
    AUTHORIZED_PICK_AMENDMENT_ROLES,
    PickAmendReasonCode
} from '../../../services/pick-amendment.service';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';

interface AmendLine {
    index: number;
    name: string;
    sku: string;
    required: number;
    picked: number;
    amended: string; // controlled input
}

interface PickAmendModalProps {
    isOpen: boolean;
    onClose: () => void;
    job: WMSJob;
    currentUser: User | null;
    addNotification: (type: 'success' | 'alert' | 'info', msg: string) => void;
    refreshData: () => Promise<void>;
}

export const PickAmendModal: React.FC<PickAmendModalProps> = ({
    isOpen,
    onClose,
    job,
    currentUser,
    addNotification,
    refreshData,
}) => {
    const { t } = useLanguage();
    const [lines, setLines] = useState<AmendLine[]>([]);
    const [reasonCode, setReasonCode] = useState<PickAmendReasonCode>('BIN_SHORTAGE');
    const [reasonNotes, setReasonNotes] = useState('');
    const submit = useSubmitPickAdjustments();
    const lock = useRef(false);
    const attempt = useRef<{ signature: string; requestId: string } | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const dialogRef = useFulfillmentDialogFocus(isOpen, onClose, !isSubmitting);
    const [step, setStep] = useState<'EDIT' | 'CONFIRM'>('EDIT');

    useEffect(() => {
        if (!isOpen || !job?.lineItems) return;
        setStep('EDIT');
        setReasonNotes('');
        setReasonCode('BIN_SHORTAGE');
        attempt.current = null;
        setLines(
            job.lineItems.flatMap((item, idx) => {
                const picked = recordedPickedQuantity(item);
                if (picked === null) return [];
                return [{
                index: idx,
                name: item.name || t('warehouse.picking.unknownUser'),
                sku: item.sku || '',
                required: item.expectedQty,
                picked,
                amended: String(picked),
                }];
            })
        );

    }, [isOpen, job, t]);

    if (!isOpen || !job) return null;

    const userRole = (currentUser?.role || '').trim().toLowerCase();
    const isManager = AUTHORIZED_PICK_AMENDMENT_ROLES.includes(userRole);

    const hasChanges = lines.some(l => {
        const val = parsePickAmendedQuantity(l.amended);
        return val !== null && val !== l.picked;
    });

    const validEdits = lines.every(line => parsePickAmendedQuantity(line.amended) !== null);

    const handleAmendChange = (idx: number, val: string) => {
        setLines(prev => prev.map((l, i) => i === idx ? { ...l, amended: val } : l));
    };

    const handleConfirm = async () => {
        if (isSubmitting || !isManager || !hasChanges || !validEdits) return;
        if (!reasonNotes.trim()) {
            addNotification('alert', t('warehouse.picking.pleaseEnterReason') || 'Please enter an explanatory reason for the amendment.');
            return;
        }
        if (!currentUser?.id) {
            addNotification('alert', t('warehouse.picking.amendmentSignIn'));
            return;
        }

        if (lock.current) return;
        lock.current = true;
        setIsSubmitting(true);
        try {
            const changes = lines.flatMap(line => {
                const quantity = parsePickAmendedQuantity(line.amended);
                return quantity === null || quantity === line.picked ? [] : [{ index: line.index, quantity }];
            });
            const reason = `${reasonCode}: ${reasonNotes.trim()}`;
            const signature = JSON.stringify([job.id, changes, reason]);
            if (attempt.current?.signature !== signature) attempt.current = { signature, requestId: crypto.randomUUID() };
            const result = await submit.mutateAsync({
                requestId: attempt.current.requestId, jobId: job.id, kind: 'amend', reason, lines: changes
            });
            addNotification('success', t('warehouse.picking.amendmentRequested', { count: result.requestIds.length }));
            onClose();
            void refreshData().catch(() => undefined);
        } catch {
            addNotification('alert', t('warehouse.picking.amendmentSaveUnconfirmed'));
        } finally {
            lock.current = false;
            setIsSubmitting(false);
        }
    };

    return (
        <div className="workspace-modal fixed inset-0 bg-[color-mix(in_srgb,var(--theme-overlay)_70%,transparent)] flex items-center justify-center z-[300] p-2 sm:p-4 overflow-y-auto">
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('warehouse.picking.amendPickQuantities')} className="ui-dialog w-full max-w-2xl flex flex-col max-h-[92dvh] overflow-hidden relative">
                {/* Header */}
                <div className="p-4 sm:p-6 border-b border-[var(--theme-border)] bg-[var(--theme-bg-card)] flex justify-between items-center shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-[var(--theme-status-warning-bg)] rounded-2xl border border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)]">
                            <FileEdit size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">
                                    {t('warehouse.picking.amendPickQuantities')}
                                </h3>
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[var(--theme-text-secondary)] font-mono">
                                <span>{formatJobId(job)}</span>
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        disabled={isSubmitting}
                        className="ui-action ui-action--ghost min-h-11 min-w-11 shrink-0"
                        aria-label={t('warehouse.dismiss')}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Auth guard */}
                {!isManager ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 sm:p-10 text-center">
                        <div className="p-4 bg-[var(--theme-status-danger-bg)] rounded-2xl border border-[var(--theme-status-danger-border)] mb-4 text-[var(--theme-status-danger-text)]">
                            <ShieldAlert size={32} />
                        </div>
                        <p className="text-sm font-bold text-[var(--theme-text-primary)] uppercase tracking-wider">
                            {t('warehouse.picking.supervisorRequired') || 'Supervisory Authority Required'}
                        </p>
                        <p className="text-xs text-[var(--theme-text-secondary)] mt-2 max-w-md">
                            {t('warehouse.picking.amendmentSupervisorOnly')}
                        </p>
                    </div>
                ) : step === 'EDIT' ? (
                    <>
                        {/* Info Banner */}
                        <div className="mx-4 sm:mx-6 mt-4 p-3.5 bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] rounded-2xl flex items-start gap-2.5 shrink-0">
                            <AlertTriangle size={15} className="text-[var(--theme-status-warning-text)] mt-0.5 shrink-0" />
                            <div className="text-[11px] text-[var(--theme-text-primary)] leading-relaxed">
                                {t('warehouse.picking.amendmentPreservesReceipt')}
                            </div>
                        </div>

                        {/* Line Items */}
                        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 custom-scrollbar bg-[var(--theme-bg-subtle)]">
                            <p className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider mb-2">
                                {t('warehouse.picking.correctQuantities')}
                            </p>
                            {lines.map((line, i) => {
                                const amendedVal = parsePickAmendedQuantity(line.amended);
                                const isDiff = amendedVal !== null && amendedVal !== line.picked;
                                const isOver = amendedVal !== null && amendedVal > line.required;
                                return (
                                    <div
                                        key={i}
                                        className={`p-4 rounded-2xl border transition-colors ${
                                            isDiff ? 'bg-[var(--theme-bg-card)] border-[var(--theme-status-warning-border)]' : 'bg-[var(--theme-bg-card)] border-[var(--theme-border)]'
                                        }`}
                                    >
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="min-w-0 text-sm font-semibold text-[var(--theme-text-primary)] tracking-tight break-words">{line.name}</p>
                                                <p className="text-[11px] font-mono text-[var(--theme-text-secondary)] uppercase tracking-wider mt-0.5">{line.sku}</p>
                                            </div>
                                            <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                                                <div className="text-center">
                                                    <p className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider">{t('warehouse.expected')}</p>
                                                    <p className="text-sm font-bold text-[var(--theme-text-primary)] font-mono">{line.required}</p>
                                                </div>
                                                <div className="text-center">
                                                    <p className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider">{t('warehouse.picking')}</p>
                                                    <p className={`text-sm font-bold font-mono ${isDiff ? 'line-through text-[var(--theme-text-secondary)]' : 'text-[var(--theme-text-primary)]'}`}>{line.picked}</p>
                                                </div>
                                                {isDiff && <ArrowRight size={14} className="text-[var(--theme-status-warning-text)]" />}
                                                <div className="text-center">
                                                    <p className="text-[11px] font-semibold text-[var(--theme-status-warning-text)] uppercase tracking-wider">{t('warehouse.picking.correctTo')}</p>
                                                    <input
                                                        type="number"
                                                        inputMode="decimal"
                                                        pattern="[0-9]*"
                                                        min={0}
                                                        step="any"
                                                        value={line.amended}
                                                        onChange={e => handleAmendChange(i, e.target.value)}
                                                        aria-label={t('warehouse.picking.amendedQuantity')}
                                                        title={t('warehouse.picking.amendedQuantity')}
                                                        placeholder="0"
                                                        className={`w-16 text-center text-sm font-bold font-mono border rounded-xl px-2 py-1.5 focus:outline-none transition-colors min-h-[36px] ${
                                                            isOver
                                                                ? 'border-[var(--theme-status-danger-border)] bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)]'
                                                                : 'border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] border-[var(--theme-status-warning-border)]'
                                                        }`}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                        {isOver && (
                                            <p className="text-[11px] text-[var(--theme-status-danger-text)] font-semibold mt-1 text-right">{t('warehouse.picking.exceedsExpectedWarning')}</p>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Structured Reason Code & Explanatory Note */}
                        <div className="p-4 sm:p-6 bg-[var(--theme-bg-card)] border-t border-[var(--theme-border)] space-y-3 shrink-0">
                            <div>
                                <label className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider block mb-1">
                                    Structured Reason Code (Rule 18 Mandatory)
                                </label>
                                <select
                                    value={reasonCode}
                                    onChange={e => setReasonCode(e.target.value as PickAmendReasonCode)}
                                    className="w-full text-xs font-medium border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] rounded-xl px-3 py-2.5 text-[var(--theme-text-primary)] focus:outline-none border-[var(--theme-status-warning-border)] min-h-[44px]"
                                >
                                    {PICK_AMEND_REASON_CODES.map(rc => (
                                        <option key={rc.code} value={rc.code}>
                                            {rc.label} ({rc.code})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider block mb-1">
                                    {t('warehouse.picking.reasonForAmendment') || 'Explanatory Note'}
                                </label>
                                <textarea
                                    value={reasonNotes}
                                    onChange={e => setReasonNotes(e.target.value)}
                                    placeholder={t('warehouse.picking.reasonPlaceholder') || 'Detail the specific bin condition, item condition, or supervisor finding...'}
                                    rows={2}
                                    className="w-full text-xs border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] rounded-xl px-3 py-2.5 text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-secondary)] focus:outline-none border-[var(--theme-status-warning-border)] transition-colors resize-none"
                                />
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="p-4 sm:p-5 border-t border-[var(--theme-border)] bg-[var(--theme-bg-card)] flex justify-between items-center shrink-0">
                            <button
                                onClick={onClose}
                        disabled={isSubmitting}
                                className="px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors min-h-[44px]"
                            >
                                {t('warehouse.dismiss')}
                            </button>
                            <button
                                disabled={!hasChanges || !validEdits || reasonNotes.trim().length < 4}
                                onClick={() => setStep('CONFIRM')}
                                className="px-6 py-2.5 bg-[var(--theme-status-warning-bg)] bg-[var(--theme-status-warning-bg)] disabled:opacity-40 text-[var(--theme-text-primary)] font-semibold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-2 min-h-[44px]"
                            >
                                <Edit3 size={14} /> {t('warehouse.picking.reviewChanges')}
                            </button>
                        </div>
                    </>
                ) : (
                    /* CONFIRM STEP */
                    <>
                        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 custom-scrollbar bg-[var(--theme-bg-subtle)]">
                            <p className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider">
                                {t('warehouse.picking.confirmTheseCorrections') || 'Confirm Supervisory Overrides'}
                            </p>
                            {lines.filter(l => {
                                const v = parsePickAmendedQuantity(l.amended);
                                return v !== null && v !== l.picked;
                            }).map((line, i) => {
                                const delta = (parsePickAmendedQuantity(line.amended) ?? line.picked) - line.picked;
                                return (
                                    <div key={i} className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-status-warning-border)] flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-semibold text-[var(--theme-text-primary)] uppercase">{line.name}</p>
                                            <p className="text-[11px] font-mono text-[var(--theme-text-secondary)] mt-0.5">{line.sku}</p>
                                            <span className="inline-block mt-1 text-[11px] font-semibold font-mono text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)]">
                                                {t(delta < 0 ? 'warehouse.picking.correctionIncreaseStock' : 'warehouse.picking.correctionDecreaseStock')}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="text-sm font-semibold font-mono text-[var(--theme-text-secondary)] line-through">{line.picked}</span>
                                            <ArrowRight size={14} className="text-[var(--theme-status-warning-text)]" />
                                            <span className="text-sm font-bold font-mono text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)]">{line.amended}</span>
                                        </div>
                                    </div>
                                );
                            })}

                            <div className="p-3.5 ui-card space-y-1 font-mono text-[11px]">
                                <div className="flex justify-between text-[var(--theme-text-secondary)]">
                                    <span>Supervisor: {currentUser?.name} ({currentUser?.role})</span>
                                </div>
                                <p className="text-[var(--theme-text-secondary)] font-semibold uppercase">
                                    Reason: {reasonCode}
                                </p>
                                <p className="text-[var(--theme-text-primary)] italic font-sans">{reasonNotes}</p>
                            </div>
                        </div>

                        <div className="p-4 sm:p-5 border-t border-[var(--theme-border)] bg-[var(--theme-bg-card)] flex justify-between items-center shrink-0">
                            <button
                                onClick={() => setStep('EDIT')}
                                disabled={isSubmitting}
                                className="px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors min-h-[44px]"
                            >
                                {t('warehouse.back')}
                            </button>
                            <button
                                disabled={isSubmitting}
                                onClick={handleConfirm}
                                className="px-6 py-2.5 bg-[var(--theme-status-warning-bg)] bg-[var(--theme-status-warning-bg)] disabled:opacity-50 text-[var(--theme-text-primary)] font-semibold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-2 min-h-[44px]"
                            >
                                {isSubmitting
                                    ? <><Loader2 size={14} className="animate-spin" /> {t('warehouse.saving')}</>
                                    : <><Send size={14} /> {t('warehouse.picking.submitAmendmentAndStockRequests') || 'Submit Amendment & Stock Requests'}</>
                                }
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};
