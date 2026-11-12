import { describe, expect, it } from 'vitest';
import {
    classifySyncFailure,
    computeCatalogAgeMinutes,
    formatSyncFailureTelemetry,
    isPriceMismatchSyncError
} from '../../utils/offlineReconciliation';

describe('offlineReconciliation', () => {
    it('classifies catalog price drift errors as price_variance', () => {
        const msg = 'Sale total does not match trusted catalog prices, tax, and discount';
        expect(isPriceMismatchSyncError(msg)).toBe(true);
        expect(classifySyncFailure(msg)).toBe('price_variance');
        const formatted = formatSyncFailureTelemetry(msg);
        expect(formatted.kind).toBe('price_variance');
        expect(formatted.telemetryMessage).toContain('Price drift variance on offline sale:');
    });

    it('distinguishes network failures and validation failures cleanly', () => {
        expect(classifySyncFailure('TypeError: Failed to fetch')).toBe('network');
        expect(classifySyncFailure('Customer selection is required')).toBe('validation');
    });

    it('computes cached catalog age in minutes safely', () => {
        const now = Date.parse('2026-11-13T10:30:00Z');
        expect(computeCatalogAgeMinutes('2026-11-13T10:15:00Z', now)).toBe(15);
        expect(computeCatalogAgeMinutes(null, now)).toBeNull();
    });
});
