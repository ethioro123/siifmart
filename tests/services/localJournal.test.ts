// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { enqueueOperationMock, getPendingOperationsMock } = vi.hoisted(() => ({
    enqueueOperationMock: vi.fn(),
    getPendingOperationsMock: vi.fn()
}));

vi.mock('../../services/db/pos.db', () => ({
    posDB: {
        enqueueOperation: enqueueOperationMock,
        getPendingOperations: getPendingOperationsMock
    }
}));

import { localJournal } from '../../services/db/localJournal';

describe('localJournal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        delete (window as { electronAPI?: unknown }).electronAPI;
        delete (window as { AndroidJournal?: unknown }).AndroidJournal;
    });

    it('mirrors queued sales into Android native SQLite bridge when running on Android', async () => {
        const append = vi.fn().mockReturnValue(JSON.stringify({ ok: true, seq: 1 }));
        (window as { AndroidJournal?: unknown }).AndroidJournal = { append };
        enqueueOperationMock.mockResolvedValue(true);

        const ok = await localJournal.enqueueSale({ id: 'sale-android-1', total: 650 });
        expect(ok).toBe(true);
        expect(append).toHaveBeenCalledWith(
            'ENQUEUED',
            'sale-android-1',
            JSON.stringify({ id: 'sale-android-1', total: 650 })
        );
    });

    it('enqueues into IndexedDB and mirrors to Electron disk journal when available', async () => {
        const journalAppend = vi.fn().mockResolvedValue(undefined);
        (window as { electronAPI?: unknown }).electronAPI = {
            isElectron: true,
            journalAppend
        };
        enqueueOperationMock.mockResolvedValue(true);

        const ok = await localJournal.enqueueSale({ id: 'sale-100', total: 420 });
        expect(ok).toBe(true);
        expect(enqueueOperationMock).toHaveBeenCalledWith('CREATE_SALE', { id: 'sale-100', total: 420 });
        expect(journalAppend).toHaveBeenCalledWith('ENQUEUED', 'sale-100', { id: 'sale-100', total: 420 });
    });

    it('recovers missing pending sales from Electron disk journal back into IndexedDB', async () => {
        const journalGetPending = vi.fn().mockResolvedValue({
            validChain: true,
            corruptedLines: 0,
            pendingOperations: [
                { operationId: 'sale-disk-1', timestamp: '2026-11-13T10:00:00Z', payload: { id: 'sale-disk-1', total: 800 } },
                { operationId: 'sale-disk-2', timestamp: '2026-11-13T10:01:00Z', payload: { id: 'sale-disk-2', total: 120 } }
            ]
        });
        (window as { electronAPI?: unknown }).electronAPI = {
            isElectron: true,
            journalGetPending
        };
        getPendingOperationsMock.mockResolvedValue([
            { id: 1, type: 'CREATE_SALE', payload: { id: 'sale-disk-1' }, createdAt: '', status: 'PENDING', retryCount: 0 }
        ]);
        enqueueOperationMock.mockResolvedValue(true);

        const recovered = await localJournal.recoverPendingIntoIndexedDB();
        expect(recovered).toBe(1);
        expect(enqueueOperationMock).toHaveBeenCalledTimes(1);
        expect(enqueueOperationMock).toHaveBeenCalledWith('CREATE_SALE', { id: 'sale-disk-2', total: 120 });
    });
    it('never recovers entries from a corrupted journal', async () => {
        (window as { electronAPI?: unknown }).electronAPI = { journalGetPending: vi.fn().mockResolvedValue({ validChain: false, corruptedLines: 1, pendingOperations: [{ operationId: 'forged', payload: { id: 'forged' } }] }) };
        await expect(localJournal.recoverPendingIntoIndexedDB()).rejects.toThrow('integrity');
        expect(enqueueOperationMock).not.toHaveBeenCalled();
    });

});
