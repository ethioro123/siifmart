import React from 'react';
import { RotateCcw } from 'lucide-react';
import { SELL_UNITS, getSellUnit } from '../../../../utils/units';
import { extractLocationBarcodeFromScan, decodeLocation } from '../../../../utils/locationEncoder';
import { getTransferQuantityConfig } from '../../transfer/transferQuantity';
import { remainingPickQuantity } from '../../../../utils/pickProgress';
import { PickScannerSubmitButton } from './PickScannerSubmitButton';
import { MobileScannerLocationBadge } from '../../components/MobileScannerLocationBadge';

interface PickScannerFormProps {
    step: 'LOCATION' | 'ITEM' | 'QUANTITY';
    inputVal: string;
    setInputVal: (val: string) => void;
    qtyVal: string;
    setQtyVal: (val: string) => void;
    selectedUnit: string;
    setSelectedUnit: (val: string) => void;
    currentItem: any;
    currentProduct?: any;
    isStrictlyValid: boolean;
    isProcessing: boolean;
    handleScan: (e: React.FormEvent) => void;
    getItemMeasureQty: (item: any, prod?: any) => any;
    scanOnlyHandlers: any;
    lastKeyTime: React.MutableRefObject<number>;
    inputRef: React.RefObject<HTMLInputElement | null>;
    qtyRef: React.RefObject<HTMLInputElement | null>;
    playBeep: (type: 'success' | 'error') => void;
    setErrorMsg: (msg: string) => void;
    setShowError: (val: boolean) => void;
    shortageReason?: string;
    setShortageReason?: (reason: string) => void;
    onRecordEmptyBin?: () => void;
    t: (key: string) => string;
}

export const PickScannerForm: React.FC<PickScannerFormProps> = ({
    step,
    inputVal,
    setInputVal,
    qtyVal,
    setQtyVal,
    selectedUnit,
    setSelectedUnit,
    currentItem,
    currentProduct,
    isStrictlyValid,
    isProcessing,
    handleScan,
    getItemMeasureQty,
    scanOnlyHandlers,
    lastKeyTime,
    inputRef,
    qtyRef,
    playBeep,
    setErrorMsg,
    setShowError,
    shortageReason = '', setShortageReason, onRecordEmptyBin,
    t,
}) => {
    const quantity = Number.parseFloat(qtyVal);
    const needsReason = step === 'QUANTITY' && Number.isFinite(quantity) && quantity >= 0 && quantity < remainingPickQuantity(currentItem);
    const barcodeLabel = step === 'LOCATION' ? 'warehouse.frontlineLocationBarcode' : 'warehouse.frontlineItemBarcode';
    return (
        <form onSubmit={handleScan} className="w-full max-w-2xl relative z-20 space-y-2">
            {currentItem && (
                <>
                    {/* Pinned Location & Target Badge */}
                    <MobileScannerLocationBadge
                        label={step === 'LOCATION' ? (t('warehouse.targetLocation') || 'Target Location') : (t('warehouse.pickLocation') || 'Pick Location')}
                        location={currentItem.location || currentProduct?.location || t('warehouse.nA') || 'N/A'}
                        sku={currentItem.sku}
                        className="mb-1.5"
                    />

                    {step === 'QUANTITY' ? (
                        <div className="space-y-2">
                            <div className="flex gap-2 items-center w-full">
                                <input
                                    ref={qtyRef}
                                    type="number"
                                    inputMode="decimal"
                                    pattern="[0-9]*"
                                    aria-label={t('warehouse.frontlinePickedQuantity')}
                                    value={qtyVal}
                                    onChange={(e) => setQtyVal(e.target.value)}
                                    disabled={isProcessing}
                                    step="any"
                                    className="flex-1 min-w-0 w-0 min-h-[58px] sm:min-h-[68px] bg-[var(--theme-bg-card)] border-2 rounded-2xl py-2 sm:py-3 px-3 text-center text-3xl sm:text-5xl font-mono font-bold text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-secondary)] focus:outline-none focus:border-[var(--theme-accent)] border-[var(--theme-border)] shadow-xs scroll-mt-20 scroll-mb-20"
                                    placeholder={t('warehouse.qty')}
                                    autoFocus
                                    onFocus={(e) => {
                                        const target = e.currentTarget;
                                        target.select();
                                        setTimeout(() => {
                                            target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
                                        }, 150);
                                    }}
                                />
                                <select
                                    value={selectedUnit}
                                    onChange={(e) => setSelectedUnit(e.target.value)}
                                    className="min-h-[64px] bg-[var(--theme-bg-card)] border-2 border-[var(--theme-border)] text-[var(--theme-text-primary)] font-bold rounded-xl px-3 py-3 text-base uppercase focus:outline-none focus:border-[var(--theme-accent)] cursor-pointer touch-manipulation"
                                    aria-label="Select unit"
                                >
                                    {SELL_UNITS.filter(u => u.code === getSellUnit(currentProduct?.unit || currentItem?.unit).code).map(u => (
                                        <option key={u.code} value={u.code}>
                                            {getTransferQuantityConfig(currentProduct || currentItem).quantityLabel.toUpperCase()}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {needsReason && <label className="block text-sm text-[var(--theme-text-secondary)]">
                                {t('warehouse.frontlineShortageReason')}
                                <textarea value={shortageReason} onChange={event => setShortageReason?.(event.target.value)} maxLength={500}
                                    disabled={isProcessing} className="ui-input mt-1 block w-full" rows={2} />
                            </label>}
                            {/* Rapid Thumb Stepper Pills */}
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const cur = parseFloat(qtyVal) || 0;
                                        setQtyVal(String(cur + 1));
                                    }}
                                    className="flex-1 py-2 rounded-xl bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-subtle)]/80 border border-[var(--theme-border)] text-[var(--theme-text-primary)] font-mono text-base font-bold transition-all active:scale-95 touch-manipulation min-h-[44px]"
                                >
                                    +1
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const cur = parseFloat(qtyVal) || 0;
                                        setQtyVal(String(cur + 5));
                                    }}
                                    className="flex-1 py-2 rounded-xl bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-subtle)]/80 border border-[var(--theme-border)] text-[var(--theme-text-primary)] font-mono text-base font-bold transition-all active:scale-95 touch-manipulation min-h-[44px]"
                                >
                                    +5
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const expected = remainingPickQuantity(currentItem);
                                        setQtyVal(expected.toString());
                                    }}
                                    className="flex-1 py-2 rounded-xl bg-[var(--theme-accent)]/10 hover:bg-[var(--theme-accent)]/20 border border-[var(--theme-accent)]/30 text-[var(--theme-accent)] font-mono text-base font-bold transition-all active:scale-95 touch-manipulation min-h-[44px]"
                                >
                                    {t('warehouse.remaining') || 'Remaining'}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <input
                            ref={inputRef}
                            type="text"
                            inputMode="none"
                            aria-label={t(barcodeLabel)}
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            value={inputVal}
                            onChange={(e) => setInputVal(e.target.value)}
                            onFocus={(e) => {
                                const target = e.currentTarget;
                                setTimeout(() => {
                                    target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
                                }, 150);
                            }}
                            onKeyDown={scanOnlyHandlers.onKeyDown}
                            onPaste={scanOnlyHandlers.onPaste}
                            className="w-full min-h-[58px] sm:min-h-[68px] bg-[var(--theme-bg-card)] border-2 rounded-2xl py-3 sm:py-4 px-3 text-center text-xl sm:text-3xl font-mono font-bold text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-secondary)] focus:outline-none border-[var(--theme-border)] focus:border-[var(--theme-accent)] transition-colors shadow-xs scroll-mt-20 scroll-mb-20"
                            placeholder={step === 'LOCATION' ? t('warehouse.picking.scan15DigitBarcode') : t('warehouse.picking.scanSkuBarcode')}
                            autoFocus
                            disabled={isProcessing}
                        />
                    )}

                    {step === 'LOCATION' && inputVal.trim() && (
                        <div className="text-center animate-in fade-in duration-200">
                            <p className="text-base font-bold uppercase tracking-wider text-[var(--theme-accent)] flex items-center justify-center gap-2">
                                {(() => {
                                    const barcode = extractLocationBarcodeFromScan(inputVal);
                                    return barcode
                                        ? (t('warehouse.picking.identifiedPrefix') || 'IDENTIFIED: {location}').replace('{location}', decodeLocation(barcode) || '')
                                        : t('warehouse.picking.encodedBarcodeProtocolRequired');
                                })()}
                            </p>
                        </div>
                    )}

                </>
            )}

            {onRecordEmptyBin && (
                <button
                    type="button"
                    disabled={isProcessing}
                    onClick={onRecordEmptyBin}
                    className="w-full min-h-11 rounded-xl border border-[var(--theme-border)] px-3 py-2 text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] active:scale-95 transition-all touch-manipulation cursor-pointer"
                >
                    {t('warehouse.picking.noStockInBay') || 'No stock in this bay'}
                </button>
            )}

            {isProcessing && (
            <div className="absolute right-4 top-1/2 -translate-y-1/2">
                    <RotateCcw className="animate-spin text-[var(--theme-text-secondary)]" size={20} />
                </div>
            )}

            {/* ACTION BUTTON */}
            <PickScannerSubmitButton
                step={step}
                inputVal={inputVal}
                qtyVal={qtyVal}
                currentItem={currentItem}
                isStrictlyValid={isStrictlyValid}
                isProcessing={isProcessing}
                t={t}
            />
        </form>
    );
};
