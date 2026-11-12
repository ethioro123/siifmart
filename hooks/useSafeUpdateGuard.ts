import { useEffect, useSyncExternalStore } from 'react';
import {
    acquireTransactionLock,
    getUpdateSafetySnapshot,
    releaseTransactionLock,
    subscribeUpdateSafety,
    type UpdateSafetySnapshot,
} from '../utils/updateSafety';

/**
 * Subscribe to the global transaction-aware update safety state.
 */
export function useSafeUpdateGuard(): UpdateSafetySnapshot {
    return useSyncExternalStore(
        subscribeUpdateSafety,
        getUpdateSafetySnapshot,
        getUpdateSafetySnapshot
    );
}

/**
 * Hold a named transaction lock whenever `active` is true, automatically
 * releasing when `active` turns false or the owning component unmounts.
 */
export function useTransactionLock(lockId: string, active: boolean, reason: string): void {
    useEffect(() => {
        if (active) {
            acquireTransactionLock(lockId, reason);
            return () => releaseTransactionLock(lockId);
        }
        releaseTransactionLock(lockId);
        return undefined;
    }, [lockId, active, reason]);
}
