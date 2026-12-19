import React, { useEffect, useMemo, useState } from 'react';
import {
    Activity, AlertOctagon, RefreshCw, PauseCircle, PlayCircle, Save, ShieldCheck, Layers
} from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { useStore } from '../../contexts/CentralStore';
import { useReleaseControl } from '../../hooks/useReleaseControl';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { TerminalFleetTable } from './TerminalFleetTable';
import { isVersionSupported, type ReleaseChannel, type TerminalStatus } from '../../utils/terminalIdentity';
import type { ReleaseFeatureFlags } from '../../services/terminal-telemetry.service';

const CHANNELS: ReleaseChannel[] = ['internal', 'pilot', 'canary', 'stable'];

export const ReleaseControlPanel: React.FC = () => {
    const { sites, effectiveCountry } = useData();
    const { showToast } = useStore();
    const activeCountry: 'ET' | 'KE' = effectiveCountry === 'KE' ? 'KE' : 'ET';

    const [selectedSiteId, setSelectedSiteId] = useState<string>('');
    const [page, setPage] = useState<number>(0);
    const [selectedChannel, setSelectedChannel] = useState<ReleaseChannel>('stable');

    const {
        policies,
        terminals,
        isLoadingPolicies,
        isLoadingTerminals,
        refetchAll,
        updatePolicy,
        isUpdatingPolicy,
        updateTerminal,
        isUpdatingTerminal
    } = useReleaseControl({
        countryCode: activeCountry,
        siteId: selectedSiteId || undefined,
        page
    });

    const countrySites = useMemo(
        () => sites.filter(s => (s.country || 'ET').toUpperCase() === activeCountry),
        [sites, activeCountry]
    );

    const activePolicy = useMemo(
        () => policies.find(p => p.releaseChannel === selectedChannel) || null,
        [policies, selectedChannel]
    );

    const [targetVersion, setTargetVersion] = useState('3.6.4');
    const [minSupportedVersion, setMinSupportedVersion] = useState('3.6.0');
    const [maxSyncErrorRate, setMaxSyncErrorRate] = useState('5');
    const [rolloutPaused, setRolloutPaused] = useState(false);
    const [pauseReason, setPauseReason] = useState('');
    const [featureFlags, setFeatureFlags] = useState<ReleaseFeatureFlags>({
        offlineQueueSync: true,
        safeUpdateBoundary: true,
        strictTerminalTelemetry: true
    });

    useEffect(() => {
        if (!activePolicy) return;
        setTargetVersion(activePolicy.targetVersion);
        setMinSupportedVersion(activePolicy.minSupportedVersion);
        setMaxSyncErrorRate(String(activePolicy.maxSyncErrorRate));
        setRolloutPaused(activePolicy.rolloutPaused);
        setPauseReason(activePolicy.pauseReason || '');
        setFeatureFlags(activePolicy.featureFlags);
    // Sync editor state only when switching channels or loading a new server policy revision
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedChannel, activePolicy?.id, activePolicy?.updatedAt]);

    useEffect(() => {
        setSelectedSiteId('');
        setPage(0);
    }, [activeCountry]);

    const policyByChannel = useMemo(
        () => new Map(policies.map(p => [p.releaseChannel, p])),
        [policies]
    );

    const metrics = useMemo(() => {
        const now = Date.now();
        const onlineThresholdMs = 15 * 60 * 1000;
        let onlineCount = 0;
        let incompatibleCount = 0;
        let pendingSyncTotal = 0;
        let failedTerminalCount = 0;

        for (const term of terminals) {
            const hb = Date.parse(term.lastHeartbeatAt);
            if (!Number.isNaN(hb) && now - hb <= onlineThresholdMs && term.status === 'active') {
                onlineCount++;
            }
            const pol = policyByChannel.get(term.releaseChannel);
            if (pol && !isVersionSupported(term.appVersion, pol.minSupportedVersion)) {
                incompatibleCount++;
            }
            pendingSyncTotal += term.pendingSyncCount;
            if (term.failedSyncCount > 0) {
                failedTerminalCount++;
            }
        }

        const fleetErrorRate = terminals.length > 0 ? Math.round((failedTerminalCount / terminals.length) * 1000) / 10 : 0;
        const stopThreshold = activePolicy?.maxSyncErrorRate ?? 5;
        return {
            onlineCount,
            incompatibleCount,
            pendingSyncTotal,
            fleetErrorRate,
            stopTriggered: fleetErrorRate > stopThreshold
        };
    }, [terminals, policyByChannel, activePolicy]);

    const handleSavePolicy = async (event: React.FormEvent) => {
        event.preventDefault();
        try {
            await updatePolicy({
                releaseChannel: selectedChannel,
                targetVersion,
                minSupportedVersion,
                rolloutPaused,
                pauseReason,
                maxSyncErrorRate: Number.parseFloat(maxSyncErrorRate) || 5,
                featureFlags
            });
            showToast(`Saved ${activeCountry} ${selectedChannel} release policy`, 'success');
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Unable to save release policy';
            showToast(msg, 'error');
        }
    };

    const handleTerminalChannelChange = async (terminalId: string, releaseChannel: ReleaseChannel) => {
        try {
            await updateTerminal({ terminalId, releaseChannel });
            showToast(`Terminal assigned to ${releaseChannel} ring`, 'success');
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Failed to update terminal ring';
            showToast(msg, 'error');
        }
    };

    const handleTerminalStatusChange = async (terminalId: string, status: TerminalStatus) => {
        try {
            await updateTerminal({ terminalId, status });
            showToast(`Terminal marked ${status}`, status === 'revoked' ? 'warning' : 'success');
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Failed to update terminal status';
            showToast(msg, 'error');
        }
    };

    return (
        <div className="space-y-5">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold text-[var(--theme-text-primary)]">
                        Release &amp; Terminal Control ({activeCountry})
                    </h2>
                    <p className="text-xs text-[var(--theme-text-secondary)]">
                        Manage staged rollout rings, minimum supported versions, stop-condition thresholds, feature flags, and terminal access.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void refetchAll()}
                    disabled={isLoadingPolicies || isLoadingTerminals}
                    className="min-h-10 px-3.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)] text-xs font-semibold text-[var(--theme-text-primary)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                    <RefreshCw size={14} className={isLoadingPolicies || isLoadingTerminals ? 'animate-spin' : ''} />
                    Refresh Telemetry
                </button>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                <div className={dashboardPanelClass}>
                    <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
                        <span>Active Fleet (15m)</span>
                        <Activity size={15} className="text-emerald-500" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--theme-text-primary)]">
                        {metrics.onlineCount} <span className="text-xs font-normal text-[var(--theme-text-muted)]">/ {terminals.length}</span>
                    </p>
                </div>

                <div className={dashboardPanelClass}>
                    <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
                        <span>Incompatible Versions</span>
                        <AlertOctagon size={15} className={metrics.incompatibleCount > 0 ? 'text-amber-500' : 'text-emerald-500'} />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--theme-text-primary)]">
                        {metrics.incompatibleCount}
                    </p>
                </div>

                <div className={dashboardPanelClass}>
                    <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
                        <span>Queued Offline Syncs</span>
                        <Layers size={15} className="text-[var(--theme-accent)]" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--theme-text-primary)]">
                        {metrics.pendingSyncTotal}
                    </p>
                </div>

                <div className={dashboardPanelClass}>
                    <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
                        <span>Sync Failure Rate</span>
                        <ShieldCheck size={15} className={metrics.stopTriggered ? 'text-red-500' : 'text-emerald-500'} />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--theme-text-primary)]">
                        {metrics.fleetErrorRate}%
                    </p>
                    <p className={`text-[11px] mt-0.5 ${metrics.stopTriggered ? 'text-red-500 font-semibold' : 'text-[var(--theme-text-muted)]'}`}>
                        {metrics.stopTriggered
                            ? `Exceeds ${activePolicy?.maxSyncErrorRate ?? 5}% stop threshold`
                            : `Within ${activePolicy?.maxSyncErrorRate ?? 5}% threshold`}
                    </p>
                </div>
            </div>

            <section className={dashboardPanelClass} aria-label="Release channel policy">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                            Release Channel Policy
                        </h3>
                        <p className="text-xs text-[var(--theme-text-secondary)]">
                            Configure target builds, minimum compatibility floors, emergency pause switches, and remote flags per ring.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {CHANNELS.map(ch => {
                            const pol = policyByChannel.get(ch);
                            const isSelected = selectedChannel === ch;
                            return (
                                <button
                                    key={ch}
                                    type="button"
                                    onClick={() => setSelectedChannel(ch)}
                                    className={`min-h-8 px-3 rounded-lg text-xs font-semibold capitalize border cursor-pointer transition-colors ${
                                        isSelected
                                            ? 'bg-[var(--theme-accent)]/15 border-[var(--theme-accent)]/40 text-[var(--theme-accent)]'
                                            : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                                    }`}
                                >
                                    {ch}
                                    {pol?.rolloutPaused ? ' (Paused)' : ''}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <form onSubmit={e => void handleSavePolicy(e)} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                        <label className="block space-y-1 text-xs">
                            <span className="font-medium text-[var(--theme-text-secondary)]">Target Version</span>
                            <input
                                type="text"
                                value={targetVersion}
                                onChange={e => setTargetVersion(e.target.value)}
                                className="w-full min-h-10 px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] font-mono text-xs"
                                required
                            />
                        </label>
                        <label className="block space-y-1 text-xs">
                            <span className="font-medium text-[var(--theme-text-secondary)]">Min Supported Version</span>
                            <input
                                type="text"
                                value={minSupportedVersion}
                                onChange={e => setMinSupportedVersion(e.target.value)}
                                className="w-full min-h-10 px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] font-mono text-xs"
                                required
                            />
                        </label>
                        <label className="block space-y-1 text-xs">
                            <span className="font-medium text-[var(--theme-text-secondary)]">Stop Condition Error Rate (%)</span>
                            <input
                                type="number"
                                step="0.5"
                                min="0"
                                max="100"
                                value={maxSyncErrorRate}
                                onChange={e => setMaxSyncErrorRate(e.target.value)}
                                className="w-full min-h-10 px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] font-mono text-xs"
                                required
                            />
                        </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
                        <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[var(--theme-text-primary)]">
                                    Rollout State ({selectedChannel})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setRolloutPaused(prev => !prev)}
                                    className={`min-h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                                        rolloutPaused
                                            ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300'
                                            : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                >
                                    {rolloutPaused ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                                    {rolloutPaused ? 'Rollout Paused' : 'Rollout Active'}
                                </button>
                            </div>
                            <input
                                type="text"
                                value={pauseReason}
                                onChange={e => setPauseReason(e.target.value)}
                                placeholder="Operational note or pause reason (optional)"
                                className="w-full min-h-9 px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-card)] text-xs text-[var(--theme-text-primary)]"
                            />
                        </div>

                        <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] p-3.5 space-y-2">
                            <span className="block text-xs font-semibold text-[var(--theme-text-primary)]">
                                Feature Flags ({selectedChannel})
                            </span>
                            {(
                                [
                                    ['offlineQueueSync', 'Offline queue synchronization'],
                                    ['safeUpdateBoundary', 'Transaction-safe update boundary'],
                                    ['strictTerminalTelemetry', 'Terminal heartbeat telemetry']
                                ] as const
                            ).map(([flagKey, label]) => (
                                <label key={flagKey} className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)] cursor-pointer">
                                    <span>{label}</span>
                                    <input
                                        type="checkbox"
                                        checked={featureFlags[flagKey]}
                                        onChange={e =>
                                            setFeatureFlags(prev => ({ ...prev, [flagKey]: e.target.checked }))
                                        }
                                        className="h-4 w-4 accent-[var(--theme-accent)]"
                                    />
                                </label>
                            ))}
                        </div>
                    </div>

                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={isUpdatingPolicy}
                            className="min-h-10 px-4 rounded-xl bg-[var(--theme-accent)] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer hover:opacity-95 disabled:opacity-50"
                        >
                            <Save size={14} />
                            {isUpdatingPolicy ? 'Saving...' : `Save ${selectedChannel} policy`}
                        </button>
                    </div>
                </form>
            </section>

            <TerminalFleetTable
                terminals={terminals}
                policies={policies}
                sites={countrySites}
                selectedSiteId={selectedSiteId}
                onSelectSiteId={siteId => {
                    setSelectedSiteId(siteId);
                    setPage(0);
                }}
                page={page}
                onPageChange={setPage}
                isLoading={isLoadingTerminals}
                isUpdating={isUpdatingTerminal}
                onChangeChannel={handleTerminalChannelChange}
                onChangeStatus={handleTerminalStatusChange}
            />
        </div>
    );
};
