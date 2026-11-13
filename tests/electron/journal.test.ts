import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DurableDiskJournal } from '../../electron/journal';

describe('DurableDiskJournal', () => {
    const tempDirs: string[] = [];

    afterEach(() => {
        for (const dir of tempDirs) {
            fs.rmSync(dir, { recursive: true, force: true });
        }
        tempDirs.length = 0;
    });

    it('writes a hash-chained WAL and tracks pending vs synced entries across restarts', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'siifmart-journal-'));
        tempDirs.push(dir);

        const j1 = new DurableDiskJournal(dir);
        j1.append('ENQUEUED', 'sale-1', { id: 'sale-1', total: 500 });
        j1.append('ENQUEUED', 'sale-2', { id: 'sale-2', total: 250 });
        j1.append('PRICE_VARIANCE', 'sale-2', { error: 'Price drift variance' });
        j1.append('SYNCED', 'sale-1');

        const j2 = new DurableDiskJournal(dir);
        const pending = j2.readPending();
        expect(pending.validChain).toBe(true);
        expect(pending.corruptedLines).toBe(0);
        expect(pending.pendingOperations).toHaveLength(1);
        expect(pending.pendingOperations[0].operationId).toBe('sale-2');
        expect(pending.pendingOperations[0].lastError).toBe('Price drift variance');
    });

    it('detects tampering when a persisted journal line is altered', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'siifmart-journal-'));
        tempDirs.push(dir);

        const journal = new DurableDiskJournal(dir);
        journal.append('ENQUEUED', 'sale-99', { id: 'sale-99', total: 100 });

        const filePath = path.join(dir, 'pos-transaction-journal.jsonl');
        const original = fs.readFileSync(filePath, 'utf8');
        fs.writeFileSync(filePath, original.replace('"total":100', '"total":999'), 'utf8');

        const verified = new DurableDiskJournal(dir).readPending();
        expect(verified.validChain).toBe(false);
    });
    it('preserves a torn trailing write and refuses to extend the damaged chain', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'siifmart-journal-')); tempDirs.push(dir);
        new DurableDiskJournal(dir).append('ENQUEUED', 'sale-1', { id: 'sale-1' });
        const file = path.join(dir, 'pos-transaction-journal.jsonl'); fs.appendFileSync(file, '{"seq":2');
        const journal = new DurableDiskJournal(dir);
        expect(journal.readPending().validChain).toBe(false);
        const before = fs.readFileSync(file, 'utf8');
        expect(() => journal.append('ENQUEUED', 'sale-2', { id: 'sale-2' })).toThrow('integrity');
        expect(fs.readFileSync(file, 'utf8')).toBe(before);
    });

});
