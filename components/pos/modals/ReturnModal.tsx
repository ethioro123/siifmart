import React, { useState } from 'react';
import { usePOS } from '../POSContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useStore } from '../../../contexts/CentralStore';
import { useData } from '../../../contexts/DataContext';
import Modal from '../../Modal';
import Button from '../../shared/Button';
import PinPad from '../PinPad';
import { CURRENCY_SYMBOL } from '../../../constants';
import { formatCompactNumber } from '../../../utils/formatting';
import { matchStaffPin } from '../../../utils/employeeIdGenerator';
import { RotateCcw, Minus, Plus, AlertTriangle, Loader2, ShieldAlert, CheckCircle2, Lock } from 'lucide-react';

export const ReturnModal: React.FC = () => {
    const { t, isKenya } = useLanguage();
    const { user } = useStore();
    const { settings, employees } = useData();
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

    const [isPinStep, setIsPinStep] = useState(false);
    const [hqOtp, setHqOtp] = useState('');
    const [pinError, setPinError] = useState('');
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

    const handleClose = () => {
        setIsReturnModalOpen(false);
        setIsPinStep(false);
        setHqOtp('');
        setPinError('');
    };

    const handleInitiateRefund = () => {
        if (totalRefundAmount === 0) return;

        // Zero-Trust Rule: All returns and refunds require supervisory dual-authorization
        setIsPinStep(true);
        setPinError('');
    };

    const handleVerifyHqOtp = () => {
        const entered = hqOtp.trim();
        const customPin = settings?.managerSecurityPin?.trim();

        // 4-Eyes / Central HQ Dual Control: Manager cannot approve their own refund
        if (user?.code && matchStaffPin(user.code, entered)) {
            setPinError('4-Eyes Violation: You cannot approve your own refund. A secondary supervisor or manager must authenticate.');
            setHqOtp('');
            return;
        }

        const isCashRefund = refundMethod === 'CASH';

        // Zero-Trust Treasury Invariant: Cash Refund Payouts at POS
        // Retain Central HQ Finance 6-digit OTP dual control; store managers CANNOT approve cash payouts.
        if (isCashRefund) {
            if (entered.length !== 6) {
                setPinError('Central HQ Policy: Physical cash payouts require a 6-digit Central HQ Finance OTP.');
                setHqOtp('');
                return;
            }

            // Store managers, assistant store managers, and shift supervisors are explicitly barred from cash payout approval
            const centralHqFinanceStaff = (employees || []).filter(e =>
                e.id !== user?.id &&
                (!user?.code || e.code !== user.code) &&
                ['group_ceo', 'group_cfo', 'country_managing_director', 'country_finance_director', 'cfo', 'finance_manager'].includes(e.role?.toLowerCase() || '')
            );
            const matchesHqFinance = centralHqFinanceStaff.some(m => m.code?.trim() && matchStaffPin(m.code.trim(), entered));
            const matchesHqConfig = Boolean(settings?.centralHqCashRefundOtp && entered === settings.centralHqCashRefundOtp.trim());

            if (matchesHqFinance || matchesHqConfig) {
                setPinError('');
                setIsPinStep(false);
                const verifiedOtp = entered;
                setHqOtp('');
                handleProcessReturn(refundMethod, customerPhone, verifiedOtp);
            } else {
                setPinError('Zero-Trust Violation: Store managers cannot approve cash payouts. Central HQ Finance 6-digit OTP required.');
                setHqOtp('');
            }
            return;
        }

        // Non-Cash Refunds (Store Credit, Digital Reversals): Store supervisory authentication
        const matchesConfigured = Boolean(customPin && entered === customPin);
        const supervisorStaff = (employees || []).filter(e =>
            e.id !== user?.id &&
            (!user?.code || e.code !== user.code) &&
            ['group_ceo', 'country_managing_director', 'country_operations_director', 'country_finance_director', 'country_compliance_manager', 'auditor', 'store_manager', 'assistant_store_manager', 'shift_supervisor', 'regional_operations_manager'].includes(e.role?.toLowerCase() || '')
        );
        const matchesSupervisor = supervisorStaff.some(m => m.code?.trim() && matchStaffPin(m.code.trim(), entered));

        if (matchesConfigured || matchesSupervisor) {
            setPinError('');
            setIsPinStep(false);
            const verifiedOtp = entered;
            setHqOtp('');
            handleProcessReturn(refundMethod, customerPhone, verifiedOtp);
        } else {
            setPinError(customPin || supervisorStaff.length > 0
                ? 'Invalid Authorization PIN. A secondary manager or supervisor must authenticate.'
                : 'No Manager Security PIN configured in Settings. Refund rejected under Zero-Trust policy.');
            setHqOtp('');
        }
    };

    return (
        <Modal
            isOpen={isReturnModalOpen}
            onClose={handleClose}
            title={isPinStep ? "Central HQ Cash Refund Authorization" : "Returns & Refund Manager (Zero-Trust)"}
            size="lg"
            mobileFullScreen={true}
        >
            <div className="space-y-6">
                {isPinStep ? (
                    <div className="space-y-6 animate-in fade-in">
                        <div className="p-4 rounded-2xl bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] flex items-start gap-3">
                            <ShieldAlert className="text-[var(--theme-status-danger-text)] shrink-0 mt-0.5" size={22} />
                            <div className="space-y-1">
                                <h4 className="text-sm font-semibold text-[var(--theme-status-danger-text)]">
                                    Central HQ Authorization OTP Required
                                </h4>
                                <p className="text-xs text-[var(--theme-status-danger-text)] leading-relaxed">
                                    Zero-Trust Anti-Collusion Policy: Store Manager PIN cannot authorize cash withdrawals from the drawer. A cash refund of <b>{CURRENCY_SYMBOL} {totalRefundAmount.toLocaleString()}</b> requires a 6-digit One-Time Passcode (OTP) issued directly by Central HQ Finance or the Store Owner.
                                </p>
                            </div>
                        </div>

                        <div className="bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-2xl p-4 text-center">
                            <span className="text-xs font-bold text-[var(--theme-text-secondary)] block mb-1">{t('pos.receiptReference')}</span>
                            <span className="text-sm font-semibold text-[var(--theme-text-primary)] font-mono block truncate">
                                {foundSaleForReturn?.receiptNumber || `TX-${foundSaleForReturn?.id}`}
                            </span>
                            <span className="text-lg font-mono text-[var(--theme-status-danger-text)] font-semibold block mt-1 tabular-nums">
                                {t('pos.cashPayout')}: {CURRENCY_SYMBOL} {totalRefundAmount.toLocaleString()}
                            </span>
                        </div>

                        {pinError && (
                            <div className="p-3 rounded-xl bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)] text-xs font-bold text-center">
                                {pinError}
                            </div>
                        )}

                        <div className="flex flex-col items-center">
                            <PinPad
                                pin={hqOtp}
                                setPin={(p) => {
                                    setHqOtp(p);
                                    if (pinError) setPinError('');
                                }}
                                onEnter={handleVerifyHqOtp}
                            />
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row justify-between items-center gap-2.5 sm:gap-3 pt-4 border-t border-[var(--theme-border)]">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsPinStep(false);
                                    setHqOtp('');
                                    setPinError('');
                                }}
                                className="w-full sm:w-auto min-h-11 px-4 py-2.5 text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] font-bold text-xs transition-colors cursor-pointer touch-manipulation flex items-center justify-center"
                            >
                                {t('pos.backToTenders')}
                            </button>
                            <button
                                type="button"
                                onClick={handleVerifyHqOtp}
                                disabled={(refundMethod === 'CASH' ? hqOtp.length !== 6 : hqOtp.length < 4) || isProcessing}
                                className="w-full sm:w-auto min-h-11 px-6 py-2.5 bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] font-bold rounded-xl disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all cursor-pointer touch-manipulation text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-status-danger)]"
                            >
                                {isProcessing ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
                                {t('pos.verifyHqOtpAndDispense')}
                            </button>
                        </div>
                    </div>
                ) : !foundSaleForReturn ? (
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
                                        Cash (HQ OTP)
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
                                        {refundMethod === 'CASH'
                                            ? "Zero-Trust Warning: Physical cash refunds require a 6-digit Central HQ Finance OTP. Store Manager PIN cannot approve cash payouts."
                                            : "Digital/Credit Refund: Zero cash will leave the register drawer. Full audit trail logged to Central Operations."
                                        }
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
                                    onClick={handleInitiateRefund}
                                    disabled={totalRefundAmount === 0 || isProcessing || (refundMethod !== 'CASH' && !customerPhone.trim())}
                                    className={`min-h-11 flex-1 py-3 text-[var(--theme-text-primary)] font-bold rounded-xl flex items-center justify-center gap-2 border border-transparent disabled:cursor-not-allowed transition-all cursor-pointer disabled:shadow-none text-xs touch-manipulation ${refundMethod === 'CASH'
                                        ? 'bg-[var(--theme-status-danger-bg)]'
                                        : 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)]'
                                        }`}
                                >
                                    {isProcessing ? <Loader2 className="animate-spin" size={16} /> : refundMethod === 'CASH' ? <Lock size={16} /> : <RotateCcw size={16} />}
                                    {isProcessing
                                        ? t('pos.processing')
                                        : refundMethod === 'CASH'
                                            ? "Request HQ OTP"
                                            : "Issue Digital Refund"
                                    }
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
};
