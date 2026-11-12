import { beforeEach, describe, expect, it } from 'vitest';
import {
    acquireTransactionLock,
    consumeUserApprovedUpdate,
    getUpdateSafetySnapshot,
    markUserApprovedUpdate,
    releaseTransactionLock,
    resetUpdateSafetyForTests,
    setPendingSyncOperationCount,
} from '../../utils/updateSafety';

describe('updateSafety', () => {
    beforeEach(() => {
        resetUpdateSafetyForTests();
    });

    it('reports safe when no transaction locks or pending syncs exist', () => {
        const snapshot = getUpdateSafetySnapshot();
        expect(snapshot.safe).toBe(true);
        expect(snapshot.reasons).toEqual([]);
        expect(snapshot.pendingSyncCount).toBe(0);
    });

    it('blocks updates while an active transaction lock is held and unblocks on release', () => {
        acquireTransactionLock('pos:checkout', 'Active POS checkout in progress');
        let snapshot = getUpdateSafetySnapshot();
        expect(snapshot.safe).toBe(false);
        expect(snapshot.reasons).toEqual(['Active POS checkout in progress']);

        releaseTransactionLock('pos:checkout');
        snapshot = getUpdateSafetySnapshot();
        expect(snapshot.safe).toBe(true);
        expect(snapshot.reasons).toEqual([]);
    });

    it('blocks updates while local transactions are awaiting server sync', () => {
        setPendingSyncOperationCount(2);
        let snapshot = getUpdateSafetySnapshot();
        expect(snapshot.safe).toBe(false);
        expect(snapshot.pendingSyncCount).toBe(2);
        expect(snapshot.reasons[0]).toContain('2 local transactions awaiting server sync');

        setPendingSyncOperationCount(0);
        snapshot = getUpdateSafetySnapshot();
        expect(snapshot.safe).toBe(true);
    });

    it('treats explicit update approval as single-use', () => {
        expect(consumeUserApprovedUpdate()).toBe(false);
        markUserApprovedUpdate();
        expect(consumeUserApprovedUpdate()).toBe(true);
        expect(consumeUserApprovedUpdate()).toBe(false);
    });
});
