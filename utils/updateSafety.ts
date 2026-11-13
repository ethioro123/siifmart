/**
 * Transaction-Aware Update Guard Registry
 * Tracks active in-flight operations and uncommitted work so PWA/Electron updates
 * wait for safe transaction boundaries instead of interrupting cashiers or receivers.
 */

export interface TransactionLock {
    id: string;
    reason: string;
    acquiredAt: number;
}

export interface UpdateSafetySnapshot {
    safe: boolean;
    activeLocks: TransactionLock[];
    pendingSyncCount: number;
    reasons: string[];
}

const USER_APPROVED_UPDATE_KEY = 'siifmart:user-approved-update-at';
const APPROVAL_WINDOW_MS = 120_000;

const locks = new Map<string, TransactionLock>();
const listeners = new Set<() => void>();
let pendingSyncCount = 0;
let cachedSnapshot: UpdateSafetySnapshot = {
    safe: true,
    activeLocks: [],
    pendingSyncCount: 0,
    reasons: [],
};
let inMemoryApprovalAt = 0;

function rebuildSnapshot(): void {
    const activeLocks = Array.from(locks.values());
    const reasons = activeLocks.map((lock) => lock.reason);
    if (pendingSyncCount > 0) {
        reasons.push(
            pendingSyncCount === 1
                ? '1 local transaction awaiting server sync'
                : `${pendingSyncCount} local transactions awaiting server sync`
        );
    }
    cachedSnapshot = {
        safe: activeLocks.length === 0 && pendingSyncCount === 0,
        activeLocks,
        pendingSyncCount,
        reasons,
    };
}

function notify(): void {
    rebuildSnapshot();
    listeners.forEach((listener) => listener());
}

/** Acquire or update a named active-transaction lock that blocks background restarts. */
export function acquireTransactionLock(id: string, reason: string): void {
    const existing = locks.get(id);
    if (existing && existing.reason === reason) return;
    locks.set(id, { id, reason, acquiredAt: existing?.acquiredAt ?? Date.now() });
    notify();
}

/** Release a named active-transaction lock once the operation commits or closes cleanly. */
export function releaseTransactionLock(id: string): void {
    if (!locks.has(id)) return;
    locks.delete(id);
    notify();
}

/** Update the count of locally queued transactions waiting for server synchronization. */
export function setPendingSyncOperationCount(count: number): void {
    const normalized = Math.max(0, Math.trunc(count));
    if (normalized === pendingSyncCount) return;
    pendingSyncCount = normalized;
    notify();
}

/** Return an immutable snapshot compatible with React useSyncExternalStore. */
export function getUpdateSafetySnapshot(): UpdateSafetySnapshot {
    return cachedSnapshot;
}

/** Subscribe to changes in transaction locks or pending sync counts. */
export function subscribeUpdateSafety(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** Mark that an update reload was explicitly authorized at a safe transaction boundary. */
export function markUserApprovedUpdate(): void {
    const now = Date.now();
    inMemoryApprovalAt = now;
    try {
        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(USER_APPROVED_UPDATE_KEY, String(now));
        }
    } catch {
        // Fallback to inMemoryApprovalAt when storage is unavailable
    }
}

/** Consume and verify whether a reload was recently authorized at a safe boundary. */
export function consumeUserApprovedUpdate(): boolean {
    const now = Date.now();
    let approvedAt = inMemoryApprovalAt;
    try {
        if (typeof sessionStorage !== 'undefined') {
            const stored = Number(sessionStorage.getItem(USER_APPROVED_UPDATE_KEY) || 0);
            if (stored > approvedAt) approvedAt = stored;
            sessionStorage.removeItem(USER_APPROVED_UPDATE_KEY);
        }
    } catch {
        // Use in-memory value
    }
    inMemoryApprovalAt = 0;
    return approvedAt > 0 && now - approvedAt <= APPROVAL_WINDOW_MS;
}

/** Clear all locks and counters; intended for automated tests only. */
export function resetUpdateSafetyForTests(): void {
    locks.clear();
    pendingSyncCount = 0;
    inMemoryApprovalAt = 0;
    try {
        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.removeItem(USER_APPROVED_UPDATE_KEY);
        }
    } catch {
        // Ignore
    }
    notify();
}

// Main-process activation can read current state without trusting a stale button render.
if (typeof window !== 'undefined') {
    Object.defineProperty(window, '__SIIFMART_UPDATE_SAFETY__', {
        configurable: true, get: getUpdateSafetySnapshot
    });
}
