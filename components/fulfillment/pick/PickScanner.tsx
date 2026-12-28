import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';
import {PickLotVerification,PickLotProof,emptyPickLotProof} from './components/PickLotVerification';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { WMSJob, Product } from '../../../types';
import { playBeep } from '../../../utils/audioUtils';
import { normalizeLocation } from '../../../utils/locationTracking';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { decodeLocation, extractLocationBarcodeFromScan, extractPrefixFromBarcode, extractSkuFromScan } from '../../../utils/locationEncoder';
import { useScanOnly } from '../../../hooks/useScanOnly';
import { getSellUnit } from '../../../utils/units';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useData } from '../../../contexts/DataContext';
import { validateCrossBorderSku } from '../../../utils/skuValidation';
import { matchesExpectedPickItemScan, matchesExpectedPickLocationScan } from '../../../utils/pickScanValidation';
import { resolveFulfillmentScanningPolicy } from '../../../utils/receivingPolicy';
import { isPickLineResolved, remainingPickQuantity, resolvePickProduct } from '../../../utils/pickProgress';
import { PickScannerHeader } from './components/PickScannerHeader';
import { PickScannerForm } from './components/PickScannerForm';
import { focusWithoutScroll } from '../../../utils/mobileFocus';

interface PickScannerProps {
    job: WMSJob;
    currentItem: any;
    currentProduct?: Product;
    products?: Product[];
    onClose: () => void;
    onScanLocation: (location: string) => void;
    onScanItem: (barcode: string, quantity?: number, shortageReason?: string,lotProof?:PickLotProof) => Promise<void>;
    onCompleteJob?: (job: WMSJob) => void;
    isProcessing: boolean;
    expectedPrefix?: string;
    onCountDiscrepancy?: (count: number) => void;
    onReportDiscrepancy?: () => void;
}

export const PickScanner: React.FC<PickScannerProps> = ({
    job,
    currentItem,
    currentProduct,
    products = [],
    onClose,
    onScanLocation,
    onScanItem,
    onCompleteJob,
    isProcessing,
    expectedPrefix,
    onCountDiscrepancy,
    onReportDiscrepancy
}) => {
    const { t } = useLanguage();
    const { effectiveCountry, settings } = useData();
    const { requirePickQuantityEntry } = resolveFulfillmentScanningPolicy(settings, effectiveCountry);
    const [lotProof,setLotProof]=useState<PickLotProof>(emptyPickLotProof);
    useEffect(()=>setLotProof(emptyPickLotProof),[job.id,currentItem]);
    const [step, setStep] = useState<'LOCATION' | 'ITEM' | 'QUANTITY'>('LOCATION');
    const [inputVal, setInputVal] = useState('');
    const [qtyVal, setQtyVal] = useState('');
    const [selectedUnit, setSelectedUnit] = useState<string>('UNIT');
    const [shortPickMode, setShortPickMode] = useState(false);
    const [shortageReason, setShortageReason] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);
    const [showError, setShowError] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [isItemMatched, setIsItemMatched] = useState(false);
    const [matchedBarcode, setMatchedBarcode] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const saveLock = useRef(false);
    const busy = isProcessing || isSubmitting;
    const close = () => { if (!busy && !saveLock.current) onClose(); };
    const dialogRef = useFulfillmentDialogFocus(true, close, !busy);
    const lastStepChangeRef = useRef<number>(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const qtyRef = useRef<HTMLInputElement>(null);
    const lastKeyTime = useRef<number>(Date.now());

    const getProduct = (item: any) => {
        const targetSiteId = job.siteId || (job as any).site_id;
        return resolvePickProduct(products, item, targetSiteId) || currentProduct;
    };

    const getItemMeasureQty = (item: any, productInfo?: Product | null) => {
        if (!item) return null;
        if ((item as any).requestedMeasureQty !== undefined && (item as any).requestedMeasureQty !== null) {
            return (item as any).requestedMeasureQty;
        }
        const prod = productInfo || getProduct(item);
        const customAttrs = prod?.customAttributes || (prod as any)?.custom_attributes;
        const sellBy = customAttrs?.commercial?.sellBy || '';
        const isWeighted = customAttrs?.commercial?.isWeighted === true;

        if (sellBy === 'Weight' || sellBy === 'Volume' || isWeighted) {
            return item.expectedQty || (item as any).quantity || null;
        }
        return null;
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
            if (step === 'QUANTITY') {
                focusWithoutScroll(qtyRef.current, true);
            } else {
                focusWithoutScroll(inputRef.current);
            }
        }, 100);
        return () => clearTimeout(timeout);
    }, [step, isProcessing]);

    useEffect(() => {
        setStep('LOCATION');
        setIsItemMatched(false);
        setMatchedBarcode('');
        setShortPickMode(false);
        setShortageReason('');
        setQtyVal('');
    }, [currentItem]);

    useEffect(() => {
        lastStepChangeRef.current = Date.now();
        setInputVal('');
    }, [currentItem, step]);

    useEffect(() => {
        if (step !== 'LOCATION' || !inputVal || isProcessing || !expectedPrefix) return;
        const rawVal = inputVal.trim().toUpperCase();
        const requiredLength = expectedPrefix.length === 4 ? 15 : 14;

        if (rawVal.length >= requiredLength) {
            const scanPrefix = extractPrefixFromBarcode(rawVal);
            if (scanPrefix && expectedPrefix !== scanPrefix) {
                playBeep('error');
                setErrorMsg(t('warehouse.picking.wrongSite').replace('{site}', scanPrefix));
                setShowError(true);
                setInputVal('');
                setTimeout(() => setShowError(false), 2000);
            }
        }
    }, [inputVal, step, expectedPrefix, isProcessing]);

    const isStrictlyValid = useMemo(() => {
        if (step === 'QUANTITY') return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(qtyVal.trim()) && Number.isFinite(Number(qtyVal)) && Number(qtyVal) >= 0;
        if (step === 'ITEM') {
            const product = currentItem ? getProduct(currentItem) : undefined;
            return !!currentItem && matchesExpectedPickItemScan(inputVal, currentItem.sku, product?.barcode);
        }
        const expectedLocation = currentItem?.location || currentProduct?.location;
        return matchesExpectedPickLocationScan(inputVal, expectedLocation, expectedPrefix);
    }, [inputVal, qtyVal, step, currentItem, currentProduct, expectedPrefix, products, job]);

    const totalItems = job.lineItems?.length || 0;
    const completedItems = job.lineItems?.filter((item: any) =>
        isPickLineResolved(item)
    ).length || 0;
    const currentItemNumber = currentItem ? Math.min(completedItems + 1, totalItems) : totalItems;

    const handleScan = async (e: React.FormEvent) => {
        e.preventDefault();

        if (Date.now() - lastStepChangeRef.current < 250) {
            return;
        }

        // If there are no items left to pick, clicking the button completes the job
        if (busy || saveLock.current) return;
        if (!currentItem) {
            if (onCompleteJob) {
                onCompleteJob(job);
            }
            return;
        }

        const rawVal = inputVal.trim();
        if (step !== 'QUANTITY' && !rawVal) return;
        if (isProcessing || isSubmitting || showSuccess) return;

        const val = rawVal.toUpperCase();
        let locationBarcode = '';

        if (step === 'LOCATION') {
            locationBarcode = extractLocationBarcodeFromScan(rawVal) || '';
            if (!locationBarcode) {
                playBeep('error');
                setErrorMsg(t('warehouse.picking.encodedBarcodeRequired'));
                setShowError(true);
                setTimeout(() => setShowError(false), 2000);
                return;
            }
            const scanPrefix = extractPrefixFromBarcode(locationBarcode);
            if (expectedPrefix && expectedPrefix.trim() !== scanPrefix) {
                playBeep('error');
                setErrorMsg(t('warehouse.picking.wrongSite').replace('{site}', scanPrefix || ''));
                setShowError(true);
                setTimeout(() => setShowError(false), 2000);
                return;
            }
        }

        if (step === 'LOCATION') {
            const targetLoc = currentItem?.location || currentProduct?.location || '';
            const normalizedTarget = normalizeLocation(targetLoc) || targetLoc.trim().toUpperCase();
            const decodedScanned = decodeLocation(locationBarcode);

            if (!decodedScanned) {
                playBeep('error');
                setErrorMsg(t('warehouse.picking.corruptLocationData'));
                setShowError(true);
                return;
            }

            if (decodedScanned !== normalizedTarget) {
                playBeep('error');
                setErrorMsg(t('warehouse.picking.bayMismatch').replace('{location}', normalizedTarget));
                setShowError(true);
                setInputVal('');
                setTimeout(() => setShowError(false), 2000);
                return;
            }

            await onScanLocation(locationBarcode);
            setStep('ITEM');
            setInputVal('');
            playBeep('success');
        } else if (step === 'ITEM') {
            const product = getProduct(currentItem);
            const decodedSku = extractSkuFromScan(val);

            // Sovereign Multi-Country SKU check (§4 Architecture)
            const countryCheck = validateCrossBorderSku(decodedSku, effectiveCountry || 'ET');
            if (!countryCheck.isValid && countryCheck.isForeign) {
                playBeep('error');
                setErrorMsg(countryCheck.errorMessage || 'Foreign SKU Detected');
                setShowError(true);
                setInputVal('');
                setTimeout(() => setShowError(false), 3000);
                return;
            }

            if (!matchesExpectedPickItemScan(val, currentItem.sku, product?.barcode)) {
                playBeep('error');
                setErrorMsg(t('warehouse.picking.incorrectItemScanned'));
                setShowError(true);
                setInputVal('');
                setTimeout(() => setShowError(false), 2000);
                return;
            }

            playBeep('success');
            const prod = product || getProduct(currentItem);
            setQtyVal('');
            if (shortPickMode || requirePickQuantityEntry || !lotProof.verified) {
                if (!shortPickMode && !requirePickQuantityEntry) setQtyVal(String(remainingPickQuantity(currentItem)));
                setIsItemMatched(true);
                setMatchedBarcode(val);
                setSelectedUnit(getSellUnit(prod?.unit || currentItem?.unit).code);
                setStep('QUANTITY');
            } else {
                await executePick(val);
            }
        } else if (step === 'QUANTITY') {
            const qty = parseFloat(qtyVal);
            const displayMax = remainingPickQuantity(currentItem);
            const finalQty = qty;

            if (Number.isFinite(finalQty) && finalQty > displayMax + 0.001 && onCountDiscrepancy) {
                onCountDiscrepancy(finalQty); return;
            }
            if (isNaN(finalQty) || finalQty < 0 || finalQty > displayMax + 0.001) {
                playBeep('error');
                setErrorMsg(t('warehouse.picking.invalidQuantityRange').replace('{max}', String(displayMax)));
                setShowError(true);
                setTimeout(() => setShowError(false), 2000);
                return;
            }

            if (finalQty < displayMax - 0.001) {
                if (shortageReason.trim().length < 3) {
                    setErrorMsg(t('warehouse.frontlineShortageRequired'));
                    setShowError(true);
                    return;
                }

            }

            await executePick(matchedBarcode, finalQty);
        }
    };

    const executePick = async (barcode: string, quantity?: number) => {
        if (busy || saveLock.current) return;
        saveLock.current = true;
        setIsSubmitting(true);
        try {
            if (quantity !== 0 && !barcode) throw new Error('Scan the product before recording a positive quantity.');
            if(quantity!==0&&!lotProof.verified)throw new Error(t('warehouse.fefoVerifyRequired'));
            await onScanItem(quantity === 0 ? '' : extractSkuFromScan(barcode), quantity, quantity !== undefined && quantity < remainingPickQuantity(currentItem) ? shortageReason.trim() : undefined,lotProof);
            const itemName = currentItem?.name || 'Item';
            setSuccessMsg(`Pick saved: ${itemName}`);
            setShowSuccess(true);
            playBeep('success');
            setInputVal('');
            setQtyVal('');

            setTimeout(() => {
                setShowSuccess(false);
                setIsItemMatched(false);
                setMatchedBarcode('');
                setStep('LOCATION'); 
                scanOnlyHandlers.reset();
            }, 800);
        } catch (err: any) {
            playBeep('error');
            setErrorMsg(err.message || 'Error saving pick');
            setShowError(true);
            if (step === 'ITEM') setIsItemMatched(false);
            setTimeout(() => {
                setShowError(false);
                scanOnlyHandlers.reset(); 
            }, 2500);
        } finally {
            saveLock.current = false;
            setIsSubmitting(false);
        }
    };

    return (
        <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('warehouse.picking.startScanning')} tabIndex={-1} className="fixed inset-0 z-[200] bg-[var(--theme-bg-app)] flex flex-col overflow-hidden max-w-full h-[100dvh] max-h-[100dvh]">
            {/* Top Bar */}
            <div className="px-3 py-2.5 sm:p-4 bg-[var(--theme-bg-panel)] border-b border-[var(--theme-border-subtle)] text-[var(--theme-text-primary)] shrink-0">
                <div className="flex justify-between items-center gap-2">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        <button
                            onClick={close}
                            disabled={busy}
                            className="ui-action ui-action--ghost min-h-11 min-w-11 shrink-0 touch-manipulation cursor-pointer"
                            aria-label={t('warehouse.dismiss')}
                        >
                            <X size={20} />
                        </button>
                        <div className="min-w-0">
                            <h3 className="min-w-0 font-bold text-sm sm:text-lg tracking-tight break-words leading-tight">
                                {step === 'LOCATION'
                                    ? t('warehouse.picking.goToSourceBay')
                                    : step === 'QUANTITY'
                                        ? t('warehouse.confirmQty')
                                        : t('warehouse.picking.scanProductToPick')}
                            </h3>
                            <p className="min-w-0 text-sm text-[var(--theme-text-secondary)] font-mono font-medium break-all">
                                {t('warehouse.job')}: {formatJobId(job)}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="ui-count text-xs sm:text-sm whitespace-nowrap">
                            {currentItem ? `${currentItemNumber}/${totalItems} · ` : ''}{step === 'LOCATION' ? '1/3' : step === 'ITEM' ? '2/3' : '3/3'}
                        </span>
                    </div>
                </div>
                <div className="mt-3 h-2.5 rounded-full bg-[var(--theme-bg-subtle)] overflow-hidden" role="progressbar" aria-label={t('warehouse.progress')} aria-valuenow={completedItems} aria-valuemin={0} aria-valuemax={totalItems}>
                    <div
                        ref={el => el?.style.setProperty('--progress', `${totalItems ? (completedItems / totalItems) * 100 : 0}%`)}
                        className="w-dynamic h-full rounded-full bg-[var(--theme-accent)] transition-[width] duration-300"
                    />
                </div>
            </div>

            {/* Main View */}
            <div className="flex-1 min-h-0 relative w-full overflow-hidden flex flex-col">
                <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center px-2 py-2 sm:p-6 w-full max-w-full">
                    {/* Header & Status Instruction View */}
                    <PickScannerHeader
                        showSuccess={showSuccess}
                        showError={showError}
                        step={step}
                        inputVal={inputVal}
                        currentItem={currentItem}
                        currentProduct={currentProduct}
                        isItemMatched={isItemMatched}
                        shortPickMode={shortPickMode}
                        setShortPickMode={setShortPickMode}
                        successMsg={successMsg}
                        errorMsg={errorMsg}
                        job={job}
                        getItemMeasureQty={getItemMeasureQty}
                        t={t}
                    />
                    {currentItem && step !== 'LOCATION' && <div className="mt-3 w-full max-w-2xl shrink-0"><PickLotVerification batch={currentItem.batchNumber ?? currentProduct?.batchNumber} expiry={currentItem.expiryDate ?? currentProduct?.expiryDate} location={currentItem.location} value={lotProof} onChange={setLotProof} disabled={isProcessing || isSubmitting}/></div>}
                    {onReportDiscrepancy && (
                        <button
                            type="button"
                            onClick={onReportDiscrepancy}
                            disabled={busy}
                            className="mt-3 w-full max-w-2xl min-h-[44px] rounded-xl border border-[var(--theme-border)] px-4 text-sm text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] transition-colors touch-manipulation cursor-pointer focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] shrink-0"
                        >
                            {t('warehouse.picking.physicalDiscrepancyReconciliation') || 'Physical discrepancy / supervisor reconciliation'}
                        </button>
                    )}
                </div>
                <div className="shrink-0 border-t border-[var(--theme-border)] bg-[var(--theme-bg-card)] px-3 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:px-6 sm:py-4">
                    <div className="mx-auto w-full max-w-2xl">
                        <PickScannerForm
                            step={step}
                            inputVal={inputVal}
                            setInputVal={setInputVal}
                            qtyVal={qtyVal}
                            setQtyVal={setQtyVal}
                            selectedUnit={selectedUnit}
                            setSelectedUnit={setSelectedUnit}
                            currentItem={currentItem}
                            currentProduct={currentProduct}
                            isStrictlyValid={isStrictlyValid}
                            isProcessing={isProcessing || isSubmitting || showSuccess}
                            handleScan={handleScan}
                            getItemMeasureQty={getItemMeasureQty}
                            scanOnlyHandlers={scanOnlyHandlers}
                            lastKeyTime={lastKeyTime}
                            inputRef={inputRef}
                            qtyRef={qtyRef}
                            playBeep={playBeep}
                            setErrorMsg={setErrorMsg}
                            setShowError={setShowError}
                            shortageReason={shortageReason}
                            setShortageReason={setShortageReason}
                            onRecordEmptyBin={step === 'ITEM' ? () => { setQtyVal('0'); setMatchedBarcode(''); setStep('QUANTITY'); setIsItemMatched(true); } : undefined}
                            t={t}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};
