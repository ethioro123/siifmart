import { posCommandInsetClass, posCommandSurfaceClass } from '../presentation';
import React from 'react';
import { usePOSCommand } from '../POSCommandContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useStore } from '../../../contexts/CentralStore';
import { useData } from '../../../contexts/DataContext';
import { CURRENCY_SYMBOL } from '../../../constants';
import { ShieldCheck, CheckCircle2, Zap, Play, Lock, Banknote, CreditCard, Smartphone } from 'lucide-react';

export const ShiftProgress: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useStore();
    const { settings } = useData();
    const { totalRevenue, getShiftSummary, shiftTxCount, activeShift, setIsStartShiftModalOpen, dateRange } = usePOSCommand();

    const isCentralHQ = ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'country_operations_director', 'country_finance_director', 'auditor'].includes(user?.role?.toLowerCase() || '');

    // Inactive drawer zero-state for cashiers without an active shift
    if (!activeShift && !isCentralHQ) {
        return (
            <div className={`${posCommandSurfaceClass} isolate`}>
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-[var(--theme-status-warning)]" />
                            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-secondary)]">
                                {t('posCommand.drawerClosedBannerTitle')}
                            </h3>
                        </div>
                        <h2 className="text-base sm:text-lg font-bold text-[var(--theme-text-primary)] tracking-tight">
                            {t('posCommand.readyToBeginSales')}
                        </h2>
                        <p className="text-xs text-[var(--theme-text-secondary)] max-w-xl leading-snug">
                            {t('posCommand.readyToBeginSalesDesc')}
                        </p>
                    </div>

                    <button
                        onClick={() => setIsStartShiftModalOpen(true)}
                        className="px-4 py-2 bg-[var(--theme-primary)] hover:opacity-90 text-[var(--theme-primary-text)] text-xs font-semibold uppercase tracking-wider rounded-xl shadow-xs transition-all flex items-center gap-2 active:scale-95 cursor-pointer shrink-0"
                    >
                        <Play size={13} className="fill-current" />
                        <span>{t('posCommand.openDrawerAndStart')}</span>
                    </button>
                </div>
            </div>
        );
    }

    // Targets from Settings, scaled dynamically to the selected time filter
    const rangeStr = String(dateRange);
    const multiplier = rangeStr.includes('Quarter') ? 90 : rangeStr.includes('Month') ? 30 : rangeStr.includes('Year') ? 365 : 1;
    const baseRevenueTarget = settings?.posDailyRevenueTarget || 50000;
    const baseTxTarget = settings?.posDailyTxTarget || 50;
    const dailyRevenueTarget = baseRevenueTarget * multiplier;
    const dailyTxTarget = baseTxTarget * multiplier;

    const progressPercent = isCentralHQ
        ? Math.min((totalRevenue / dailyRevenueTarget) * 100, 100)
        : Math.min((shiftTxCount / dailyTxTarget) * 100, 100);

    return (
        <div className={`${posCommandSurfaceClass} isolate`}>
            <div>
                {/* Header row */}
                <div className="flex justify-between items-end mb-3">
                    <div>
                        <div className="flex items-center gap-1.5 mb-1">
                            <div className="w-2 h-2 rounded-full bg-[var(--theme-primary)]" />
                            <h3 className="text-[var(--theme-text-secondary)] text-[11px] font-semibold uppercase tracking-wider select-none">
                                {dateRange} {isCentralHQ ? t('posCommand.shiftTarget') : t('posCommand.orderTarget')}
                            </h3>
                        </div>
                        <div className="flex items-baseline gap-2">
                            {isCentralHQ ? (
                                <>
                                    <span className="text-lg sm:text-xl font-mono font-bold tracking-tight text-[var(--theme-text-primary)]">
                                        {CURRENCY_SYMBOL} {totalRevenue.toLocaleString()}
                                    </span>
                                    <span className="text-[var(--theme-text-secondary)] font-mono text-xs font-semibold">
                                        / {CURRENCY_SYMBOL} {dailyRevenueTarget.toLocaleString()}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span className="text-lg sm:text-xl font-mono font-bold tracking-tight text-[var(--theme-text-primary)]">
                                        {shiftTxCount} {t('pos.transactions') || 'Orders'}
                                    </span>
                                    <span className="text-[var(--theme-text-secondary)] font-mono text-xs font-semibold">
                                        / {dailyTxTarget} {t('posCommand.target')}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-col items-end">
                        <span className="text-[10px] text-[var(--theme-text-secondary)] font-bold uppercase tracking-wider mb-0.5 select-none">{t('posCommand.completion')}</span>
                        <span className="text-lg sm:text-xl font-bold font-mono text-[var(--theme-text-primary)]">
                            {progressPercent.toFixed(1)}%
                        </span>
                    </div>
                </div>

                {/* Progress bar — Apple Minimal Solid Style */}
                <div className="relative h-2 bg-[var(--theme-bg-subtle)] rounded-full mb-3 border border-[var(--theme-border)] overflow-hidden">
                    <div
                        className="h-full bg-[var(--theme-primary)] rounded-full transition-all duration-700 ease-out"
                        style={{ width: `${progressPercent}%` }}
                    />
                </div>

                {/* HUD modules */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {isCentralHQ ? (
                        [
                            { label: t('pos.cash'), display: `${CURRENCY_SYMBOL} ${getShiftSummary().cash.toLocaleString()}`, icon: Banknote, color: 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]' },
                            { label: t('pos.card'), display: `${CURRENCY_SYMBOL} ${getShiftSummary().card.toLocaleString()}`, icon: CreditCard, color: 'bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]' },
                            { label: t('pos.mobileMoney'), display: `${CURRENCY_SYMBOL} ${getShiftSummary().mobile.toLocaleString()}`, icon: Smartphone, color: 'bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]' },
                        ].map(({ label, display, icon: Icon, color }) => (
                            <div key={label} className={`${posCommandInsetClass} transition-colors hover:bg-[var(--theme-bg-card-hover)] flex items-center gap-2.5 p-2.5`}>
                                <div className={`w-8 h-8 rounded-lg ${color} flex items-center justify-center shrink-0`}>
                                    <Icon size={15} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[var(--theme-text-secondary)] text-[10px] uppercase font-bold tracking-wider select-none mb-0.5">{label}</p>
                                    <p className="text-sm font-mono font-bold tracking-tight text-[var(--theme-text-primary)] truncate">{display}</p>
                                </div>
                            </div>
                        ))
                    ) : (
                        [
                            { label: t('pos.transactions') || "Completed Orders", display: t('posCommand.processedCount', { count: shiftTxCount }), icon: CheckCircle2, color: 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]' },
                            { label: t('posCommand.speedAndPace'), display: t('posCommand.onSchedule'), icon: Zap, color: 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]' },
                            { label: t('posCommand.drawerProtocol'), display: t('posCommand.blindActive'), icon: Lock, color: 'bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]' },
                        ].map(({ label, display, icon: Icon, color }) => (
                            <div key={label} className={`${posCommandInsetClass} transition-colors hover:bg-[var(--theme-bg-card-hover)] flex items-center gap-2.5 p-2.5`}>
                                <div className={`w-8 h-8 rounded-lg ${color} flex items-center justify-center shrink-0`}>
                                    <Icon size={15} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[var(--theme-text-secondary)] text-[10px] uppercase font-bold tracking-wider select-none mb-0.5">{label}</p>
                                    <p className="text-sm font-bold tracking-tight text-[var(--theme-text-primary)] font-mono truncate">{display}</p>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
};
