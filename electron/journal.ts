import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type JournalEventType = 'ENQUEUED' | 'SYNCED' | 'FAILED' | 'PRICE_VARIANCE';

export interface DiskJournalEntry {
    seq: number;
    timestamp: string;
    eventType: JournalEventType;
    operationId: string;
    prevHash: string;
    entryHash: string;
    payload?: unknown;
}

export interface PendingJournalResult {
    validChain: boolean;
    corruptedLines: number;
    pendingOperations: Array<{
        operationId: string;
        timestamp: string;
        payload: unknown;
        lastError?: string;
    }>;
}

const GENESIS_HASH = '0'.repeat(64);

function computeEntryHash(input: {
    seq: number;
    timestamp: string;
    eventType: JournalEventType;
    operationId: string;
    prevHash: string;
    payload?: unknown;
}): string {
    const serialized = JSON.stringify({
        seq: input.seq,
        timestamp: input.timestamp,
        eventType: input.eventType,
        operationId: input.operationId,
        prevHash: input.prevHash,
        payload: input.payload ?? null
    });
    return crypto.createHash('sha256').update(serialized).digest('hex');
}

export class DurableDiskJournal {
    private readonly filePath: string;
    private lastSeq = 0;
    private lastHash = GENESIS_HASH;
    private initialized = false;
    private appendAllowed = true;

    constructor(userDataDir: string, fileName = 'pos-transaction-journal.jsonl') {
        this.filePath = path.join(userDataDir, fileName);
    }

    private ensureLoaded(): void {
        if (this.initialized) return;
        fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
        if (!fs.existsSync(this.filePath)) {
            this.initialized = true;
            return;
        }
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const lines = raw.split('\n').filter(line => line.trim().length > 0);
        let expectedHash = GENESIS_HASH;
        let expectedSeq = 1;
        for (const line of lines) {
            try {
                const parsed = JSON.parse(line) as DiskJournalEntry;
                if (parsed.seq !== expectedSeq || parsed.prevHash !== expectedHash || parsed.entryHash !== computeEntryHash(parsed)) this.appendAllowed = false;
                expectedSeq++;
                expectedHash = parsed.entryHash;
                if (typeof parsed.seq === 'number' && typeof parsed.entryHash === 'string') {
                    this.lastSeq = Math.max(this.lastSeq, parsed.seq);
                    this.lastHash = parsed.entryHash;
                }
            } catch {
                this.appendAllowed = false;
            }
        }
        this.initialized = true;
    }

    append(eventType: JournalEventType, operationId: string, payload?: unknown): DiskJournalEntry {
        this.ensureLoaded();
        if (!this.appendAllowed) throw new Error('Journal integrity requires recovery before appending');
        const seq = this.lastSeq + 1;
        const timestamp = new Date().toISOString();
        const prevHash = this.lastHash;
        const entryHash = computeEntryHash({
            seq,
            timestamp,
            eventType,
            operationId,
            prevHash,
            payload
        });

        const entry: DiskJournalEntry = {
            seq,
            timestamp,
            eventType,
            operationId,
            prevHash,
            entryHash,
            ...(payload !== undefined ? { payload } : {})
        };

        const fd = fs.openSync(this.filePath, 'a');
        try {
            fs.writeFileSync(fd, `${JSON.stringify(entry)}\n`, 'utf8');
            fs.fsyncSync(fd);
        } finally {
            fs.closeSync(fd);
        }

        this.lastSeq = seq;
        this.lastHash = entryHash;
        return entry;
    }

    readPending(): PendingJournalResult {
        this.ensureLoaded();
        if (!fs.existsSync(this.filePath)) {
            return { validChain: true, corruptedLines: 0, pendingOperations: [] };
        }

        const raw = fs.readFileSync(this.filePath, 'utf8');
        const lines = raw.split('\n').filter(line => line.trim().length > 0);

        let expectedPrevHash = GENESIS_HASH;
        let expectedSeq = 1;
        let validChain = true;
        let corruptedLines = 0;

        const pendingMap = new Map<
            string,
            { operationId: string; timestamp: string; payload: unknown; lastError?: string }
        >();

        for (const line of lines) {
            let entry: DiskJournalEntry;
            try {
                entry = JSON.parse(line) as DiskJournalEntry;
            } catch {
                corruptedLines++;
                validChain = false;
                continue;
            }

            const expectedHash = computeEntryHash({
                seq: entry.seq,
                timestamp: entry.timestamp,
                eventType: entry.eventType,
                operationId: entry.operationId,
                prevHash: entry.prevHash,
                payload: entry.payload
            });

            if (entry.seq !== expectedSeq || entry.prevHash !== expectedPrevHash || entry.entryHash !== expectedHash) {
                validChain = false;
            }
            expectedPrevHash = entry.entryHash;
            expectedSeq++;

            if (entry.eventType === 'ENQUEUED') {
                pendingMap.set(entry.operationId, {
                    operationId: entry.operationId,
                    timestamp: entry.timestamp,
                    payload: entry.payload
                });
            } else if (entry.eventType === 'SYNCED') {
                pendingMap.delete(entry.operationId);
            } else if (entry.eventType === 'FAILED' || entry.eventType === 'PRICE_VARIANCE') {
                const existing = pendingMap.get(entry.operationId);
                if (existing) {
                    const errObj = entry.payload as { error?: string } | undefined;
                    existing.lastError = errObj?.error;
                }
            }
        }

        return {
            validChain,
            corruptedLines,
            pendingOperations: Array.from(pendingMap.values())
        };
    }

    getSummary() {
        const pending = this.readPending();
        return {
            journalPath: this.filePath,
            lastSeq: this.lastSeq,
            pendingCount: pending.pendingOperations.length,
            validChain: pending.validChain,
            corruptedLines: pending.corruptedLines
        };
    }
}
