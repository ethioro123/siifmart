import { posCommandSurfaceClass } from '../presentation';
import React, { useState, useEffect } from 'react';
import { useData } from '../../../contexts/DataContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { posOverridesService, OverrideVelocityStats } from '../../../services/pos-overrides.service';
import { realtimeService } from '../../../services/realtime.service';
import type { SupervisoryOverrideRecord } from '../../../types/pos-zero-trust';
import { OVERRIDE_REASON_LABELS } from '../../../types/pos-zero-trust';
import { ShieldAlert, ShieldCheck, AlertTriangle, CheckCircle2, Trash2, RefreshCcw, KeyRound, Tag } from 'lucide-react';

export const OverrideVelocityWidget: React.FC = () => {
    const { t } = useLanguage();
    const { activeSite } = useData();
    const [stats, setStats] = useState<OverrideVelocityStats | null>(null);
    const [recentOverrides, setRecentOverrides] = useState<SupervisoryOverrideRecord[]>([]);

    const loadData = async () => {
        const velocity = await posOverridesService.computeVelocityStats(activeSite?.id || 'All', 150);
        setStats(velocity);
        const list = await posOverridesService.getRecentOverrides(activeSite?.id || 'All', 5);
        setRecentOverrides(list);
    };

    useEffect(() => {
        loadData();
        const sub = realtimeService.subscribeToSupervisoryOverrides(() => {
            loadData();
        }, activeSite?.id);
        return () => sub.unsubscribe();
    }, [activeSite?.id]);

    if (!stats) return null;

    return (
        <div className={`${posCommandSurfaceClass} space-y-3 isolate`}>
            {/* Compact Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--theme-border)] pb-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                        stats.isExcessive
                            ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]'
                            : 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                    }`}>
                        {stats.isExcessive ? <ShieldAlert size={16} /> : <ShieldCheck size={16} />}
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">
                                {t('posCommand.overrideVelocityTitle')}
                            </h3>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold  ${
                                stats.isExcessive
                                    ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)]'
                                    : 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border border-[var(--theme-status-success-border)]'
                            }`}>
                                {stats.isExcessive ? (
                                    <>
                                        <AlertTriangle className="w-2.5 h-2.5 text-[var(--theme-status-danger-text)] shrink-0" />
                                        <span>{t('posCommand.highShrinkageAlert')}</span>
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle2 className="w-2.5 h-2.5 text-[var(--theme-status-success-text)] shrink-0" />
                                        <span>{t('posCommand.controlledVelocity')}</span>
                                    </>
                                )}
                            </span>
                        </div>
                        <p className="text-xs text-[var(--theme-text-secondary)] truncate">
                            {t('posCommand.complianceThreshold')}
                        </p>
                    </div>
                </div>

                <div className="text-right shrink-0">
                    <span className="text-xs text-[var(--theme-text-secondary)] font-medium block">{t('posCommand.todayOverrideVelocity')}</span>
                    <p className={`text-lg font-semibold tracking-tight tabular-nums ${
                        stats.isExcessive ? 'text-[var(--theme-status-danger-text)]' : 'text-[var(--theme-text-primary)]'
                    }`}>
                        {stats.overrideVelocityRate.toFixed(1)}%
                    </p>
                </div>
            </div>

            {/* Compact 2x2 / 4-Col Metrics Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-2.5">
                <div className="p-2.5 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] flex items-center justify-center shrink-0">
                        <Trash2 size={13} />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs text-[var(--theme-text-muted)] font-medium block truncate">{t('posCommand.voidsAndClears')}</span>
                        <p className="text-sm sm:text-base font-semibold text-[var(--theme-text-primary)] leading-tight tabular-nums">{stats.voidCount}</p>
                    </div>
                </div>

                <div className="p-2.5 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] flex items-center justify-center shrink-0">
                        <RefreshCcw size={13} />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs text-[var(--theme-text-muted)] font-medium block truncate">{t('posCommand.refundsAndReturns')}</span>
                        <p className="text-sm sm:text-base font-semibold text-[var(--theme-text-primary)] leading-tight tabular-nums">{stats.refundCount}</p>
                    </div>
                </div>

                <div className="p-2.5 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                        <KeyRound size={13} />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs text-[var(--theme-text-muted)] font-medium block truncate">{t('posCommand.drawerKicks')}</span>
                        <p className="text-sm sm:text-base font-semibold text-[var(--theme-text-primary)] leading-tight tabular-nums">{stats.drawerKickCount}</p>
                    </div>
                </div>

                <div className="p-2.5 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                        <Tag size={13} />
                    </div>
                    <div className="min-w-0">
                        <span className="text-xs text-[var(--theme-text-muted)] font-medium block truncate">{t('posCommand.priceChanges')}</span>
                        <p className="text-sm sm:text-base font-semibold text-[var(--theme-text-primary)] leading-tight tabular-nums">{stats.priceOverrideCount}</p>
                    </div>
                </div>
            </div>

            {/* Compact Recent Overrides Audit Strip */}
            <div className="space-y-1.5">
                <span className="text-xs text-[var(--theme-text-muted)] font-semibold block px-1">
                    {t('posCommand.recentOverrides')}
                </span>
                <div className="divide-y divide-[var(--theme-border)]">
                    {recentOverrides.length === 0 ? (
                        <div className="p-3 text-center text-xs text-[var(--theme-text-muted)] font-sans">
                            {t('posCommand.noOverridesLogged')}
                        </div>
                    ) : (
                        recentOverrides.map((ov) => (
                            <div key={ov.id} className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs hover:bg-[var(--theme-bg-card-hover)] transition-colors">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--theme-bg-subtle)] text-xs font-medium text-[var(--theme-text-secondary)]">
                                        {ov.override_type.replace(/_/g, ' ')}
                                    </span>
                                    <span className="font-sans font-semibold text-xs text-[var(--theme-text-primary)]">
                                        {t('posCommand.cashierPrefix')} {ov.cashier_name}
                                    </span>
                                    <span className="text-[var(--theme-text-muted)] hidden sm:inline">|</span>
                                    <span className="text-[var(--theme-text-secondary)] font-sans text-xs">
                                        {t('posCommand.reasonPrefix')} {OVERRIDE_REASON_LABELS[ov.reason_code] || ov.reason_code}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between sm:justify-end gap-2 text-right pt-1 sm:pt-0 border-t sm:border-t-0 border-[var(--theme-border-subtle)]">
                                    <span className="text-[var(--theme-text-primary)] font-sans font-semibold text-xs">
                                        {t('posCommand.authPrefix')} {ov.supervisor_name} ({ov.supervisor_role})
                                    </span>
                                    <span className="text-[var(--theme-text-muted)] text-xs">
                                        {new Date(ov.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
};
