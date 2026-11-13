import { useEffect } from 'react';
import { localJournal } from '../services/db/localJournal';
import { posDB } from '../services/db/pos.db';
import { acquireTransactionLock, releaseTransactionLock, setPendingSyncOperationCount } from '../utils/updateSafety';

/** Updates outside the POS route must also account for sales left on this device. */
export function useUpdateQueueGuard() {
    useEffect(() => {
        let active = true;
        let checking = false;
        const verify = async () => {
            if (checking) return;
            checking = true;
            acquireTransactionLock('release:queue-verification', 'Verifying pending local transactions');
            try {
                await localJournal.recoverPendingIntoIndexedDB();
                const pending = await posDB.getPendingOperations();
                if (active) {
                    setPendingSyncOperationCount(pending.length);
                    releaseTransactionLock('release:queue-verification');
                }
            } catch { /* Leave the lock held when local storage cannot be verified. */ }
            finally { checking = false; }
        };
        void verify();
        window.addEventListener('focus', verify);
        window.addEventListener('siifmart:queue-changed', verify);
        return () => { active = false; window.removeEventListener('focus', verify); window.removeEventListener('siifmart:queue-changed', verify); };
    }, []);
}
