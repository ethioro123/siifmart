export type SyncFailureKind = 'price_variance' | 'network' | 'validation';

const PRICE_MISMATCH_PATTERNS = [
    'does not match trusted catalog prices',
    'sale total does not match',
    'invalid selling price'
];

const NETWORK_PATTERNS = [
    'failed to fetch',
    'networkerror',
    'network request failed',
    'load failed',
    'timeout',
    'aborted'
];

export function isPriceMismatchSyncError(message: string): boolean {
    const normalized = message.trim().toLowerCase();
    return PRICE_MISMATCH_PATTERNS.some(pattern => normalized.includes(pattern));
}

export function classifySyncFailure(message: string): SyncFailureKind {
    if (isPriceMismatchSyncError(message)) {
        return 'price_variance';
    }
    const normalized = message.trim().toLowerCase();
    if (NETWORK_PATTERNS.some(pattern => normalized.includes(pattern))) {
        return 'network';
    }
    return 'validation';
}

export function formatSyncFailureTelemetry(message: string): {
    kind: SyncFailureKind;
    telemetryMessage: string;
} {
    const kind = classifySyncFailure(message);
    if (kind === 'price_variance') {
        return {
            kind,
            telemetryMessage: `Price drift variance on offline sale: ${message}`.slice(0, 500)
        };
    }
    return {
        kind,
        telemetryMessage: message.slice(0, 500)
    };
}

export function computeCatalogAgeMinutes(cachedAtIso: string | null | undefined, nowMs = Date.now()): number | null {
    if (!cachedAtIso) return null;
    const parsed = Date.parse(cachedAtIso);
    if (Number.isNaN(parsed)) return null;
    return Math.max(0, Math.round((nowMs - parsed) / 60000));
}
