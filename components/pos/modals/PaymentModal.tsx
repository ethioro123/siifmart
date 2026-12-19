import { countrySettings, tenderMethods } from '../../../utils/posSettings';
import React from 'react';
import { usePOS } from '../POSContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useData } from '../../../contexts/DataContext';
import Modal from '../../Modal';
import { CURRENCY_SYMBOL } from '../../../constants';
import { PaymentMethod } from '../../../types';
import { Banknote, CreditCard, Smartphone, Check } from 'lucide-react';
import { usePOSMobilePayment } from '../hooks/usePOSMobilePayment';
import { MobilePaymentSection } from './MobilePaymentSection';

export const PaymentModal: React.FC = () => {
    const { t, countryProfile } = useLanguage();
    const { settings: config, activeSite, effectiveCountry } = useData();
    const settings = countrySettings(config, activeSite?.country || effectiveCountry || config.country || 'ET');
    const methods = tenderMethods(settings);
    const {
        isPaymentModalOpen,
        setIsPaymentModalOpen,
        total,
        selectedPaymentMethod,
        setSelectedPaymentMethod,
        amountTendered,
        setAmountTendered,
        changeDue,
        handleProcessPayment,
        isPaymentValid,
        isProcessing,
        selectedCustomer
    } = usePOS();

    const isKenya = settings.country === 'KE';
    const isEthiopia = !isKenya;
    React.useEffect(() => {
        if (isPaymentModalOpen && methods.length && !methods.includes(selectedPaymentMethod)) {
            setSelectedPaymentMethod(methods[0]);
        }
    }, [isPaymentModalOpen, methods, selectedPaymentMethod, setSelectedPaymentMethod]);
    const mobilePayment = usePOSMobilePayment({
        active: isPaymentModalOpen && selectedPaymentMethod === 'Mobile Money',
        isKenya,
        isEthiopia,
        total,
        selectedCustomer,
        settings
    });

    const isMobileReady = selectedPaymentMethod === 'Mobile Money' ? mobilePayment.isMobilePaymentReady() : true;
    const canComplete = methods.includes(selectedPaymentMethod) && isPaymentValid && isMobileReady && !isProcessing;

    const handleComplete = () => {
        if (!canComplete) return;
        if (selectedPaymentMethod === 'Mobile Money') {
            handleProcessPayment({
                channel: mobilePayment.channel,
                verified: mobilePayment.paymentVerified,
                ref: mobilePayment.transactionRef || undefined,
                phone: mobilePayment.customerPhone ? mobilePayment.customerPhone : undefined
            });
        } else {
            handleProcessPayment();
        }
    };

    const quickCashAmounts = React.useMemo(() => {
        const exact = Math.round(total * 100) / 100;
        const options = new Set<number>([exact, Math.ceil(exact)]);
        [100, 200, 500, 1000].forEach(denomination => {
            options.add(Math.ceil(exact / denomination) * denomination);
        });
        return Array.from(options).filter(v => v >= exact && v > 0).sort((a, b) => a - b).slice(0, 4);
    }, [total]);

    const shortage = selectedPaymentMethod === 'Cash' ? Math.max(0, total - parseFloat(amountTendered || '0')) : 0;

    return (
        <Modal
            isOpen={isPaymentModalOpen}
            onClose={() => setIsPaymentModalOpen(false)}
            title={t('pos.processPayment')}
            size="md"
            mobileFullScreen={true}
        >
            <div className="space-y-5">
                {/* Total Amount Card */}
                <div className="text-center p-5 bg-[var(--theme-bg-subtle)] rounded-2xl relative overflow-hidden">
                    <p className="text-[var(--theme-text-secondary)] text-sm font-medium mb-1">{t('pos.totalAmountDue')}</p>
                    <p className="text-4xl sm:text-5xl font-semibold text-[var(--theme-text-primary)] tabular-nums tracking-tight">{CURRENCY_SYMBOL} {total.toLocaleString()}</p>
                </div>

                {!methods.length && <p role="alert">{t('pos.tendersUnavailable')}</p>}
                <div className="grid grid-cols-3 gap-3">
                    {[
                        { id: 'Cash', icon: Banknote, label: t('pos.cash') },
                        { id: 'Card', icon: CreditCard, label: t('pos.card') },
                        { id: 'Mobile Money', icon: Smartphone, label: t('pos.mobile') }
                    ].filter(method => methods.includes(method.id as PaymentMethod)).map(method => {
                        const Icon = method.icon;
                        const isSelected = selectedPaymentMethod === method.id;
                        return (
                            <button
                                key={method.id}
                                type="button"
                                title={t('pos.initializePayment')}
                                aria-pressed={isSelected}
                                onClick={() => {
                                    setSelectedPaymentMethod(method.id as PaymentMethod);
                                    if (method.id === 'Cash' && (!amountTendered || parseFloat(amountTendered) < total)) {
                                        setAmountTendered((Math.round(total * 100) / 100).toString());
                                    }
                                }}
                                className={`min-h-24 p-4 rounded-2xl border flex flex-col items-center justify-center gap-2.5 transition-colors cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)] ${
                                    isSelected
                                        ? 'bg-[var(--theme-pill-bg)] border-[var(--theme-border-strong)] text-[var(--theme-pill-text)]'
                                        : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:border-[var(--theme-border-strong)]'
                                }`}
                            >
                                <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                                    <Icon size={20} />
                                </div>
                                <span className={`text-sm font-semibold ${isSelected ? 'text-[var(--theme-pill-text)]' : 'text-[var(--theme-text-secondary)]'}`}>
                                    {method.label}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Cash Tender Details */}
                {selectedPaymentMethod === 'Cash' && (
                    <div className="space-y-4 pt-1">
                        <div>
                            <div className="flex justify-between items-baseline mb-1.5">
                                <label htmlFor="amount-tendered-input" className="block text-sm font-semibold text-[var(--theme-text-secondary)]">
                                    {t('pos.amountTendered')}
                                </label>
                                {shortage > 0 && (
                                    <span id="amount-tendered-shortage" role="status" className="text-sm font-semibold text-[var(--theme-status-danger-text)]">
                                        {t('pos.needMore', { amount: `${CURRENCY_SYMBOL} ${shortage.toLocaleString()}` })}
                                    </span>
                                )}
                            </div>
                            <input
                                id="amount-tendered-input"
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="0.01"
                                value={amountTendered}
                                onChange={(e) => setAmountTendered(e.target.value)}
                                aria-describedby={shortage > 0 ? 'amount-tendered-shortage' : undefined}
                                placeholder={t('pos.enterAmountPlaceholder') || 'Enter amount...'}
                                className={`w-full bg-[var(--theme-input-bg)] border rounded-xl px-4 py-3 text-[var(--theme-input-text)] text-2xl outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)] font-semibold transition-colors tabular-nums tracking-tight ${
                                    shortage > 0
                                        ? 'border-[var(--theme-status-danger-border)] focus:border-[var(--theme-status-danger)]'
                                        : 'border-[var(--theme-input-border)] focus:border-[var(--theme-border-focus)] focus:ring-1 focus:ring-[var(--theme-border-focus)]'
                                }`}
                                autoFocus
                            />
                        </div>

                        {/* Quick Cash Buttons */}
                        <div className="grid grid-cols-4 gap-2.5">
                            {quickCashAmounts.map((amt, i) => {
                                const isExact = amt === Math.round(total * 100) / 100;
                                const isSelected = parseFloat(amountTendered || '0') === amt;
                                return (
                                    <button
                                        key={i}
                                        type="button"
                                        onClick={() => setAmountTendered(amt.toString())}
                                        aria-pressed={isSelected}
                                        className={`min-h-11 rounded-xl border text-sm font-semibold transition-colors cursor-pointer tabular-nums touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)] ${
                                            isSelected
                                                ? 'bg-[var(--theme-pill-bg)] text-[var(--theme-pill-text)] border-[var(--theme-border-strong)]'
                                                : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] border-[var(--theme-border)]'
                                        }`}
                                    >
                                        {isExact ? t('pos.exact') : `${CURRENCY_SYMBOL} ${amt.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Change Due Box */}
                        <div className="flex justify-between items-center gap-3 p-4 bg-[var(--theme-bg-subtle)] rounded-2xl">
                            <span className="text-sm font-bold text-[var(--theme-text-secondary)]">{t('pos.changeDue')}:</span>
                            <span className={`text-2xl font-semibold tabular-nums ${shortage > 0 ? 'text-[var(--theme-status-danger-text)] text-lg' : 'text-[var(--theme-text-primary)]'}`}>
                                {shortage > 0
                                    ? `-${CURRENCY_SYMBOL} ${shortage.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                    : `${CURRENCY_SYMBOL} ${changeDue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                            </span>
                        </div>
                    </div>
                )}

                {selectedPaymentMethod === 'Mobile Money' && (
                    <MobilePaymentSection
                        mobilePayment={mobilePayment}
                        total={total}
                        isKenya={isKenya}
                        isEthiopia={isEthiopia}
                    />
                )}

                {selectedPaymentMethod === 'Card' && (
                    <div className="p-4 bg-[var(--theme-status-info-bg)] border border-[var(--theme-status-info-border)] rounded-2xl flex items-start gap-3">
                        <CreditCard className="w-5 h-5 text-[var(--theme-status-info)] mt-0.5 shrink-0" />
                        <div>
                            <p className="text-[var(--theme-status-info-text)] text-sm font-bold">{t('pos.cardPromptTitle')}</p>
                            <p className="text-[var(--theme-text-secondary)] text-sm mt-0.5">{t('pos.cardPromptDesc')}</p>
                        </div>
                    </div>
                )}

                {/* Actions */}
                <div className="flex gap-3 pt-2">
                    <button
                        type="button"
                        onClick={() => setIsPaymentModalOpen(false)}
                        className="min-h-11 flex-1 py-3 px-5 bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl font-bold text-sm transition-all cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-border-focus)]"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={handleComplete}
                        disabled={!canComplete}
                        className="pos-terminal-control min-h-11 flex-[2] py-3 px-6 bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-[var(--theme-primary-text)] rounded-xl font-semibold text-sm transition-colors touch-manipulation flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)]"
                    >
                        {isProcessing ? (
                            <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        ) : (
                            <Check size={18} />
                        )}
                        <span>{canComplete ? t('pos.completeSale') : selectedPaymentMethod === 'Cash' ? t('pos.enterTenderedAmount') : t('pos.enterPaymentDetails')}</span>
                    </button>
                </div>
            </div>
        </Modal>
    );
};
