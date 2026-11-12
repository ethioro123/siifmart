import type { ReleasePolicyRecord, TerminalRecord } from '../services/terminal-telemetry.service';

export interface SyncQueueTelemetry {
    pendingCount: number;
    failedCount: number;
    lastSyncError: string | null;
    lastSyncedAtIso: string | null;
}

export interface TerminalTelemetryState {
    queue: SyncQueueTelemetry;
    terminal: TerminalRecord | null;
    policy: ReleasePolicyRecord | null;
}

let currentState: TerminalTelemetryState = {
    queue: {
        pendingCount: 0,
        failedCount: 0,
        lastSyncError: null,
        lastSyncedAtIso: null
    },
    terminal: null,
    policy: null
};

const listeners = new Set<() => void>();

export function getSyncQueueTelemetry(): SyncQueueTelemetry {
    return currentState.queue;
}

export function getTerminalTelemetryState(): TerminalTelemetryState {
    return currentState;
}

export function recordSyncQueueTelemetry(patch: Partial<SyncQueueTelemetry>): void {
    const prev = currentState.queue;
    const next: SyncQueueTelemetry = {
        pendingCount: patch.pendingCount ?? prev.pendingCount,
        failedCount: patch.failedCount ?? prev.failedCount,
        lastSyncError: patch.lastSyncError !== undefined ? patch.lastSyncError : prev.lastSyncError,
        lastSyncedAtIso: patch.lastSyncedAtIso !== undefined ? patch.lastSyncedAtIso : prev.lastSyncedAtIso
    };
    if (
        next.pendingCount === prev.pendingCount &&
        next.failedCount === prev.failedCount &&
        next.lastSyncError === prev.lastSyncError &&
        next.lastSyncedAtIso === prev.lastSyncedAtIso
    ) {
        return;
    }
    currentState = { ...currentState, queue: next };
    listeners.forEach(listener => listener());
}

export function setTerminalServerSnapshot(
    terminal: TerminalRecord | null,
    policy: ReleasePolicyRecord | null
): void {
    currentState = {
        ...currentState,
        terminal,
        policy
    };
    listeners.forEach(listener => listener());
}

export function subscribeSyncQueueTelemetry(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
