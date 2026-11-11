import React, { useState } from 'react';
import Modal from '../../Modal';
import { useLanguage } from '../../../contexts/LanguageContext';
import { CURRENCY_SYMBOL } from '../../../constants';
import { formatPriceValue } from '../../../utils/formatting';
import { getSellUnit } from '../../../utils/units';

interface WeightEntryModalProps {
    product: { name: string; price: number; unit?: string; isOnSale?: boolean; salePrice?: number };
    onConfirm: (qty: number) => void;
    onCancel: () => void;
}

/** Inline weight/quantity entry modal for decimal-unit products */
export const WeightEntryModal: React.FC<WeightEntryModalProps> = ({ product, onConfirm, onCancel }) => {
    const { t } = useLanguage();
    const [value, setValue] = useState('');
    const unit = getSellUnit(product.unit);
    const effectivePrice = product.isOnSale && product.salePrice ? product.salePrice : product.price;
    const numericValue = parseFloat(value) || 0;
    const lineTotal = effectivePrice * numericValue;

    return (
        <Modal isOpen onClose={onCancel} title={product.name} size="sm">
            <div className="space-y-4">
                <p className="text-sm text-[var(--theme-text-secondary)] font-medium">
                    {CURRENCY_SYMBOL} {formatPriceValue(effectivePrice)} {t('pos.perUnit', { unit: unit.shortLabel })}
                </p>
                <div>
                    <label className="text-xs text-[var(--theme-text-secondary)] font-bold block mb-2">
                        {t('pos.enterUnit', { unit: unit.label })}
                    </label>
                    <div className="flex items-center gap-2">
                        <input
                            type="number"
                            step={unit.step}
                            min={unit.step}
                            autoFocus
                            value={value}
                            onChange={e => setValue(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter' && numericValue > 0) onConfirm(numericValue);
                                if (e.key === 'Escape') onCancel();
                            }}
                            placeholder="0.00"
                            className="flex-1 min-w-0 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-2 py-3 lg:px-4 text-xl lg:text-2xl text-[var(--theme-input-text)] font-mono text-center focus:border-[var(--theme-border-focus)] outline-none transition-all [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <span className="text-sm lg:text-base text-[var(--theme-text-secondary)] font-bold shrink-0 w-8 lg:w-10 text-right">{unit.shortLabel}</span>
                    </div>

                    {unit.category === 'weight' && (
                        <div className="grid grid-cols-3 gap-1.5 lg:gap-2 mt-3">
                            {[0.25, 0.5, 1, 1.5, 2, 5].map(preset => (
                                <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setValue(preset.toString())}
                                    className="min-h-11 py-1.5 lg:py-2 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] border border-[var(--theme-border)] rounded-xl text-xs text-[var(--theme-text-primary)] font-bold transition-all truncate whitespace-nowrap px-1 cursor-pointer touch-manipulation flex items-center justify-center"
                                >
                                    {preset} {unit.shortLabel}
                                </button>
                            ))}
                        </div>
                    )}
                    {unit.category === 'volume' && (
                        <div className="grid grid-cols-3 gap-1.5 lg:gap-2 mt-3">
                            {[0.25, 0.5, 1, 2, 5, 10].map(preset => (
                                <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setValue(preset.toString())}
                                    className="min-h-11 py-1.5 lg:py-2 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] border border-[var(--theme-border)] rounded-xl text-xs text-[var(--theme-text-primary)] font-bold transition-all truncate whitespace-nowrap px-1 cursor-pointer touch-manipulation flex items-center justify-center"
                                >
                                    {preset} {unit.shortLabel}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* Line total preview */}
                    {numericValue > 0 && (
                        <div className="mt-4 p-3 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl flex justify-between items-center">
                            <span className="text-xs text-[var(--theme-text-secondary)] font-bold">{t('pos.lineTotal')}</span>
                            <span className="text-lg text-[var(--theme-primary)] font-bold tabular-nums font-mono">
                                {CURRENCY_SYMBOL} {lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="pt-4 border-t border-[var(--theme-border-subtle)] flex gap-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="flex-1 min-h-11 py-3 bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] rounded-xl font-bold text-xs transition-colors border border-[var(--theme-border)] cursor-pointer touch-manipulation flex items-center justify-center"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={() => numericValue > 0 && onConfirm(numericValue)}
                        disabled={numericValue <= 0}
                        className="flex-1 min-h-11 py-3 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] border border-transparent disabled:cursor-not-allowed rounded-xl font-bold text-xs transition-colors cursor-pointer touch-manipulation flex items-center justify-center"
                    >
                        {t('pos.addToCart')}
                    </button>
                </div>
            </div>
        </Modal>
    );
};
export default WeightEntryModal;
