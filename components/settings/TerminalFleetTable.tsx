import React from 'react';
import {
    Monitor, Smartphone, AlertTriangle, CheckCircle2, ShieldOff, ChevronLeft, ChevronRight
} from 'lucide-react';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import type { Site } from '../../types';
import type { ReleasePolicyRecord, TerminalRecord } from '../../services/terminal-telemetry.service';
import { isVersionSupported, type ReleaseChannel, type TerminalStatus } from '../../utils/terminalIdentity';
import { RELEASE_CONTROL_PAGE_SIZE } from '../../hooks/useReleaseControl';

interface TerminalFleetTableProps {
    terminals: TerminalRecord[];
    policies: ReleasePolicyRecord[];
    sites: Site[];
    selectedSiteId: string;
    onSelectSiteId: (siteId: string) => void;
    page: number;
    onPageChange: (nextPage: number) => void;
    isLoading: boolean;
    isUpdating: boolean;
    onChangeChannel: (terminalId: string, channel: ReleaseChannel) => Promise<void>;
    onChangeStatus: (terminalId: string, status: TerminalStatus) => Promise<void>;
}

const CHANNELS: ReleaseChannel[] = ['internal', 'pilot', 'canary', 'stable'];
const STATUSES: TerminalStatus[] = ['active', 'draining', 'revoked'];

export const TerminalFleetTable: React.FC<TerminalFleetTableProps> = ({
    terminals,
    policies,
    sites,
    selectedSiteId,
    onSelectSiteId,
    page,
    onPageChange,
    isLoading,
    isUpdating,
    onChangeChannel,
    onChangeStatus
}) => {
    const policyByChannel = new Map(policies.map(policy => [policy.releaseChannel, policy]));
    const siteNameById = new Map(sites.map(site => [site.id, site.name]));

    const formatTimestamp = (iso: string | null) => {
        if (!iso) return 'Never';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    };

    const getPlatformIcon = (platform: TerminalRecord['platform']) => {
        if (platform === 'android' || platform === 'ios') {
            return <Smartphone size={14} className="text-[var(--theme-accent)] shrink-0" />;
        }
        return <Monitor size={14} className="text-[var(--theme-accent)] shrink-0" />;
    };

    return (
        <section className={dashboardPanelClass} aria-label="Registered terminal fleet">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                    <h3 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                        Terminal Fleet &amp; Sync Telemetry
                    </h3>
                    <p className="text-xs text-[var(--theme-text-secondary)]">
                        Device versions, compatibility status, offline queues, release ring assignment, and access recovery.
                    </p>
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
                    <span className="sr-only">Filter by site</span>
                    <select
                        aria-label="Filter terminals by site"
                        value={selectedSiteId}
                        onChange={e => onSelectSiteId(e.target.value)}
                        className="min-h-9 px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] text-xs text-[var(--theme-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                    >
                        <option value="">All country sites</option>
                        {sites.map(site => (
                            <option key={site.id} value={site.id}>
                                {site.name}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            {isLoading ? (
                <div className="py-10 text-center text-xs text-[var(--theme-text-secondary)]">
                    Loading registered terminals...
                </div>
            ) : terminals.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--theme-text-secondary)]">
                    No terminals have reported a heartbeat in this scope yet.
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="border-b border-[var(--theme-border)] text-[11px] uppercase tracking-wider text-[var(--theme-text-secondary)]">
                                <th className="py-2.5 pr-3 font-semibold">Terminal</th>
                                <th className="py-2.5 px-3 font-semibold">Site</th>
                                <th className="py-2.5 px-3 font-semibold">Version / Schema</th>
                                <th className="py-2.5 px-3 font-semibold">Release Ring</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Pending</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Errors</th>
                                <th className="py-2.5 px-3 font-semibold">Heartbeat</th>
                                <th className="py-2.5 pl-3 font-semibold">Access Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--theme-border)]">
                            {terminals.map(term => {
                                const policy = policyByChannel.get(term.releaseChannel);
                                const compatible = policy
                                    ? isVersionSupported(term.appVersion, policy.minSupportedVersion)
                                    : true;
                                return (
                                    <tr key={term.id} className="align-top hover:bg-[var(--theme-bg-subtle)]/50 transition-colors">
                                        <td className="py-3 pr-3">
                                            <div className="flex items-center gap-2">
                                                {getPlatformIcon(term.platform)}
                                                <div className="min-w-0">
                                                    <div className="font-medium text-[var(--theme-text-primary)] truncate max-w-[190px]">
                                                        {term.deviceLabel || term.platform}
                                                    </div>
                                                    <div className="text-[11px] font-mono text-[var(--theme-text-muted)] truncate max-w-[190px]">
                                                        {term.terminalKey}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-3 px-3 text-[var(--theme-text-secondary)]">
                                            {siteNameById.get(term.siteId) || term.siteId.slice(0, 8)}
                                        </td>
                                        <td className="py-3 px-3">
                                            <div className="flex items-center gap-1.5 tabular-nums">
                                                <span className="font-mono text-[var(--theme-text-primary)]">
                                                    v{term.appVersion}
                                                </span>
                                                <span className="text-[10px] text-[var(--theme-text-muted)]">
                                                    (s{term.schemaVersion})
                                                </span>
                                                {compatible ? (
                                                    <CheckCircle2 size={13} className="text-emerald-500 shrink-0" aria-label="Compatible version" />
                                                ) : (
                                                    <AlertTriangle size={13} className="text-amber-500 shrink-0" aria-label="Below minimum supported version" />
                                                )}
                                            </div>
                                            {!compatible && policy && (
                                                <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                                                    Min v{policy.minSupportedVersion}
                                                </p>
                                            )}
                                        </td>
                                        <td className="py-3 px-3">
                                            <select
                                                aria-label={`Release ring for ${term.terminalKey}`}
                                                disabled={isUpdating}
                                                value={term.releaseChannel}
                                                onChange={e => void onChangeChannel(term.id, e.target.value as ReleaseChannel)}
                                                className="min-h-8 px-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-card)] text-xs text-[var(--theme-text-primary)]"
                                            >
                                                {CHANNELS.map(ch => (
                                                    <option key={ch} value={ch}>
                                                        {ch}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="py-3 px-3 text-right tabular-nums font-medium text-[var(--theme-text-primary)]">
                                            {term.pendingSyncCount}
                                        </td>
                                        <td className="py-3 px-3 text-right tabular-nums">
                                            <span className={term.failedSyncCount > 0 ? 'font-semibold text-red-500' : 'text-[var(--theme-text-secondary)]'}>
                                                {term.failedSyncCount}
                                            </span>
                                            {term.lastSyncError && (
                                                <p className="text-[10px] text-red-500 max-w-[160px] truncate ml-auto mt-0.5" title={term.lastSyncError}>
                                                    {term.lastSyncError}
                                                </p>
                                            )}
                                        </td>
                                        <td className="py-3 px-3 text-[var(--theme-text-secondary)] whitespace-nowrap">
                                            <div>{formatTimestamp(term.lastHeartbeatAt)}</div>
                                            {term.lastSyncedAt && (
                                                <div className="text-[10px] text-[var(--theme-text-muted)]">
                                                    Sync: {formatTimestamp(term.lastSyncedAt)}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3 pl-3">
                                            <div className="flex items-center gap-1.5">
                                                {term.status === 'revoked' && (
                                                    <ShieldOff size={13} className="text-red-500 shrink-0" />
                                                )}
                                                <select
                                                    aria-label={`Status for ${term.terminalKey}`}
                                                    disabled={isUpdating}
                                                    value={term.status}
                                                    onChange={e => void onChangeStatus(term.id, e.target.value as TerminalStatus)}
                                                    className={`min-h-8 px-2 rounded-lg border text-xs font-medium ${
                                                        term.status === 'revoked'
                                                            ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300'
                                                            : term.status === 'draining'
                                                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                                                : 'border-[var(--theme-border)] bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]'
                                                    }`}
                                                >
                                                    {STATUSES.map(status => (
                                                        <option key={status} value={status}>
                                                            {status}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            <div className="flex items-center justify-between pt-3 mt-3 border-t border-[var(--theme-border)] text-xs text-[var(--theme-text-secondary)]">
                <span>Page {page + 1}</span>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        disabled={page === 0 || isLoading}
                        onClick={() => onPageChange(Math.max(0, page - 1))}
                        className="min-h-8 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card)] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                        <ChevronLeft size={14} /> Previous
                    </button>
                    <button
                        type="button"
                        disabled={terminals.length < RELEASE_CONTROL_PAGE_SIZE || isLoading}
                        onClick={() => onPageChange(page + 1)}
                        className="min-h-8 px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card)] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                        Next <ChevronRight size={14} />
                    </button>
                </div>
            </div>
        </section>
    );
};
