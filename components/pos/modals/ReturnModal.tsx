import React, { useState } from 'react';
import { usePOS } from '../POSContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import Modal from '../../Modal';
import Button from '../../shared/Button';
import { CURRENCY_SYMBOL } from '../../../constants';
import { formatCompactNumber } from '../../../utils/formatting';
import { RotateCcw, Minus, Plus, AlertTriangle, Loader2, Lock } from 'lucide-react';

export const ReturnModal: React.FC = () => {
    const { t, isKenya } = useLanguage();
    const {
        isReturnModalOpen,
        setIsReturnModalOpen,
        foundSaleForReturn,
        setFoundSaleForReturn,
        returnSearchId,
        setReturnSearchId,
        handleSearchForReturn,
        returnConfig,
        updateReturnConfig,
        handleProcessReturn,
        isProcessing,
    } = usePOS();

    const [refundMethod, setRefundMethod] = useState<'STORE_CREDIT' | 'TELEBIRR' | 'CBE_BIRR' | 'M_PESA' | 'CASH'>('STORE_CREDIT');
    const [customerPhone, setCustomerPhone] = useState('');

    const totalRefundAmount = foundSaleForReturn
        ? Math.round(
            foundSaleForReturn.items.reduce(
                (sum, item) => sum + item.price * (returnConfig[item.id]?.qty || 0),
                0
            ) * 100
        ) / 100
        : 0;

    return (
        <Modal
            isOpen={isReturnModalOpen}
            onClose={() => setIsReturnModalOpen(false)}
            title={t('pos.returnRequestTitle')}
            size="lg"
            mobileFullScreen={true}
        >
            <div className="space-y-6">
                {!foundSaleForReturn ? (
                    <div className="bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-2xl p-8 text-center space-y-4">
                        <div className="w-16 h-16 rounded-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] flex items-center justify-center mx-auto text-[var(--theme-text-primary)]">
                            <RotateCcw size={32} />
                        </div>
                        <h3 className="text-lg font-bold text-[var(--theme-text-primary)]">{t('pos.findTransaction')}</h3>
                        <p className="text-[var(--theme-text-secondary)] text-sm max-w-xs mx-auto">{t('pos.returnInstruction')}</p>

                        <div className="flex max-w-md mx-auto gap-2 mt-4">
                            <input
                                type="text"
                                placeholder={t('pos.scanReceiptOrEnter') || "Scan receipt barcode or enter e.g. TX-9981"}
                                className="flex-1 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-4 py-3 text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-border-focus)] transition-colors font-mono text-sm scroll-mt-20 scroll-mb-20 min-h-[44px]"
                                value={returnSearchId}
                                onFocus={(e) => {
                                    const target = e.currentTarget;
                                    setTimeout(() => {
                                        target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
                                    }, 150);
                                }}
                                onChange={(e) => setReturnSearchId(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleSearchForReturn()}
                            />
                            <Button
                                onClick={handleSearchForReturn}
                                className="bg-[var(--theme-primary)] text-[var(--theme-primary-text)] px-6 rounded-xl font-bold transition-all cursor-pointer"
                            >
                                {t('pos.lookup')}
                            </Button>
                        </div>
                        <p className="text-xs text-[var(--theme-text-secondary)] mt-2 inline-flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('pos.refundAuthNotice')}</span>
                        </p>
                    </div>
                ) : (
                    <div className="space-y-6 animate-in fade-in">
                        <div className="flex items-center justify-between bg-[var(--theme-bg-subtle)] p-4 rounded-xl border border-[var(--theme-border)]">
                            <div>
                                <p className="text-xs text-[var(--theme-text-secondary)] font-mono">{t('pos.transactionId')}</p>
                                <p className="text-[var(--theme-text-primary)] font-mono font-bold">{foundSaleForReturn.receiptNumber || `SALE-${foundSaleForReturn.id.substring(0, 8).toUpperCase()}`}</p>
                                <p className="text-xs text-[var(--theme-text-secondary)]">{foundSaleForReturn.date}</p>
                            </div>
                            <button onClick={() => setFoundSaleForReturn(null)} className="text-xs text-[var(--theme-primary)] hover:underline cursor-pointer font-bold">
                                {t('pos.changeTransaction')}
                            </button>
                        </div>

                        <div className="space-y-3">
                            <p className="text-sm font-bold text-[var(--theme-text-primary)]">{t('pos.selectItemsToReturn')}</p>
                            <div className="bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] overflow-hidden">
                                {foundSaleForReturn.items.map(item => {
                                    const itemConfig = returnConfig[item.id] || { qty: 0, condition: 'Resalable', reason: 'Customer Changed Mind' };
                                    return (
                                        <div key={item.id} className="p-4 border-b border-[var(--theme-border)] last:border-0 flex flex-col gap-3">
                                            <div className="flex justify-between items-start">
                                                <div>
                                                    <p className="text-sm text-[var(--theme-text-primary)] font-medium">{item.name}</p>
                                                    <p className="text-xs text-[var(--theme-text-secondary)]">{t('pos.soldQty', { qty: item.quantity, price: formatCompactNumber(item.price, { currency: CURRENCY_SYMBOL }) })}</p>
                                                </div>
                                                <div className="flex items-center bg-[var(--theme-bg-card)] rounded-lg p-1 border border-[var(--theme-border)]">
                                                    <button
                                                        type="button"
                                                        onClick={() => updateReturnConfig(item.id, 'qty', Math.max(0, Math.round((itemConfig.qty - 1) * 1000) / 1000))}
                                                        className="w-8 h-8 flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] rounded cursor-pointer"
                                                        aria-label="Decrease return quantity"
                                                    >
                                                        <Minus size={14} />
                                                    </button>
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        max={item.quantity}
                                                        step="0.001"
                                                        aria-label={`Return quantity for ${item.name}`}
                                                        value={itemConfig.qty}
                                                        onChange={(e) => {
                                                            const raw = Number(e.target.value);
                                                            const next = Number.isFinite(raw)
                                                                ? Math.min(item.quantity, Math.max(0, Math.round(raw * 1000) / 1000))
                                                                : 0;
                                                            updateReturnConfig(item.id, 'qty', next);
                                                        }}
                                                        className="w-14 bg-transparent text-center font-mono text-xs text-[var(--theme-text-primary)] tabular-nums outline-none"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => updateReturnConfig(item.id, 'qty', Math.min(item.quantity, Math.round((itemConfig.qty + 1) * 1000) / 1000))}
                                                        className="w-8 h-8 flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] rounded cursor-pointer"
                                                        aria-label="Increase return quantity"
                                                    >
                                                        <Plus size={14} />
                                                    </button>
                                                </div>
                                            </div>

                                            {itemConfig.qty > 0 && (
                                                <div className="grid grid-cols-2 gap-3 animate-in slide-in-from-top-2">
                                                    <select
                                                        value={itemConfig.reason}
                                                        onChange={(e) => updateReturnConfig(item.id, 'reason', e.target.value)}
                                                        className="bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] outline-none"
                                                        aria-label="Return reason"
                                                    >
                                                        <option>Defective</option>
                                                        <option>Expired</option>
                                                        <option>Customer Changed Mind</option>
                                                        <option>Wrong Item</option>
                                                    </select>
                                                    <select
                                                        value={itemConfig.condition}
                                                        onChange={(e) => updateReturnConfig(item.id, 'condition', e.target.value)}
                                                        className={`bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs outline-none font-bold ${itemConfig.condition === 'Damaged' ? 'text-[var(--theme-status-danger-text)]' : 'text-[var(--theme-status-success-text)]'}`}
                                                        aria-label="Condition"
                                                    >
                                                        <option value="Resalable">Return to Stock (Resalable)</option>
                                                        <option value="Damaged">Write-off (Damaged)</option>
                                                    </select>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl p-4 space-y-4">
                            {/* Refund Tender Method Selector */}
                            <div className="space-y-2">
                                <label className="text-xs text-[var(--theme-text-secondary)] font-bold block">
                                    Select Refund Tender (Zero-Trust Policy)
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setRefundMethod('STORE_CREDIT')}
                                        className={`min-h-11 p-2.5 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer touch-manipulation flex items-center justify-center ${refundMethod === 'STORE_CREDIT'
                                            ? 'bg-[var(--theme-text-primary)] text-[var(--theme-bg-app)] border-[var(--theme-text-primary)] '
                                            : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:border-[var(--theme-border-strong)]'
                                            }`}
                                    >
                                        Store Credit
                                    </button>
                                    {isKenya ? (
                                        <button
                                            type="button"
                                            onClick={() => setRefundMethod('M_PESA')}
                                            className={`min-h-11 p-2.5 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer touch-manipulation flex items-center justify-center ${refundMethod === 'M_PESA'
                                                ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-text-primary)] border-[var(--theme-status-success-border)] '
                                                : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] border-[var(--theme-status-success-border)]'
                                                }`}
                                        >
                                            M-Pesa (Safaricom)
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setRefundMethod('TELEBIRR')}
                                                className={`min-h-11 p-2.5 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer touch-manipulation flex items-center justify-center ${refundMethod === 'TELEBIRR'
                                                    ? 'bg-[var(--theme-status-info-bg)] text-[var(--theme-text-primary)] border-[var(--theme-status-info-border)] '
                                                    : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] border-[var(--theme-status-info-border)]'
                                                    }`}
                                            >
                                                Telebirr
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setRefundMethod('CBE_BIRR')}
                                                className={`min-h-11 p-2.5 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer touch-manipulation flex items-center justify-center ${refundMethod === 'CBE_BIRR'
                                                    ? 'bg-[var(--theme-accent-muted)] text-[var(--theme-text-primary)] border-[var(--theme-border-accent)] '
                                                    : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:border-[var(--theme-border-accent)]'
                                                    }`}
                                            >
                                                CBE Birr
                                            </button>
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setRefundMethod('CASH')}
                                        className={`min-h-11 p-2.5 rounded-xl border text-xs font-bold transition-all text-center cursor-pointer touch-manipulation flex items-center justify-center ${refundMethod === 'CASH'
                                            ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-text-primary)] border-[var(--theme-status-danger-border)] '
                                            : 'bg-[var(--theme-bg-card)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]'
                                            }`}
                                    >
                                        {t('pos.cash')}
                                    </button>
                                </div>
                            </div>

                            {/* Customer Phone Input for Digital / Store Credit */}
                            {refundMethod !== 'CASH' && (
                                <div className="space-y-1">
                                    <label className="text-xs text-[var(--theme-text-secondary)] font-bold block">
                                        Customer Mobile Number (For Credit / Digital Reversal)
                                    </label>
                                    <input
                                        type="tel"
                                        placeholder="0911234567"
                                        value={customerPhone}
                                        onChange={(e) => setCustomerPhone(e.target.value)}
                                        className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs font-mono text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-border-focus)] tabular-nums"
                                    />
                                </div>
                            )}

                            {/* Total Refund Display */}
                            <div className="flex justify-between items-center pt-2 border-t border-[var(--theme-border)]">
                                <span className="text-[var(--theme-text-secondary)] font-medium">{t('pos.totalRefund')}</span>
                                <span className="text-2xl font-mono font-bold text-[var(--theme-primary)] tabular-nums">
                                    {CURRENCY_SYMBOL} {totalRefundAmount.toLocaleString()}
                                </span>
                            </div>

                            {totalRefundAmount > 0 && (
                                <div className={`p-3 rounded-lg flex items-start gap-3 border ${refundMethod === 'CASH'
                                    ? 'bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)]'
                                    : 'bg-[var(--theme-status-success-bg)] border-[var(--theme-status-success-border)] text-[var(--theme-status-success-text)]'
                                    }`}>
                                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                                    <p className="text-xs font-medium leading-relaxed">
                                        {t(refundMethod === 'CASH' ? 'pos.cashReturnReview' : 'pos.returnReview')}
                                    </p>
                                </div>
                            )}

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setFoundSaleForReturn(null)}
                                    className="min-h-11 flex-1 py-3 bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] border border-[var(--theme-border)] rounded-xl hover:bg-[var(--theme-bg-card-hover)] transition-colors font-bold text-xs cursor-pointer touch-manipulation flex items-center justify-center"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleProcessReturn(refundMethod, customerPhone)}
                                    disabled={totalRefundAmount === 0 || isProcessing || (refundMethod !== 'CASH' && !customerPhone.trim())}
                                    className={`min-h-11 flex-1 py-3 text-[var(--theme-text-primary)] font-bold rounded-xl flex items-center justify-center gap-2 border border-transparent disabled:cursor-not-allowed transition-all cursor-pointer disabled:shadow-none text-xs touch-manipulation ${refundMethod === 'CASH'
                                        ? 'bg-[var(--theme-status-danger-bg)]'
                                        : 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)]'
                                        }`}
                                >
                                    {isProcessing ? <Loader2 className="animate-spin" size={16} /> : refundMethod === 'CASH' ? <Lock size={16} /> : <RotateCcw size={16} />}
                                    {t(isProcessing ? 'pos.processing' : 'pos.requestReturnApproval')}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
};
