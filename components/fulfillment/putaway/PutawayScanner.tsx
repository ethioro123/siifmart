import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';
import { matchesPutawayBarcode } from '../../../utils/putawayBarcode';
import { PutawayBinLotConflictError } from '../../../utils/putawayErrors';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { CheckCircle, X, RotateCcw } from 'lucide-react';
import { WMSJob, Product, JobItem } from '../../../types';
import { playBeep } from '../../../utils/audioUtils';
import { normalizeLocation } from '../../../utils/locationTracking';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { decodeLocation, isLocationBarcode, extractPrefixFromBarcode, extractSkuFromScan } from '../../../utils/locationEncoder';
import { useScanOnly } from '../../../hooks/useScanOnly';
import { useData } from '../../../contexts/DataContext';
import { validateCrossBorderSku } from '../../../utils/skuValidation';
import { logger } from '../../../utils/logger';
import { PutawayScannerLocationCard } from './components/PutawayScannerLocationCard';
import { PutawayScannerItemCard } from './components/PutawayScannerItemCard';
import { PutawayScannerQuantityCard } from './components/PutawayScannerQuantityCard';
import { PutawayScannerInputForm } from './components/PutawayScannerInputForm';
import { resolveFulfillmentScanningPolicy } from '../../../utils/receivingPolicy';
import { focusWithoutScroll } from '../../../utils/mobileFocus';

import { PutawayRoutingSuggestions, PutawayRoutingState } from './components/PutawayRoutingSuggestions';

interface PutawayScannerProps {
    job: WMSJob;
    currentItem: JobItem;
    currentProduct?: Product;
    onClose: () => void;
    onScanLocation: (location: string) => void | Promise<void>;
    onClearLocation?: () => void;
    onScanItem: (barcode: string, quantity?: number) => void | Promise<void>;
    isProcessing: boolean;
    recommendation?: { location: string; type: 'ASSIGNED' | 'SUGGESTED'; label: string } | null;
    routing?: PutawayRoutingState;
    allProducts: Product[];
    activeSiteId?: string;
    expectedPrefix?: string;
    t: (key: string, params?: Record<string, string | number>) => string;
}

export const PutawayScanner: React.FC<PutawayScannerProps> = ({
    job,
    currentItem,
    currentProduct,
    onClose,
    onScanLocation,
    onClearLocation,
    onScanItem,
    isProcessing,
    recommendation, routing,
    allProducts = [],
    activeSiteId,
    expectedPrefix,
    t
}) => {
    const { effectiveCountry, settings } = useData();
    const scanningPolicy = resolveFulfillmentScanningPolicy(settings, effectiveCountry);
    const [step, setStep] = useState<'LOCATION' | 'ITEM' | 'QUANTITY'>('LOCATION');
    const [scannedSku, setScannedSku] = useState<string>('');
    const [inputVal, setInputVal] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);
    const [showError, setShowError] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [awaitingOccupancyConfirmation, setAwaitingOccupancyConfirmation] = useState(false);
    const [awaitingMismatchConfirmation, setAwaitingMismatchConfirmation] = useState(false);
    const [confirmedBin, setConfirmedBin] = useState('');
    const [lastCheckedLocation, setLastCheckedLocation] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const scanLockRef = useRef(false);
    const close = () => {
        if (!isProcessing && !scanLockRef.current) onClose();
    };
    const dialogRef = useFulfillmentDialogFocus(true, close, !isProcessing);
    const resetBin = () => {
        onClearLocation?.();
        setConfirmedBin('');
        setScannedSku('');
        setInputVal('');
        setShowError(false);
        setStep('LOCATION');
    };

    const scanOnlyHandlers = useScanOnly(setInputVal, {
        onReject: (reason) => {
            setErrorMsg(reason);
            setShowError(true);
            setTimeout(() => setShowError(false), 2000);
        }
    });

    useEffect(() => {
        const timeout = setTimeout(() => {
            focusWithoutScroll(inputRef.current, true);
        }, 100);
        return () => clearTimeout(timeout);
    }, [step, isProcessing]);

    useEffect(() => {
        setStep('LOCATION');
        setScannedSku('');
        setConfirmedBin('');
        setShowError(false);
    }, [currentItem]);

    useEffect(() => {
        setInputVal('');
        setAwaitingOccupancyConfirmation(false);
        setAwaitingMismatchConfirmation(false);
        setLastCheckedLocation(null);
    }, [currentItem, step]);

    const rawBin = step === 'LOCATION' ? inputVal.trim().toUpperCase() : '';
    const candidateBin = isLocationBarcode(rawBin) ? decodeLocation(rawBin) : null;
    useEffect(() => {
        if (candidateBin !== lastCheckedLocation) {
            setAwaitingOccupancyConfirmation(false);
            setAwaitingMismatchConfirmation(false);
        }
    }, [candidateBin, lastCheckedLocation]);

    const currentOccupants = useMemo(() => {
        const targetSiteId = activeSiteId || job.siteId || (job as any).site_id;
        const canonLoc = step === 'LOCATION' ? candidateBin : confirmedBin;
        if (!canonLoc) return [];

        return allProducts.filter(p => {
            const pLoc = p.location || '';
            const normalizedPLoc = normalizeLocation(pLoc) || pLoc.trim().toUpperCase();
            return normalizedPLoc === canonLoc &&
                (p.siteId === targetSiteId || p.site_id === targetSiteId) &&
                p.id !== currentProduct?.id &&
                (p.stock || 0) > 0;
        });
    }, [candidateBin, confirmedBin, step, allProducts, activeSiteId, job.siteId, currentProduct]);

    const isStrictlyValid = useMemo(() => {
        if (step !== 'LOCATION') return inputVal.trim().length > 0;
        return isLocationBarcode(inputVal.trim().toUpperCase());
    }, [inputVal, step]);

    const conflictingOccupants = useMemo(() => {
        if (!currentOccupants.length || !currentItem?.sku) return [];
        return currentOccupants.filter(p => p.sku !== currentItem.sku);
    }, [currentOccupants, currentItem]);

    const isPlacementBlocked = conflictingOccupants.length > 0;

    useEffect(() => {
        if (step !== 'LOCATION' || !inputVal || isProcessing || !expectedPrefix) return;
        const rawVal = inputVal.trim().toUpperCase();
        const requiredLength = expectedPrefix.length === 4 ? 15 : 14;

        if (rawVal.length >= requiredLength) {
            const scanPrefix = extractPrefixFromBarcode(rawVal);
            if (scanPrefix && expectedPrefix !== scanPrefix) {
                playBeep('error');
                setErrorMsg(t('warehouse.putaway.wrongSite'));
                setShowError(true);
                setInputVal('');
                setTimeout(() => setShowError(false), 2000);
            }
        }
    }, [inputVal, step, expectedPrefix, isProcessing, t]);

    const handleScan = async (e: React.FormEvent) => {
        e.preventDefault();
        const rawVal = inputVal.trim();
        if (!rawVal || isProcessing || showSuccess || scanLockRef.current) return;
        const val = rawVal.toUpperCase();

        if (step === 'LOCATION') {
            if (!isLocationBarcode(val)) {
                playBeep('error');
                setErrorMsg(t('warehouse.putaway.scanLocationBarcodePrompt'));
                setShowError(true);
                setTimeout(() => setShowError(false), 2000);
                return;
            }
            const scanPrefix = extractPrefixFromBarcode(val);
            const isMatch = expectedPrefix === scanPrefix;
            if (expectedPrefix && !isMatch) {
                playBeep('error');
                setErrorMsg(t('warehouse.putaway.wrongSite'));
                setShowError(true);
                setTimeout(() => setShowError(false), 2000);
                return;
            }
        }

        scanLockRef.current = true;
        try {
            if (step === 'LOCATION') {
                const decoded = decodeLocation(val);
                if (!decoded) {
                    playBeep('error');
                    setErrorMsg(t('warehouse.putaway.invalidBin'));
                    setShowError(true);
                    return;
                }
                const targetLoc = decoded;
                const normalizedAssigned = recommendation?.location ? (normalizeLocation(recommendation.location) || recommendation.location.trim().toUpperCase()) : null;

                if (isPlacementBlocked) { playBeep('error'); return; }
                if (currentOccupants.length > 0 && !awaitingOccupancyConfirmation) {
                    setLastCheckedLocation(targetLoc);
                    setAwaitingOccupancyConfirmation(true);
                    playBeep('warning');
                    return;
                }
                if (recommendation?.type === 'ASSIGNED' && normalizedAssigned && targetLoc !== normalizedAssigned && !awaitingMismatchConfirmation) {
                    setLastCheckedLocation(targetLoc);
                    setAwaitingMismatchConfirmation(true);
                    playBeep('warning');
                    return;
                }

                await onScanLocation(targetLoc);
                setConfirmedBin(targetLoc);
                setShowError(false);
                setStep('ITEM');
                setInputVal('');
                setAwaitingOccupancyConfirmation(false);
                setAwaitingMismatchConfirmation(false);
                setLastCheckedLocation(null);
                playBeep('success');
            } else if (step === 'ITEM') {
                const itemName = currentItem?.name || 'Item';
                const decodedSku = extractSkuFromScan(val);

                // Sovereign Multi-Country SKU check (§4 Architecture)
                const countryCheck = validateCrossBorderSku(decodedSku, effectiveCountry || 'ET');
                if (!countryCheck.isValid && countryCheck.isForeign) {
                    playBeep('error');
                    setErrorMsg(t('warehouse.putaway.foreignItem'));
                    setShowError(true);
                    setInputVal('');
                    setTimeout(() => setShowError(false), 3000);
                    return;
                }

                if (!matchesPutawayBarcode(decodedSku, currentItem, currentProduct)) {
                    setErrorMsg(t('warehouse.putaway.wrongItem'));
                    setShowError(true);
                    setInputVal('');
                    return;
                }

                setShowError(false);
                // Zero-Trust physical quantity verification config gate
                if (scanningPolicy.requirePutawayQuantityEntry) {
                    setScannedSku(decodedSku);
                    setStep('QUANTITY');
                    setInputVal('');
                    playBeep('success');
                    return;
                }

                // If quantity entry disabled, auto-credit full expected quantity
                try {
                    await onScanItem(decodedSku, currentItem?.expectedQty);
                } catch (error) {
                    if (error instanceof PutawayBinLotConflictError) resetBin();
                    playBeep('error');
                    setErrorMsg(error instanceof PutawayBinLotConflictError
                        ? t('warehouse.putaway.binLotConflict') : t('warehouse.putaway.placementFailed'));
                    setShowError(true);
                    setInputVal('');
                    setTimeout(() => setShowError(false), 2500);
                    return;
                }
                setSuccessMsg(t('warehouse.putaway.shelvedQuantity', { quantity: currentItem.expectedQty, item: itemName }));
                setShowSuccess(true);
                playBeep('success');
                setInputVal('');
                setTimeout(() => {
                    setShowSuccess(false);
                    setStep('LOCATION');
                }, 2000);
            } else if (step === 'QUANTITY') {
                const itemName = currentItem?.name || 'Item';
                const enteredQty = Number(rawVal);
                if (!Number.isFinite(enteredQty) || enteredQty <= 0) {
                    playBeep('error');
                    setErrorMsg(t('warehouse.putaway.invalidCount'));
                    setShowError(true);
                    setTimeout(() => setShowError(false), 2000);
                    return;
                }

                const maxAllowed = currentItem?.expectedQty || 1;
                if (enteredQty > maxAllowed) {
                    playBeep('error');
                    setErrorMsg(t('warehouse.putaway.countLimit', { count: maxAllowed }));
                    setShowError(true);
                    setTimeout(() => setShowError(false), 2500);
                    return;
                }

                try {
                    await onScanItem(scannedSku || currentItem?.sku, enteredQty);
                } catch (error) {
                    if (error instanceof PutawayBinLotConflictError) resetBin();
                    playBeep('error');
                    setErrorMsg(error instanceof PutawayBinLotConflictError
                        ? t('warehouse.putaway.binLotConflict') : t('warehouse.putaway.placementFailed'));
                    setShowError(true);
                    setTimeout(() => setShowError(false), 2500);
                    return;
                }

                setSuccessMsg(t('warehouse.putaway.shelvedQuantity', { quantity: enteredQty, item: itemName }));
                setShowSuccess(true);
                playBeep('success');
                setInputVal('');
                setScannedSku('');
                setTimeout(() => {
                    setShowSuccess(false);
                    setStep('LOCATION');
                }, 2000);
            }
        } catch (err) {
            logger.error('PutawayScanner', "Scan failed:", err);
            setInputVal('');
            setAwaitingOccupancyConfirmation(false);
        } finally {
            scanLockRef.current = false;
        }
    };

    const targetLocation = confirmedBin || recommendation?.location || normalizeLocation(currentProduct?.location || '') || '';
    const targetLocationLabel = confirmedBin ? t('warehouse.putaway.scannedBin') : recommendation?.label || (step === 'LOCATION' ? (t('warehouse.putaway.assignedLocation') || 'Target Location') : (t('warehouse.putawayTarget') || 'Putaway Bay'));

    return (
        <div ref={dialogRef} role="dialog" aria-modal="true" tabIndex={-1} aria-label={t('warehouse.putaway.startScanning')} className="fixed inset-0 z-[200] bg-[var(--theme-bg-app)] flex flex-col transition-colors overflow-hidden h-[100dvh] max-h-[100dvh]">
            {/* Top Navigation Bar */}
            <div className="p-3.5 sm:p-4 bg-[var(--theme-bg-panel)] border-b border-[var(--theme-border-subtle)] flex justify-between items-center gap-2 shrink-0">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <button
                        onClick={close}
                        disabled={isProcessing}
                        className="ui-action ui-action--ghost min-h-11 min-w-11 shrink-0 touch-manipulation cursor-pointer"
                        aria-label={t('warehouse.dismiss')}
                    >
                        <X size={20} />
                    </button>
                    <div className="min-w-0">
                        <h3 className="min-w-0 font-semibold text-[var(--theme-text-primary)] text-base sm:text-lg tracking-tight break-words leading-tight">
                            {step === 'LOCATION' ? t('warehouse.scanLocation') : step === 'ITEM' ? t('warehouse.scanSkuToConfirm') : (t('warehouse.putaway.enterShelvedQuantity') || 'Enter Shelved Quantity')}
                        </h3>
                        <p className="text-sm text-[var(--theme-text-secondary)] font-medium font-mono break-all">
                            {t('warehouse.job')}: {formatJobId(job)}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <span className="ui-count text-xs">
                        {t('warehouse.putaway.stepOf', { step: step === 'LOCATION' ? '1' : step === 'ITEM' ? '2' : '3', total: scanningPolicy.requirePutawayQuantityEntry ? '3' : '2' }) || `STEP ${step === 'LOCATION' ? '1' : step === 'ITEM' ? '2' : '3'} OF ${scanningPolicy.requirePutawayQuantityEntry ? '3' : '2'}`}
                    </span>
                </div>
            </div>

            {/* Main View Area */}
            <div className="flex-1 min-h-0 relative w-full overflow-x-hidden overflow-y-auto custom-scrollbar">
                <div className="relative w-full min-w-0 min-h-full flex flex-col items-center justify-start p-3 sm:p-6 pb-6 max-w-lg mx-auto">
                    <PutawayScannerInputForm
                        step={step}
                        inputVal={inputVal}
                        setInputVal={setInputVal}
                        currentItem={currentItem}
                        inputRef={inputRef}
                        scanOnlyHandlers={scanOnlyHandlers}
                        awaitingOccupancyConfirmation={awaitingOccupancyConfirmation}
                        awaitingMismatchConfirmation={awaitingMismatchConfirmation}
                        isPlacementBlocked={isPlacementBlocked}
                        conflictingOccupants={conflictingOccupants}
                        isProcessing={isProcessing}
                        showSuccess={showSuccess}
                        isStrictlyValid={isStrictlyValid}
                        handleScan={handleScan}
                        targetLocation={targetLocation}
                        targetLocationLabel={targetLocationLabel}
                        t={t}
                    />

                    {step !== 'LOCATION' && !showSuccess && (
                        <button type="button" className="ui-btn ui-btn-secondary mb-4 min-h-11" disabled={isProcessing}
                            onClick={() => { if (!scanLockRef.current) resetBin(); }}>
                            {t('warehouse.putaway.scanAnotherBin')}
                        </button>
                    )}
                    {showSuccess ? (
                        <div role="status" className="text-center mb-6 animate-in fade-in duration-200">
                            <p className="text-[var(--theme-status-success-text)] text-sm sm:text-lg break-words font-bold uppercase tracking-wider">{successMsg}</p>
                        </div>
                    ) : showError ? (
                        <div role="alert" className="text-center mb-6 animate-in fade-in duration-200">
                            <p className="text-[var(--theme-status-danger-text)] text-sm sm:text-lg break-words font-bold uppercase tracking-wider">{errorMsg}</p>
                        </div>
                    ) : step === 'LOCATION' ? (
                        <div className="w-full mb-6">
                            {routing && <PutawayRoutingSuggestions routing={routing} t={t} />}
                            <PutawayScannerLocationCard
                                isStrictlyValid={isStrictlyValid}
                                inputVal={inputVal}
                                recommendation={recommendation}
                                currentProduct={currentProduct}
                                currentItem={currentItem}
                                currentOccupants={currentOccupants}
                                t={t}
                            />
                        </div>
                    ) : step === 'ITEM' ? (
                        <PutawayScannerItemCard
                            currentItem={currentItem}
                            currentOccupants={currentOccupants}
                            t={t}
                        />
                    ) : (
                        <PutawayScannerQuantityCard
                            currentItem={currentItem}
                            scannedSku={scannedSku}
                            onSetQty={isProcessing ? undefined : setInputVal}
                            t={t}
                        />
                    )}

                </div>
            </div>
        </div>
    );
};
