import { posDB } from './pos.db';
import { logger } from '../../utils/logger';

interface JournalRecordPayload {
    id?: string;
    [key: string]: unknown;
}

export const localJournal = {
    async enqueueSale(payload: JournalRecordPayload): Promise<boolean> {
        const queuedInIdb = await posDB.enqueueOperation('CREATE_SALE', payload);
        const opId = String(payload.id || '');

        if (typeof window !== 'undefined' && window.electronAPI?.journalAppend && opId) {
            try {
                await window.electronAPI.journalAppend('ENQUEUED', opId, payload);
                if (!queuedInIdb) {
                    return true;
                }
            } catch (err) {
                logger.warn('localJournal', 'Desktop disk journal append failed', {
                    operationId: opId,
                    error: err instanceof Error ? err.message : String(err)
                });
            }
        }

        return queuedInIdb;
    },

    async recoverPendingIntoIndexedDB(): Promise<number> {
        if (typeof window === 'undefined' || !window.electronAPI?.journalGetPending) {
            return 0;
        }
        try {
            const diskState = await window.electronAPI.journalGetPending();
            if (!diskState.validChain || diskState.corruptedLines > 0) {
                logger.warn('localJournal', 'Desktop disk journal integrity anomaly detected during recovery', {
                    corruptedLines: diskState.corruptedLines
                });
            }
            if (!diskState.pendingOperations.length) {
                return 0;
            }

            let existingIds = new Set<string>();
            try {
                const currentQueue = await posDB.getPendingOperations();
                existingIds = new Set(
                    currentQueue.map(op => String((op.payload as JournalRecordPayload | undefined)?.id || ''))
                );
            } catch {
                return 0;
            }

            let recovered = 0;
            for (const entry of diskState.pendingOperations) {
                if (!entry.operationId || existingIds.has(entry.operationId)) {
                    continue;
                }
                const payload = (entry.payload || {}) as JournalRecordPayload;
                if (!payload.id) payload.id = entry.operationId;
                const ok = await posDB.enqueueOperation('CREATE_SALE', payload);
                if (ok) recovered++;
            }
            return recovered;
        } catch (err) {
            logger.warn('localJournal', 'Failed to inspect desktop disk journal for recovery', {
                error: err instanceof Error ? err.message : String(err)
            });
            return 0;
        }
    },

    async markSynced(operationId: string): Promise<void> {
        if (!operationId) return;
        if (typeof window !== 'undefined' && window.electronAPI?.journalAppend) {
            try {
                await window.electronAPI.journalAppend('SYNCED', operationId);
            } catch (err) {
                logger.warn('localJournal', 'Failed to mark synced in desktop disk journal', {
                    operationId,
                    error: err instanceof Error ? err.message : String(err)
                });
            }
        }
    },

    async markError(operationId: string, errorMessage: string, isPriceVariance: boolean): Promise<void> {
        if (!operationId) return;
        if (typeof window !== 'undefined' && window.electronAPI?.journalAppend) {
            try {
                await window.electronAPI.journalAppend(
                    isPriceVariance ? 'PRICE_VARIANCE' : 'FAILED',
                    operationId,
                    { error: errorMessage.slice(0, 500) }
                );
            } catch (err) {
                logger.warn('localJournal', 'Failed to record sync error in desktop disk journal', {
                    operationId,
                    error: err instanceof Error ? err.message : String(err)
                });
            }
        }
    }
};
