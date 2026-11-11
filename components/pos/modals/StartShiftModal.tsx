import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePOS } from '../POSContext';
import { useStore } from '../../../contexts/CentralStore';
import { useData } from '../../../contexts/DataContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import Modal from '../../Modal';
import { CURRENCY_SYMBOL } from '../../../constants';
import { native } from '../../../utils/native';
import { audioFeedback } from '../../../utils/audioFeedback';
import { logger } from '../../../utils/logger';
import { Store, User, Clock, ShieldCheck, DollarSign, ArrowLeft, Monitor, CheckCircle2, Lock } from 'lucide-react';

const PRESET_FLOATS = [1000, 2000, 3000, 5000];

export const StartShiftModal: React.FC = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { user } = useStore();
    const { activeSite, shifts } = useData();
    const { isStartShiftModalOpen, setIsStartShiftModalOpen, handleStartShift, dismissStartShiftModal } = usePOS();
    const [openingFloat, setOpeningFloat] = useState<string>('2000');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);

    // Dynamic Counter / Station Options based on site configuration
    const counterCount = Math.max(0, activeSite?.terminalCount ?? 0);
    const counterList = useMemo(() => {
        return Array.from({ length: counterCount }, (_, i) => `Counter ${i + 1}`);
    }, [counterCount]);

    // Active shifts at this site to determine counter occupancy
    const occupiedCounters = useMemo(() => {
        const siteShifts = (shifts || []).filter(
            s => Boolean(activeSite?.id) && s.status === 'Open' && (s.siteId === activeSite?.id || s.site_id === activeSite?.id)
        );
        const map = new Map<string, { cashierCode?: string; cashierName?: string }>();
        siteShifts.forEach(s => {
            const cName = s.counterNumber || s.counter_number || 'Counter 1';
            map.set(cName, {
                cashierCode: s.cashierCode || s.cashier_code,
                cashierName: s.cashierName
            });
        });
        return map;
    }, [shifts, activeSite?.id]);
    const hasOpenShiftForCashier = useMemo(() => (shifts || []).some(s =>
        Boolean(activeSite?.id) && s.status === 'Open' &&
        (s.siteId === activeSite?.id || s.site_id === activeSite?.id) &&
        (s.cashierId === user?.id || (Boolean(user?.code) && s.cashierId === user?.code))
    ), [shifts, activeSite?.id, user?.id, user?.code]);

    const firstFreeCounter = counterList.find(c => !occupiedCounters.has(c)) || counterList[0];
    const [selectedCounter, setSelectedCounter] = useState<string>(firstFreeCounter);

    useEffect(() => {
        if (!counterList.includes(selectedCounter) || occupiedCounters.has(selectedCounter)) {
            setSelectedCounter(firstFreeCounter);
        }
    }, [counterList, firstFreeCounter, occupiedCounters, selectedCounter]);

    const floatNum = parseFloat(openingFloat) || 0;

    const handleClose = () => {
        if (dismissStartShiftModal) {
            dismissStartShiftModal();
        } else {
            setIsStartShiftModalOpen(false);
        }
        navigate('/pos-command');
    };

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!Number.isFinite(floatNum) || floatNum < 0 || !counterCount || isSubmitting) return;
        if (hasOpenShiftForCashier) {
            setSubmitError(t('pos.shiftCashierConflict'));
            return;
        }
        if (!activeSite?.id) {
            setSubmitError(t('pos.shiftSiteRequired'));
            return;
        }

        setIsSubmitting(true);
        setSubmitError(null);
        try {
            audioFeedback.playSaleComplete();
            native.haptic();
            await handleStartShift(floatNum, selectedCounter);
            setIsStartShiftModalOpen(false);
        } catch (err) {
            logger.error('StartShiftModal', 'Failed to start shift:', err);
            const message = err instanceof Error ? err.message : '';
            const key = message.includes('SHIFT_COUNTER_OCCUPIED')
                ? 'pos.shiftCounterConflict'
                : message.includes('SHIFT_CASHIER_ALREADY_OPEN')
                    ? 'pos.shiftCashierConflict'
                    : message.includes('SHIFT_SITE_REQUIRED')
                        ? 'pos.shiftSiteRequired'
                        : 'pos.shiftStartFailed';
            setSubmitError(t(key));
        } finally {
            setIsSubmitting(false);
        }
    };

    const cashierBadge = user?.code || 'EMP-001';

    return (
        <Modal
            isOpen={isStartShiftModalOpen}
            onClose={handleClose}
            title={t('pos.startCashierShift')}
            size="md"
            mobileFullScreen={true}
        >
            <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5">
                {/* Cashier & Station Header */}
                <div className="p-4 bg-[var(--theme-bg-subtle)] rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                                <User size={16} />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <p className="text-sm font-semibold text-[var(--theme-text-primary)] leading-tight">{user?.name || 'Cashier'}</p>
                                    <span className="px-2 py-0.5 rounded-md bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] text-xs font-semibold tabular-nums">
                                        {cashierBadge}
                                    </span>
                                </div>
                                <p className="text-xs text-[var(--theme-text-secondary)] font-medium mt-0.5">{user?.role || 'Staff'}</p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--theme-text-primary)] bg-[var(--theme-bg-card)] px-3 py-1.5 rounded-xl">
                            <Store size={13} className="text-[var(--theme-text-secondary)]" />
                            <span>{activeSite?.name || 'POS Station'}</span>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[var(--theme-text-secondary)] pt-2 border-t border-[var(--theme-border-subtle)]">
                        <div className="flex items-center gap-1.5">
                            <Clock size={13} className="text-[var(--theme-text-secondary)]" />
                            <span>{t('pos.startingShiftAt', { time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</span>
                        </div>
                        <span className="text-xs font-semibold text-[var(--theme-text-secondary)]">{t('pos.cashierResponsibility')}</span>
                    </div>
                </div>

                {/* Counter Selector Grid */}
                <div className="space-y-2">
                    <div className="flex justify-between items-baseline">
                        <label className="text-sm font-semibold text-[var(--theme-text-primary)] flex items-center gap-1.5">
                            <Monitor size={14} className="text-[var(--theme-text-secondary)]" />
                            {t('pos.assignCounter')}
                        </label>
                        <span className="text-xs text-[var(--theme-text-secondary)]">{t('pos.strictMutualExclusion')}</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {counterList.map((counter, index) => {
                            const occ = occupiedCounters.get(counter);
                            const isOccupied = Boolean(occ);
                            const isSelected = selectedCounter === counter && !isOccupied;
                            const terminalId = `${activeSite?.code?.toUpperCase() || 'SITE'}-POS-${String(index + 1).padStart(2, '0')}`;

                            return (
                                <button
                                    key={counter}
                                    type="button"
                                    disabled={isOccupied}
                                    aria-pressed={isSelected}
                                    onClick={() => setSelectedCounter(counter)}
                                    className={`min-h-11 p-2.5 rounded-xl border text-left transition-colors relative flex flex-col justify-between touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)] ${
                                        isOccupied
                                            ? 'bg-[var(--theme-bg-disabled)] border-[var(--theme-border-strong)] text-[var(--theme-text-disabled)] cursor-not-allowed'
                                            : isSelected
                                                ? 'bg-[var(--theme-pill-bg)] border-[var(--theme-border-strong)] cursor-pointer'
                                                : 'bg-[var(--theme-bg-card)] border-[var(--theme-border)] hover:bg-[var(--theme-bg-card-hover)] cursor-pointer'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-sm font-semibold text-[var(--theme-text-primary)]">
                                            {counter}
                                        </span>
                                        {isOccupied ? (
                                            <Lock size={12} className="text-[var(--theme-status-danger-text)]" />
                                        ) : isSelected ? (
                                            <CheckCircle2 size={12} className="text-[var(--theme-text-primary)]" />
                                        ) : (
                                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-status-success-bg)]" />
                                        )}
                                    </div>
                                    <span className="text-xs tabular-nums text-[var(--theme-text-secondary)] mt-1 break-all">{t('pos.counterIdentifier')}: {terminalId}</span>
                                    <span className="text-xs mt-1">
                                        {isOccupied ? (
                                            <span className="text-[var(--theme-status-danger-text)] font-semibold truncate block">
                                                {occ?.cashierCode || t('pos.occupied')}
                                            </span>
                                        ) : (
                                            <span className="text-[var(--theme-status-success-text)] font-semibold">{t('pos.available')}</span>
                                        )}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {hasOpenShiftForCashier && <p role="status" className="text-xs font-medium text-[var(--theme-status-warning-text)]">{t('pos.shiftCashierConflict')}</p>}
                    {submitError && <p role="alert" className="text-xs font-medium text-[var(--theme-status-danger-text)]">{submitError}</p>}
                </div>

                {/* Opening Cash Float Input */}
                <div className="space-y-3">
                    <label htmlFor="pos-opening-float" className="block text-sm font-semibold text-[var(--theme-text-secondary)]">
                        {t('pos.openingDrawerCashFloat')} ({CURRENCY_SYMBOL})
                    </label>

                    <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-[var(--theme-text-muted)] font-bold text-lg">
                            {CURRENCY_SYMBOL}
                        </div>
                        <input
                            id="pos-opening-float"
                            type="number"
                            min="0"
                            step="1"
                            value={openingFloat}
                            onChange={(e) => setOpeningFloat(e.target.value)}
                            className="w-full pl-14 pr-4 py-3 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl text-xl font-semibold text-[var(--theme-input-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)] transition-colors tabular-nums"
                            placeholder="2000"
                            autoFocus
                        />
                    </div>

                    {/* Quick Preset Buttons */}
                    <div className="grid grid-cols-4 gap-2 pt-1">
                        {PRESET_FLOATS.map((amount) => (
                            <button
                                key={amount}
                                type="button"
                                onClick={() => {
                                    setOpeningFloat(String(amount));
                                    native.haptic();
                                }}
                                aria-pressed={floatNum === amount}
                                className={`min-h-11 py-2 px-1 rounded-xl text-sm font-semibold border transition-colors cursor-pointer touch-manipulation text-center tabular-nums flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)] ${
                                    floatNum === amount
                                        ? 'bg-[var(--theme-pill-bg)] border-[var(--theme-border-strong)] text-[var(--theme-pill-text)]'
                                        : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)]'
                                }`}
                            >
                                {amount.toLocaleString()}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Anti-Skimming Notice */}
                <div className="p-3 bg-[var(--theme-status-info-bg)] border border-[var(--theme-status-info-border)] rounded-2xl flex items-start gap-2.5">
                    <ShieldCheck size={18} className="text-[var(--theme-status-info-text)] shrink-0 mt-0.5" />
                    <p className="text-sm text-[var(--theme-text-primary)] leading-relaxed font-medium">
                        {t('pos.antiSkimmingNotice', { counter: selectedCounter, badge: cashierBadge })}
                    </p>
                </div>

                {/* Actions */}
                <div className="flex flex-col-reverse sm:flex-row items-center gap-2.5 pt-1">
                    <button
                        type="button"
                        onClick={handleClose}
                        className="w-full sm:w-auto sm:flex-1 min-h-11 py-3 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] rounded-xl font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer touch-manipulation border border-[var(--theme-border)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)]"
                    >
                        <ArrowLeft size={15} />
                        <span>{t('common.cancel')}</span>
                    </button>

                    <button
                        type="submit"
                        disabled={!counterCount || !Number.isFinite(floatNum) || floatNum < 0 || isSubmitting || !activeSite?.id || occupiedCounters.has(selectedCounter) || hasOpenShiftForCashier}
                        className="pos-terminal-control w-full sm:w-auto sm:flex-2 min-h-11 py-3 bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-[var(--theme-primary-text)] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer touch-manipulation border border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-border-focus)]"
                    >
                        <DollarSign size={15} />
                        <span>{isSubmitting ? t('pos.starting') : `${t('pos.startCounter', { counter: selectedCounter })} (${CURRENCY_SYMBOL} ${floatNum.toLocaleString()})`}</span>
                    </button>
                </div>
            </form>
        </Modal>
    );
};
export default StartShiftModal;
