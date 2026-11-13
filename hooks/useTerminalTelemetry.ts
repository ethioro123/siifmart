import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { APP_VERSION } from '../lib/app-version';
import { terminalTelemetryService } from '../services/terminal-telemetry.service';
import { isVersionSupported } from '../utils/terminalIdentity';
import {
    getTerminalTelemetryState,
    setTerminalServerSnapshot,
    subscribeSyncQueueTelemetry
} from '../utils/terminalTelemetryState';

const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;

export function useTerminalTelemetry() {
    const { user } = useStore();
    const { activeSite } = useData();
    const state = useSyncExternalStore(
        subscribeSyncQueueTelemetry,
        getTerminalTelemetryState,
        getTerminalTelemetryState
    );
    const lastReportSignatureRef = useRef<string>('');
    const inFlightRef = useRef<boolean>(false);

    const activeSiteId = activeSite?.id;
    const actorId = user?.id;
    const { pendingCount, failedCount, lastSyncError, lastSyncedAtIso } = state.queue;

    useEffect(() => {
        setTerminalServerSnapshot(null, null);
        if (!actorId || !activeSiteId) return;

        let cancelled = false;

        const sendHeartbeat = async (force: boolean) => {
            if (cancelled || inFlightRef.current) return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;

            const signature = `${activeSiteId}:${actorId}:${pendingCount}:${failedCount}:${lastSyncError || ''}`;
            if (!force && signature === lastReportSignatureRef.current) return;

            inFlightRef.current = true;
            try {
                const res = await terminalTelemetryService.reportHeartbeat({
                    siteId: activeSiteId,
                    pendingSyncCount: pendingCount,
                    failedSyncCount: failedCount,
                    lastSyncError,
                    lastSyncedAt: lastSyncedAtIso
                });
                if (!cancelled && (res.terminal || res.policy)) {
                    lastReportSignatureRef.current = signature;
                    setTerminalServerSnapshot(res.terminal, res.policy);
                }
            } finally {
                inFlightRef.current = false;
            }
        };

        const initialTimer = window.setTimeout(() => {
            void sendHeartbeat(true);
        }, 1500);

        const intervalId = window.setInterval(() => {
            void sendHeartbeat(true);
        }, HEARTBEAT_INTERVAL_MS);

        const handleOnline = () => {
            void sendHeartbeat(true);
        };
        window.addEventListener('online', handleOnline);

        return () => {
            cancelled = true;
            setTerminalServerSnapshot(null, null);
            window.clearTimeout(initialTimer);
            window.clearInterval(intervalId);
            window.removeEventListener('online', handleOnline);
        };
    }, [actorId, activeSiteId, pendingCount, failedCount, lastSyncError, lastSyncedAtIso]);

    const policy = state.policy;
    const terminal = state.terminal;
    const isRevoked = terminal?.status === 'revoked';
    const isDraining = terminal?.status === 'draining';
    const isUnsupportedVersion = Boolean(policy && !isVersionSupported(APP_VERSION, policy.minSupportedVersion));
    const isRolloutPaused = Boolean(policy?.rolloutPaused);

    return {
        terminal,
        policy,
        queue: state.queue,
        isRevoked,
        isDraining,
        isUnsupportedVersion,
        isRolloutPaused
    };
}
