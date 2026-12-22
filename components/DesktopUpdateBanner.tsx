import { useUpdateQueueGuard } from '../hooks/useUpdateQueueGuard';
import { useReleaseActivation } from '../hooks/useReleaseActivation';
import { isReleaseEligible } from '../utils/releaseEligibility';
import { getUpdateSafetySnapshot } from '../utils/updateSafety';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Clock, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { DesktopUpdateStatus } from '../types/electron';
import { useSafeUpdateGuard } from '../hooks/useSafeUpdateGuard';
import { markUserApprovedUpdate } from '../utils/updateSafety';
import { useLanguage } from '../contexts/LanguageContext';
import { getTerminalTelemetryState, subscribeSyncQueueTelemetry } from '../utils/terminalTelemetryState';

export const DesktopUpdateBanner: React.FC = () => {
    const { t } = useLanguage();
    useUpdateQueueGuard();
    const safety = useSafeUpdateGuard();
    const telemetry = useSyncExternalStore(
        subscribeSyncQueueTelemetry,
        getTerminalTelemetryState,
        getTerminalTelemetryState
    );
    const { authorize, failed } = useReleaseActivation();
    const [updateState, setUpdateState] = useState<DesktopUpdateStatus | null>(null);
    const eligible = isReleaseEligible(telemetry, updateState?.availableVersion);
    const [activationFailed, setActivationFailed] = useState(false);
    const [dismissed, setDismissed] = useState(false);
    const [queuedForIdle, setQueuedForIdle] = useState(false);
    const waitingWorkerRef = useRef<ServiceWorker | null>(null);
    const applyingRef = useRef(false);

    useEffect(() => {
        const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
        let unsubscribe: (() => void) | undefined;

        if (api?.getUpdateStatus && api?.onUpdateStatus) {
            api.getUpdateStatus()
                .then((state) => {
                    if (state?.status === 'downloaded') setUpdateState(state);
                })
                .catch(() => {});

            unsubscribe = api.onUpdateStatus((state) => {
                if (state.status === 'downloaded') {
                    setDismissed(false);
                    setUpdateState(state);
                } else if (state.status === 'up-to-date') {
                    setUpdateState(null);
                    setQueuedForIdle(false);
                }
            });
        }

        const onSwInstalled = async (waitingSw?: ServiceWorker | null) => {
            if (waitingSw) waitingWorkerRef.current = waitingSw;
            try {
                const response = await fetch(new URL('version.json', window.location.href), { cache: 'no-store' });
                if (!response.ok) return;
                const manifest: { version?: string } = await response.json();
                if (!manifest.version || !/^\d+\.\d+\.\d+$/.test(manifest.version)) return;
                setDismissed(false);
                setUpdateState({ status: 'downloaded', currentVersion: '', availableVersion: manifest.version });
            } catch { /* No claim of readiness without a verified manifest. */ }
        };

        const onCustomUpdateReady = () => {
            onSwInstalled(waitingWorkerRef.current);
        };

        let swReg: ServiceWorkerRegistration | undefined;
        const onUpdateFound = () => {
            const installing = swReg?.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
                if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                    onSwInstalled(swReg?.waiting || installing);
                }
            });
        };

        if (typeof window !== 'undefined') {
            window.addEventListener('siifmart:update-ready', onCustomUpdateReady);
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker
                    .getRegistration()
                    .then((reg) => {
                        if (!reg) return;
                        swReg = reg;
                        if (reg.waiting) onSwInstalled(reg.waiting);
                        reg.addEventListener('updatefound', onUpdateFound);
                    })
                    .catch(() => {});
            }
        }

        return () => {
            if (unsubscribe) unsubscribe();
            if (typeof window !== 'undefined') {
                window.removeEventListener('siifmart:update-ready', onCustomUpdateReady);
            }
            if (swReg) {
                swReg.removeEventListener('updatefound', onUpdateFound);
            }
        };
    }, []);

    const applyNow = useCallback(async () => {
        if (applyingRef.current || !getUpdateSafetySnapshot().safe || !eligible) return;
        applyingRef.current = true;
        setActivationFailed(false);
        setQueuedForIdle(false);
        try {
            if (!await authorize(updateState?.availableVersion)) { setActivationFailed(true); return; }
            markUserApprovedUpdate();
            if (window.electronAPI?.applyUpdate) {
                const result = await window.electronAPI.applyUpdate();
                if (!result?.applied) setActivationFailed(true);
            } else if (waitingWorkerRef.current) {
                waitingWorkerRef.current.postMessage({ type: 'SKIP_WAITING' });
            } else { window.location.reload(); }
        } catch { setActivationFailed(true); }
        finally { applyingRef.current = false; }
    }, [authorize, eligible, updateState?.availableVersion]);

    // Automatically activate queued update once active transactions and offline syncs finish.
    useEffect(() => {
        if (queuedForIdle && safety.safe && eligible && updateState?.status === 'downloaded') {
            applyNow();
        }
    }, [queuedForIdle, safety.safe, eligible, updateState?.status, applyNow]);

    if (!updateState || updateState.status !== 'downloaded' || dismissed || !eligible) {
        return null;
    }

    const readyLabel = t('common.updateReady') || 'Update ready';
    const restartLabel = t('common.updateRestartToApply') || 'Restart to apply';
    const applyIdleLabel = t('common.updateApplyWhenIdle') || 'Apply when done';
    const queuedLabel = t('common.updateQueuedForIdle') || 'Will update when safe';
    const pausedLabel = t('common.updatePausedActiveWork') || 'Waiting for active work & sync to finish';
    const dismissLabel = t('common.updateDismiss') || 'Dismiss update notification';

    return (
        <div
            role="status"
            aria-live="polite"
            className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom,0px))] sm:inset-x-auto sm:bottom-4 sm:right-4 z-50 sm:max-w-sm flex flex-col gap-2 px-4 py-3 rounded-2xl bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] shadow-lg text-xs text-[var(--theme-text-primary)]"
        >
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                    <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                            safety.safe
                                ? 'bg-[var(--theme-status-success)]'
                                : 'bg-[var(--theme-status-warning)]'
                        }`}
                    />
                    <span className="font-semibold truncate">
                        {readyLabel}
                        {updateState.availableVersion ? ` (${updateState.availableVersion})` : ''}
                    </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {safety.safe ? (
                        <button
                            type="button"
                            onClick={applyNow}
                            className="min-h-11 sm:min-h-9 px-3 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-primary-text)] font-medium hover:opacity-90 transition-opacity flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                        >
                            <RefreshCw size={12} aria-hidden="true" />
                            <span>{restartLabel}</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setQueuedForIdle((prev) => !prev)}
                            aria-pressed={queuedForIdle}
                            className={`min-h-11 sm:min-h-9 px-3 rounded-xl font-medium border transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
                                queuedForIdle
                                    ? 'bg-[var(--theme-accent-subtle)] text-[var(--theme-accent)] border-[var(--theme-border-accent)]'
                                    : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] border-[var(--theme-border)] hover:bg-[var(--theme-bg-card-hover)]'
                            }`}
                        >
                            {queuedForIdle ? <ShieldCheck size={13} aria-hidden="true" /> : <Clock size={13} aria-hidden="true" />}
                            <span>{queuedForIdle ? queuedLabel : applyIdleLabel}</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setDismissed(true)}
                        aria-label={dismissLabel}
                        className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 rounded-xl text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>
            </div>

            {(failed || activationFailed) && <p role="alert">{t('common.updateActivationFailed')}</p>}
            {!safety.safe && (
                <p className="text-[11px] leading-snug text-[var(--theme-text-secondary)]">
                    {pausedLabel}
                </p>
            )}
        </div>
    );
};
