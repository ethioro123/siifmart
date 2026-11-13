import { posDB } from './pos.db';
import { logger } from '../../utils/logger';
import type { JournalEventType, JournalPendingResult } from '../../types/electron';

interface JournalRecordPayload {
    id?: string;
    [key: string]: unknown;
}

interface AndroidJournalBridgeShape {
    append?: (eventType: string, operationId: string, payloadJson: string) => string;
    getPending?: () => string;
}

function getAndroidJournal(): AndroidJournalBridgeShape | undefined {
    if (typeof window === 'undefined') return undefined;
    return (window as unknown as { AndroidJournal?: AndroidJournalBridgeShape }).AndroidJournal;
}

async function appendToNativeJournal(
    eventType: JournalEventType,
    operationId: string,
    payload?: unknown
): Promise<boolean> {
    if (typeof window === 'undefined' || !operationId) return false;

    if (window.electronAPI?.journalAppend) {
        await window.electronAPI.journalAppend(eventType, operationId, payload);
        return true;
    }

    const androidJournal = getAndroidJournal();
    if (androidJournal?.append) {
        const serialized = payload === undefined ? 'null' : JSON.stringify(payload);
        const rawResult = androidJournal.append(eventType, operationId, serialized);
        if (rawResult) {
            const parsed = JSON.parse(rawResult) as { ok?: boolean };
            return parsed.ok !== false;
        }
        return true;
    }

    return false;
}

async function readPendingFromNativeJournal(): Promise<JournalPendingResult | null> {
    if (typeof window === 'undefined') return null;

    if (window.electronAPI?.journalGetPending) {
        return await window.electronAPI.journalGetPending();
    }

    const androidJournal = getAndroidJournal();
    if (androidJournal?.getPending) {
        const raw = androidJournal.getPending();
        return raw ? (JSON.parse(raw) as JournalPendingResult) : null;
    }

    return null;
}

export const localJournal = {
    async enqueueSale(payload: JournalRecordPayload): Promise<boolean> {
        const queuedInIdb = await posDB.enqueueOperation('CREATE_SALE', payload);
        const opId = String(payload.id || '');

        if (opId) {
            try {
                const persistedNative = await appendToNativeJournal('ENQUEUED', opId, payload);
                if (!queuedInIdb && persistedNative) {
                    window.dispatchEvent(new Event('siifmart:queue-changed'));
                    return true;
                }
            } catch (err) {
                logger.warn('localJournal', 'Native durable journal append failed', {
                    operationId: opId,
                    error: err instanceof Error ? err.message : String(err)
                });
            }
        }

        if (queuedInIdb && typeof window !== 'undefined') window.dispatchEvent(new Event('siifmart:queue-changed'));
        return queuedInIdb;
    },

    async recoverPendingIntoIndexedDB(): Promise<number> {
        try {
            const nativeState = await readPendingFromNativeJournal();
            if (!nativeState) return 0;

            if (!nativeState.validChain || nativeState.corruptedLines > 0) {
                throw new Error('Native journal integrity verification failed; recovery was stopped.');
            }
            if (!nativeState.pendingOperations.length) {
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
            for (const entry of nativeState.pendingOperations) {
                if (!entry.operationId || existingIds.has(entry.operationId)) {
                    continue;
                }
                const payload = (entry.payload || {}) as JournalRecordPayload;
                if (payload.id && payload.id !== entry.operationId) throw new Error('Journal operation identity mismatch');
                if (!payload.id) payload.id = entry.operationId;
                const ok = await posDB.enqueueOperation('CREATE_SALE', payload);
                if (ok) recovered++;
            }
            return recovered;
        } catch (err) {
            logger.warn('localJournal', 'Failed to inspect native journal for recovery', {
                error: err instanceof Error ? err.message : String(err)
            });
            throw err;
        }
    },

    async markSynced(operationId: string): Promise<void> {
        if (!operationId) return;
        try {
            await appendToNativeJournal('SYNCED', operationId);
        } catch (err) {
            logger.warn('localJournal', 'Failed to mark synced in native journal', {
                operationId,
                error: err instanceof Error ? err.message : String(err)
            });
        }
    },

    async markError(operationId: string, errorMessage: string, isPriceVariance: boolean): Promise<void> {
        if (!operationId) return;
        try {
            await appendToNativeJournal(
                isPriceVariance ? 'PRICE_VARIANCE' : 'FAILED',
                operationId,
                { error: errorMessage.slice(0, 500) }
            );
        } catch (err) {
            logger.warn('localJournal', 'Failed to record sync error in native journal', {
                operationId,
                error: err instanceof Error ? err.message : String(err)
            });
        }
    }
};
