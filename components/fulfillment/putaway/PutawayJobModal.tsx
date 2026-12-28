import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';
import {
    X, Package, MapPin, CheckCircle, ArrowRight, ArrowLeft, Loader2, Lock, Trash2
} from 'lucide-react';
import { WMSJob, User, Site, Product, Employee } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { useLanguage } from '../../../contexts/LanguageContext';
import { PutawayStepIndicator, PutawayStep } from './steps/PutawayStepIndicator';
import { Step1PutawayIntake } from './steps/Step1PutawayIntake';
import { Step2PutawayRouting } from './steps/Step2PutawayRouting';
import { Step3PutawayPlacement } from './steps/Step3PutawayPlacement';

export const formatBeautifulLocation = (loc: string | undefined, theme: 'purple' | 'cyan' | 'woody' = 'woody') => {
    if (!loc || loc === 'PENDING' || loc === 'Unassigned') {
        return <span className="text-sm font-semibold font-mono text-[var(--theme-text-primary)] tracking-wider">{loc || 'PENDING'}</span>;
    }

    const parts = loc.split('-').map(p => p.trim());

    if (parts.length >= 3) {
        return (
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border border-[var(--theme-accent)]/20 bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] whitespace-nowrap">
                    {parts[0]}
                </span>
                <span className="text-[var(--theme-text-secondary)] opacity-40 font-semibold text-[11px] select-none">/</span>
                <span className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] whitespace-nowrap">
                    {parts[1]}
                </span>
                <span className="text-[var(--theme-text-secondary)] opacity-40 font-semibold text-[11px] select-none">/</span>
                <span className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] whitespace-nowrap">
                    {parts[2]}
                </span>
            </div>
        );
    }

    return <span className="text-sm font-semibold font-mono text-[var(--theme-text-primary)] tracking-wider uppercase">{loc}</span>;
};

interface PutawayJobModalProps {
    isOpen: boolean;
    onClose: () => void;
    job: WMSJob;
    user: User | null;
    sites: Site[];
    products: Product[];
    onStartPutaway: (job: WMSJob) => void;
    onCompleteJob: (job: WMSJob) => void;
    isSubmitting: boolean;
    currentItem?: any;
    resolveOrderRef: (ref?: string) => string;
    employees?: Employee[];
    t: (key: string) => string;
    onUpdateItemSlot?: (item: any, qty: number) => void;
    onDeleteJob?: (jobId: string) => void | Promise<void>;
}

export const PutawayJobModal: React.FC<PutawayJobModalProps> = ({
    isOpen,
    onClose,
    job,
    user,
    sites,
    products,
    onStartPutaway,
    onCompleteJob,
    isSubmitting,
    currentItem,
    resolveOrderRef,
    employees = [],
    t,
    onUpdateItemSlot,
    onDeleteJob,
}) => {
    const [confirmCancel, setConfirmCancel] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [cancelError, setCancelError] = useState(false);
    const cancelLock = useRef(false);
    const busy = isSubmitting || cancelling;
    const close = () => { if (!busy && !cancelLock.current) onClose(); };
    const dialogRef = useFulfillmentDialogFocus(isOpen, close, !busy);
    const [step, setStep] = useState<PutawayStep>('INTAKE');
    const canCancel = job.status === 'Pending' && (job.lineItems || []).every(item => item.status === 'Pending' && !item.pickedQty) && ['group_ceo', 'country_managing_director', 'warehouse_manager', 'country_operations_director', 'regional_operations_manager'].includes(user?.role || '');

    const getProduct = (item: any) => {
        const targetSiteId = job?.siteId || (job as any)?.site_id;
        return products.find(p => (p.id === item.productId || p.sku === item.sku) && (p.siteId === targetSiteId || p.site_id === targetSiteId));
    };

    const sourceSite = sites.find(s => s.id === job?.sourceSiteId || s.id === (job as any)?.site_id);
    const totalItems = job?.lineItems?.length || 0;
    const completedItems = job?.lineItems?.filter(i => ['Completed', 'Picked', 'Short'].includes(i.status)).length || 0;
    const progressPercent = totalItems > 0 ? (completedItems / totalItems) * 100 : 0;
    const isFullySlotted = completedItems === totalItems && totalItems > 0;
    const isCompleted = job?.status === 'Completed';

    const totalUnits = useMemo(() => {
        return (job?.lineItems || []).reduce((sum, item) => sum + (item.expectedQty || (item as any).quantity || 1), 0);
    }, [job?.lineItems]);

    const hasColdItems = useMemo(() => {
        return (job?.lineItems || []).some(item => ['Frozen', 'Dairy', 'Chilled'].includes(getProduct(item)?.category || ''));
    }, [job?.lineItems, products]);

    // Auto-select initial step on open
    const prevOpenRef = useRef(false);
    useEffect(() => {
        if (isOpen && !prevOpenRef.current) {
            setConfirmCancel(false);
            setCancelError(false);
            if (isFullySlotted || isCompleted) {
                setStep('PLACEMENT');
            } else {
                setStep('INTAKE');
            }
        }
        prevOpenRef.current = isOpen;
    }, [isOpen, isFullySlotted, isCompleted]);

    const handleItemSlotUpdate = (item: any, qty: number) => {
        if (onUpdateItemSlot) {
            onUpdateItemSlot(item, qty);
        } else {
            onStartPutaway(job);
        }
    };

    const cancelJob = async () => {
        if (!canCancel || !onDeleteJob || busy || cancelLock.current) return;
        cancelLock.current = true;
        setCancelling(true);
        setCancelError(false);
        try {
            await onDeleteJob(job.id);
            onClose();
        } catch {
            setCancelError(true);
        } finally {
            cancelLock.current = false;
            setCancelling(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="workspace-modal fixed inset-0 z-[160] flex items-center justify-center p-2 sm:p-4 bg-[color-mix(in_srgb,var(--theme-overlay)_70%,transparent)] overflow-x-hidden">
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('warehouse.tabs.putaway')} className="ui-dialog w-full max-w-4xl h-[92dvh] md:h-[88vh] flex flex-col overflow-hidden relative">
                {/* Header */}
                <div className="p-4 sm:p-5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-card)] shrink-0 z-10 flex justify-between items-start gap-2">
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                        <div className={`w-11 h-11 sm:w-13 sm:h-13 rounded-2xl flex items-center justify-center shrink-0 border ${
                            isFullySlotted
                                ? 'bg-[var(--theme-status-success-bg)] border-[var(--theme-status-success-border)] text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)]'
                                : 'bg-[var(--theme-accent)]/10 border-[var(--theme-accent)]/20 text-[var(--theme-accent)]'
                        }`}>
                            <Package size={22} />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <h2 className="text-base sm:text-xl font-bold text-[var(--theme-text-primary)] tracking-tight uppercase break-all font-mono">
                                    {formatJobId(job)}
                                </h2>
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)]">
                                    {job.priority || 'Normal'}
                                </span>
                            </div>
                            <div className="flex items-center gap-2 sm:gap-3 text-xs text-[var(--theme-text-secondary)] font-medium uppercase tracking-wider flex-wrap">
                                <span className="flex items-start gap-1 min-w-0 break-words text-[var(--theme-text-primary)]">
                                    <MapPin size={12} className="text-[var(--theme-accent)]" />
                                    {sourceSite?.name || 'Warehouse Floor'}
                                </span>
                                {job.orderRef && (
                                    <span className="font-mono text-[11px] break-all">
                                        {t('warehouse.ref') || 'Ref'}: {resolveOrderRef(job.orderRef)}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={close}
                        disabled={busy}
                        className="ui-action ui-action--ghost min-h-11 min-w-11 shrink-0"
                        aria-label={t('warehouse.dismiss')}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Step Indicator */}
                <PutawayStepIndicator
                    currentStep={step}
                    setStep={value => { if (!busy && !confirmCancel) setStep(value); }}
                    isFullySlotted={isFullySlotted}
                    t={t}
                />

                {/* Step Content */}
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {step === 'INTAKE' && (
                        <Step1PutawayIntake
                            job={job}
                            sourceSite={sourceSite}
                            totalItems={totalItems}
                            totalUnits={totalUnits}
                            hasColdItems={hasColdItems}
                            getProduct={getProduct}
                            onAdvanceToRouting={() => setStep('SLOTTING')}
                            onStartPutaway={onStartPutaway}
                            resolveOrderRef={resolveOrderRef}
                            t={t}
                        />
                    )}

                    {step === 'SLOTTING' && (
                        <Step2PutawayRouting
                            job={job}
                            products={products}
                            totalItems={totalItems}
                            completedItems={completedItems}
                            progressPercent={progressPercent}
                            isFullySlotted={isFullySlotted}
                            getProduct={getProduct}
                            onUpdateItemSlot={handleItemSlotUpdate}
                            onStartPutaway={onStartPutaway}
                            onAdvanceToPlacement={() => setStep('PLACEMENT')}
                            t={t}
                        />
                    )}

                    {step === 'PLACEMENT' && (
                        <Step3PutawayPlacement
                            job={job}
                            sourceSite={sourceSite}
                            totalItems={totalItems}
                            completedItems={completedItems}
                            isSubmitting={busy || confirmCancel}
                            onCompleteJob={onCompleteJob}
                            resolveOrderRef={resolveOrderRef}
                            t={t}
                        />
                    )}
                </div>

                {confirmCancel && <section className="border-t border-[var(--theme-border)] p-3 sm:p-4" aria-label={t('warehouse.putaway.cancelJob')}>
                    <p role="status">{t('warehouse.putaway.cancelJobPrompt')}</p>
                    {cancelError && <p role="alert">{t('warehouse.putaway.cancelJobFailed')}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className="ui-btn ui-btn-secondary min-h-11" disabled={busy}
                            onClick={() => { setConfirmCancel(false); setCancelError(false); }}>{t('warehouse.back')}</button>
                        <button type="button" className="ui-btn ui-btn-secondary min-h-11" disabled={busy}
                            onClick={() => void cancelJob()}>{t(cancelling ? 'warehouse.processingStatus' : 'warehouse.putaway.cancelJob')}</button>
                    </div>
                </section>}
                {/* Bottom Navigation Toolbar */}
                <div className="px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-4 border-t border-[var(--theme-border)] bg-[var(--theme-bg-card)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        {step === 'INTAKE' ? (
                            <button
                                type="button"
                                onClick={close}
                        disabled={busy}
                                className="min-h-[44px] px-4 md:px-5 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] font-semibold text-xs uppercase tracking-wider transition-colors active:scale-95 cursor-pointer touch-manipulation"
                            >
                                {t('warehouse.dismiss') || 'Dismiss'}
                            </button>
                        ) : (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                    if (step === 'PLACEMENT') setStep('SLOTTING');
                                    else if (step === 'SLOTTING') setStep('INTAKE');
                                }}
                                className="min-h-[44px] px-4 md:px-5 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-primary)] font-semibold text-xs uppercase tracking-wider flex items-center gap-2 hover:border-[var(--theme-accent)]/30 transition-colors active:scale-95 cursor-pointer touch-manipulation"
                            >
                                <ArrowLeft size={16} />
                                <span>{t('warehouse.back') || 'Back'}</span>
                            </button>
                        )}

                        {canCancel && onDeleteJob && !confirmCancel && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmCancel(true)}
                                className="min-h-[44px] px-3.5 md:px-4 rounded-xl bg-[var(--theme-status-danger-bg)] bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer touch-manipulation"
                                title={t('warehouse.putaway.cancelJob')}
                            >
                                <Trash2 size={14} />
                                <span>{t('warehouse.putaway.cancelJob')}</span>
                            </button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        {step === 'INTAKE' && (
                            <button
                                type="button"
                                onClick={() => onStartPutaway(job)}
                                disabled={busy || confirmCancel || isCompleted || !totalItems}
                                className="min-h-[44px] w-full sm:w-auto justify-center px-3 sm:px-5 md:px-7 rounded-xl bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] hover:opacity-90 font-semibold text-xs md:text-sm uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all active:scale-95 cursor-pointer touch-manipulation"
                            >
                                <span>{t('warehouse.putaway.startScanning') || 'Start scanning'}</span>
                                <ArrowRight size={16} />
                            </button>
                        )}

                        {step === 'SLOTTING' && (
                            <button
                                type="button"
                                disabled={busy || confirmCancel || isCompleted || !totalItems}
                                onClick={() => isFullySlotted ? setStep('PLACEMENT') : onStartPutaway(job)}
                                className={`min-h-[44px] w-full sm:w-auto justify-center px-3 sm:px-5 md:px-7 rounded-xl font-semibold text-xs md:text-sm uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all touch-manipulation ${
                                    isFullySlotted
                                        ? 'bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] hover:opacity-90 cursor-pointer active:scale-95'
                                        : 'bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-muted)] cursor-not-allowed opacity-50'
                                }`}
                            >
                                {!isFullySlotted && <Lock size={14} className="text-[var(--theme-text-muted)]" />}
                                <span>{isFullySlotted ? (t('warehouse.putaway.reviewCompletion') || 'Review completion') : (t('warehouse.putaway.startScanning') || 'Start scanning')}</span>
                                <ArrowRight size={16} />
                            </button>
                        )}

                        {step === 'PLACEMENT' && (
                            <button
                                type="button"
                                onClick={() => onCompleteJob(job)}
                                disabled={busy || confirmCancel || !isFullySlotted || isCompleted}
                                className="min-h-[44px] w-full sm:w-auto justify-center px-3 sm:px-6 md:px-8 rounded-xl bg-[var(--theme-status-success-bg)] bg-[var(--theme-status-success-bg)] text-[var(--theme-text-primary)] font-bold text-xs md:text-sm uppercase tracking-wider flex items-center gap-2 shadow-md transition-all active:scale-95 cursor-pointer touch-manipulation disabled:opacity-50"
                            >
                                {isSubmitting ? (
                                    <Loader2 size={16} className="animate-spin" />
                                ) : (
                                    <>
                                        <CheckCircle size={16} />
                                        <span>{t('warehouse.putaway.completePutaway') || 'Complete Putaway'}</span>
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default PutawayJobModal;
