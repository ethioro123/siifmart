import React from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, AlertTriangle, CheckCircle, Truck, UserCheck, X } from 'lucide-react';
import { WMSJob, ReceivingItem, Product, User } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';
import { LiveCustodyCapture } from '../custody/LiveCustodyCapture';
import { useCustodyEvidence } from '../../../hooks/useCustodyEvidence';

interface CustodyHandshakeModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (custody: { evidenceId: string; pin: string }) => Promise<void>;
    activeTransferJob: WMSJob;
    transferReceiveItems: ReceivingItem[];
    allProducts: Product[];
    products?: Product[];
    currentUser: User | null;
    driverName?: string;
    isSubmitting: boolean;
    verifiedHasDiscrepancy?: boolean;
    verifiedDiscrepancyCount?: number;
}

export const CustodyHandshakeModal: React.FC<CustodyHandshakeModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    activeTransferJob,
    transferReceiveItems,
    allProducts,
    products = [],
    currentUser,
    driverName = 'Assigned Driver / Logistics Courier',
    isSubmitting,
    verifiedHasDiscrepancy,
    verifiedDiscrepancyCount
}) => {
    const { t } = useLanguage();
    const dialogRef = useFulfillmentDialogFocus(isOpen, onClose, !isSubmitting);
    const isBlindReceiving = true;
    const custody = useCustodyEvidence('store_transfer', activeTransferJob.id);
    const [evidenceId, setEvidenceId] = React.useState('');
    const [captureRejected, setCaptureRejected] = React.useState(false);
    const [pin, setPin] = React.useState('');
    const [confirmPin, setConfirmPin] = React.useState('');
    const [pinMessage, setPinMessage] = React.useState('');    const clearPin = () => { setPin(''); setConfirmPin(''); setPinMessage(''); };

    React.useEffect(() => {
        setEvidenceId('');
        setCaptureRejected(false);
        clearPin();
    }, [isOpen, activeTransferJob.id]);


    if (!isOpen) return null;

    // Evaluate discrepancies
    const discrepantItems = transferReceiveItems.filter(item => item.condition === 'Damaged' || item.condition === 'Short');

    const hasDiscrepancy = verifiedHasDiscrepancy ?? discrepantItems.length > 0;
    const displayedDiscrepantItems = discrepantItems;
    const totalDiscrepantUnits = verifiedDiscrepancyCount ?? discrepantItems.reduce((sum, item) => {
        const diff = Math.abs((item.expectedQty || 0) - (item.receivedQty || 0));
        return sum + (diff > 0 ? diff : (item.condition === 'Damaged' ? item.receivedQty || 1 : 0));
    }, 0);

    const handleExecute = async () => {
        if (isSubmitting) return;
        if (!evidenceId || captureRejected || !/^\d{4}$/.test(pin) || custody.pinStatus.data !== true) return;
        await onConfirm({ evidenceId, pin });
    };

    const configurePin = async () => {
        if (!evidenceId || custody.pinStatus.data !== false) return;
        setPinMessage('');
        if (!/^\d{4}$/.test(pin) || pin !== confirmPin) {
            setPinMessage(t('warehouse.custodyPinMismatch'));
            return;
        }
        try {
            await custody.setPin.mutateAsync(pin);
            setConfirmPin('');
            setPinMessage(t('warehouse.custodyPinSaved'));
        } catch (error) {
            setPinMessage(t('warehouse.custodyPinSaveFailed'));
        }
    };

    const modalContent = (
        <div className="workspace-modal fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-[color-mix(in_srgb,var(--theme-overlay)_70%,transparent)]">
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('warehouse.receiptAccountability')} className="ui-dialog max-w-xl w-full overflow-hidden flex flex-col max-h-[90dvh]">

                {/* Header */}
                <div className="px-6 py-4 border-b border-[var(--theme-border)] flex items-center justify-between bg-[var(--theme-bg-subtle)]">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className={`p-2.5 rounded-xl ${hasDiscrepancy ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]' : 'bg-primary/10 text-primary'}`}>
                            {hasDiscrepancy ? <AlertTriangle size={22} /> : <ShieldCheck size={22} />}
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-[var(--theme-text-primary)] tracking-tight">
                                {t('warehouse.receiptAccountability')}
                            </h3>
                            <p className="text-sm text-[var(--theme-text-secondary)]">
                                {t('warehouse.blindCountRecordedToReceiver')}
                            </p>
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

                {/* Body Content */}
                <div className="p-4 sm:p-6 overflow-y-auto space-y-4 custom-scrollbar text-sm">

                    {/* Legal Custody Notice */}
                    <div className="p-3.5 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] leading-relaxed font-normal">
                        {t('warehouse.legalCustodyNotice')}
                    </div>

                    {/* Parties Handshake Card */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]">
                            <div className="flex items-center gap-1.5 mb-1 text-[11px] font-semibold text-[var(--theme-status-warning-text)] uppercase tracking-wider">
                                <Truck size={14} /> {t('warehouse.relinquishingCustody')}
                            </div>
                            <p className="font-bold text-[var(--theme-text-primary)] break-words text-sm leading-tight">{driverName}</p>
                            <p className="text-[11px] text-[var(--theme-text-secondary)] font-mono">{t('warehouse.transitDriverCourier')}</p>
                        </div>

                        <div className="p-3.5 rounded-xl border border-primary/20 bg-primary/5">
                            <div className="flex items-center gap-1.5 mb-1 text-[11px] font-semibold text-primary uppercase tracking-wider">
                                <UserCheck size={14} /> {t('warehouse.assumingCustody')}
                            </div>
                            <p className="font-bold text-[var(--theme-text-primary)] break-words text-sm leading-tight">{currentUser?.name || 'Receiver Staff'}</p>
                            <p className="text-[11px] text-primary font-mono">{t('warehouse.storeReceivingCustodian')}</p>
                        </div>
                    </div>

                    {/* Clean Receipt vs Discrepancy Alert */}
                    {!hasDiscrepancy ? (
                        <div className="p-4 rounded-xl bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] flex items-center gap-3">
                            <CheckCircle size={20} className="text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] shrink-0" />
                            <div>
                                <p className="font-bold text-sm tracking-tight">{t('warehouse.countMatchedDispatchRecord')}</p>
                                <p className="text-[11px] text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] mt-0.5">
                                    {t('warehouse.allUnitsGoodCondition', { jobId: formatJobId(activeTransferJob) })}
                                </p>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div className="p-3.5 rounded-xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] flex items-start gap-3">
                                <AlertTriangle size={18} className="text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-bold tracking-tight">
                                        {totalDiscrepantUnits > 0
                                            ? t('warehouse.receiptVarianceRecorded', { count: totalDiscrepantUnits })
                                            : t('warehouse.conditionIssueRecorded', { count: discrepantItems.length })}
                                    </p>
                                    <p className="text-[11px] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] mt-0.5">
                                        {t('warehouse.varianceAttributionNotice')}
                                    </p>
                                </div>
                            </div>

                            {/* Item condition notes */}
                            {displayedDiscrepantItems.length > 0 && <div className="border border-[var(--theme-border)] rounded-xl overflow-hidden divide-y divide-[var(--theme-border)]">
                                {displayedDiscrepantItems.map((item, idx) => {
                                    const product = allProducts.find(p => p.id === item.productId) || products.find(p => p.id === item.productId);
                                    const expected = item.expectedQty || 0;
                                    const received = item.receivedQty || 0;
                                    const variance = received - expected;

                                    return (
                                        <div key={idx} className="p-3 flex items-center justify-between bg-[var(--theme-bg-subtle)]">
                                            <div className="min-w-0 flex-1 mr-3">
                                                <p className="font-bold text-[var(--theme-text-primary)] truncate">{product?.name || 'Item'}</p>
                                                <p className="text-[11px] text-[var(--theme-text-secondary)] font-mono">{product?.sku} · Condition: <span className="font-semibold text-[var(--theme-status-warning-text)]">{item.condition}</span></p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <span className={`font-mono font-bold text-xs px-2 py-0.5 rounded-full ${variance < 0 ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)]' : 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] border border-[var(--theme-status-warning-border)]'}`}>
                                                    {isBlindReceiving
                                                        ? `Counted: ${received} (Variance)`
                                                        : `${variance > 0 ? `+${variance}` : variance} (${received}/${expected})`}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>}
                        </div>
                    )}

                    <LiveCustodyCapture
                        key={activeTransferJob.id}
                        stage="store_transfer"
                        referenceId={activeTransferJob.id}
                        onCaptured={(savedEvidenceId, outcome) => {
                            clearPin();
                            setCaptureRejected(Boolean(savedEvidenceId) && outcome === 'rejected');
                            setEvidenceId(outcome === 'accepted' ? savedEvidenceId : '');
                        }}
                        t={t}
                    />

                    {evidenceId && <section className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] p-4 space-y-3">
                        <h4 className="font-semibold text-[var(--theme-text-primary)]">{t('warehouse.custodyAcceptancePin')}</h4>
                        <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.custodyAcceptancePinNote')}</p>
                        {custody.pinStatus.data !== undefined && <label className="text-sm space-y-1 block"><span>{custody.pinStatus.data ? t('warehouse.custodyEnterPin') : t('warehouse.custodyCreatePin')}</span>
                            <input type="password" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="off"
                                value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                                className="ui-input w-full min-h-11 font-mono tracking-[0.5em]" />
                        </label>}
                        {custody.pinStatus.data === false && <>
                            <label className="text-sm space-y-1 block"><span>{t('warehouse.custodyConfirmPin')}</span>
                                <input type="password" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="off"
                                    value={confirmPin} onChange={event => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                                    className="ui-input w-full min-h-11 font-mono tracking-[0.5em]" />
                            </label>
                            <button type="button" onClick={() => void configurePin()} disabled={custody.setPin.isPending}
                                className="ui-action ui-action--secondary min-h-11 w-full">{t('warehouse.custodySavePin')}</button>
                        </>}
                        {custody.pinStatus.isLoading && <p role="status" className="text-sm">{t('warehouse.custodyCheckingPin')}</p>}
                        {custody.pinStatus.isError && <div className="space-y-2">
                            <p role="alert" className="text-sm">{t('warehouse.custodyPinStatusFailed')}</p>
                            <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={() => void custody.pinStatus.refetch()}>
                                {t('warehouse.custodyGeofenceRetry')}
                            </button>
                        </div>}
                        {pinMessage && <p role="status" className="text-sm">{pinMessage}</p>}
                    </section>}

                </div>

                {/* Footer Actions */}
                <div className="p-3 sm:px-6 border-t border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--theme-bg-subtle)]">
                    <button
                        onClick={onClose}
                        disabled={isSubmitting}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--theme-border)] text-[var(--theme-text-secondary)] font-semibold hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)] transition-all text-xs touch-manipulation"
                    >
                        {t('warehouse.reviseCounts')}
                    </button>
                    <button
                        onClick={handleExecute}
                        disabled={isSubmitting || !evidenceId || captureRejected || custody.pinStatus.data !== true || !/^\d{4}$/.test(pin)}
                        className={`min-h-[44px] flex-1 py-2.5 px-4 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed touch-manipulation ${!isSubmitting
                            ? hasDiscrepancy
                                ? 'bg-[var(--theme-status-warning-bg)] bg-[var(--theme-status-warning-bg)] text-[var(--theme-text-primary)] active:scale-[0.99] cursor-pointer'
                                : 'bg-[var(--theme-primary)] hover:opacity-90 text-[var(--theme-primary-text)] active:scale-[0.99] cursor-pointer'
                            : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] opacity-50 cursor-not-allowed border border-[var(--theme-border)]'
                        }`}
                    >
                        <ShieldCheck size={16} />
                        {isSubmitting ? t('warehouse.custodyRecordingReceipt') : hasDiscrepancy ? t('warehouse.acceptVarianceAndTakeCustody') : t('warehouse.confirmReceiptAndTakeCustody')}
                    </button>
                </div>
            </div>
        </div>
    );

    return createPortal(modalContent, document.body);
};
