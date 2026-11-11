import { useLanguage } from '../../../contexts/LanguageContext';
import React from 'react';
import { Plus, Minus, Shield } from 'lucide-react';
import Modal from '../../Modal';
import { Product } from '../../../types';

interface AdjustStockModalProps {
    isOpen: boolean;
    onClose: () => void;
    product: Product | null;
    adjustType: 'IN' | 'OUT';
    setAdjustType: (type: 'IN' | 'OUT') => void;
    adjustQty: string;
    setAdjustQty: (qty: string) => void;
    adjustReason: string;
    setAdjustReason: (reason: string) => void;
    onConfirm: () => void;
    isSubmitting: boolean;
    canApprove?: boolean;
}

export const AdjustStockModal: React.FC<AdjustStockModalProps> = ({
    isOpen,
    onClose,
    product,
    adjustType,
    setAdjustType,
    adjustQty,
    setAdjustQty,
    adjustReason,
    setAdjustReason,
    onConfirm,
    isSubmitting,
    canApprove = true
}) => {
    const { t } = useLanguage();
    if (!product) return null;

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('inventory.adjustStockLevel')} size="md" mobileFullScreen>
            <div className="space-y-5">
                <p className="text-sm text-[var(--theme-text-secondary)]">{t('inventory.adjustmentLocationScope', { location: product.location || t('inventory.locationUnassigned'), batch: product.batchNumber || '—' })}</p>
                {!canApprove && (
                    <div className="p-3.5 rounded-2xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] flex items-center gap-2.5 text-[var(--theme-status-warning-text)] text-xs font-semibold">
                        <Shield size={15} className="shrink-0" />
                        <span>{t('inventory.adjustmentApprovalNotice')}</span>
                    </div>
                )}
                <div className="p-3.5 bg-[var(--theme-bg-subtle)] rounded-2xl flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center">
                        {product.image ? (
                            <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                        ) : (
                            <span className="text-[var(--theme-text-secondary)] text-xs font-semibold">{t('inventory.noImage')}</span>
                        )}
                    </div>
                    <div>
                        <h4 className="font-semibold text-sm text-[var(--theme-text-primary)] tracking-tight">{product.name}</h4>
                        <p className="text-xs text-[var(--theme-text-secondary)] font-mono tabular-nums mt-0.5">{product.sku}</p>
                        <div className="mt-2 text-xs tabular-nums font-semibold text-[var(--theme-text-primary)] bg-[var(--theme-bg-card)] px-2.5 py-0.5 rounded-full inline-block">
                            {t('inventory.currentStockCount', { count: product.stock })}
                        </div>
                    </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => setAdjustType('IN')}
                        aria-pressed={adjustType === 'IN'}
                        className={`p-3.5 rounded-xl border flex flex-col items-center gap-2 transition-all cursor-pointer touch-manipulation ${
                            adjustType === 'IN'
                                ? 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border-strong)] text-[var(--theme-text-primary)]'
                                : 'border-transparent bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-card-hover)]'
                        }`}
                    >
                        <div className="w-8 h-8 rounded-lg bg-current/15 flex items-center justify-center">
                            <Plus size={16} />
                        </div>
                        <span className="font-semibold text-sm">{t('inventory.stockIn')}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setAdjustType('OUT')}
                        aria-pressed={adjustType === 'OUT'}
                        className={`p-3.5 rounded-xl border flex flex-col items-center gap-2 transition-all cursor-pointer touch-manipulation ${
                            adjustType === 'OUT'
                                ? 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border-strong)] text-[var(--theme-text-primary)]'
                                : 'border-transparent bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-card-hover)]'
                        }`}
                    >
                        <div className="w-8 h-8 rounded-lg bg-current/15 flex items-center justify-center">
                            <Minus size={16} />
                        </div>
                        <span className="font-semibold text-sm">{t('inventory.stockOut')}</span>
                    </button>
                </div>
                <div>
                    <label htmlFor="inventory-adjust-quantity" className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1.5">{t('inventory.adjustmentQuantity')}</label>
                    <input
                        id="inventory-adjust-quantity"
                        type="number"
                        value={adjustQty}
                        onChange={(e) => setAdjustQty(e.target.value)}
                        className="w-full h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3.5 text-base font-semibold font-mono tabular-nums text-[var(--theme-text-primary)] outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] transition-all"
                        placeholder="0"
                        min="0.01"
                        step="any"
                        autoFocus
                    />
                </div>
                <div>
                    <label htmlFor="inventory-adjust-reason" className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1.5">{t('inventory.adjustmentReason')}</label>
                    <select
                        id="inventory-adjust-reason"
                        value={adjustReason}
                        onChange={(e) => setAdjustReason(e.target.value)}
                        className="w-full h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3.5 text-sm font-medium text-[var(--theme-text-primary)] outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] transition-all cursor-pointer"
                    >
                        <option value="Stock Correction">{t('inventory.reasonStockCorrection')}</option>
                        <option value="Damaged Goods">{t('inventory.reasonDamagedGoods')}</option>
                        <option value="Received Shipment">{t('inventory.reasonReceivedShipment')}</option>
                        <option value="Return">{t('inventory.reasonReturn')}</option>
                        <option value="Other">{t('inventory.reasonOther')}</option>
                    </select>
                </div>
                <div className="flex flex-col-reverse sm:flex-row justify-end items-stretch sm:items-center gap-2.5 pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="ui-action ui-action--secondary cursor-pointer"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={!adjustQty || parseFloat(adjustQty) <= 0 || isSubmitting}
                        className="ui-action ui-action--primary cursor-pointer"
                    >
                        {canApprove ? t('inventory.confirmAdjustment') : t('inventory.submitHqApproval')}
                    </button>
                </div>
            </div>
        </Modal>
    );
};
