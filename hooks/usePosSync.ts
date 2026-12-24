import { openDrawerForPostedCashReceipt } from '../services/pos-drawer.service';
import { useState, useEffect, useCallback, useRef } from 'react';
import { posDB } from '../services/db/pos.db';
import { localJournal } from '../services/db/localJournal';
import { salesService } from '../services/supabase.service';
import { formatSyncFailureTelemetry } from '../utils/offlineReconciliation';
import { logger } from '../utils/logger';
import {
    acquireTransactionLock,
    releaseTransactionLock,
    setPendingSyncOperationCount,
} from '../utils/updateSafety';
import { recordSyncQueueTelemetry } from '../utils/terminalTelemetryState';
import { getOrCreateTerminalKey } from '../utils/terminalIdentity';
import { APP_VERSION } from '../lib/app-version';

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'error' | 'pending';

export interface UsePosSyncReturn {
    syncStatus: SyncStatus;
    pendingCount: number;
    lastSyncedAt: string | null;
    isOnline: boolean;
    latencyMs: number | null;
    triggerSync: () => Promise<void>;
    checkQueue: () => Promise<void>;
}

export const usePosSync = (onSyncComplete?: (count: number) => void): UsePosSyncReturn => {
    const [syncStatus, setSyncStatus] = useState<SyncStatus>(navigator.onLine ? 'synced' : 'offline');
    const [pendingCount, setPendingCount] = useState<number>(0);
    const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
    const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
    const [latencyMs, setLatencyMs] = useState<number | null>(null);
    const isSyncingRef = useRef<boolean>(false);
    const onSyncCompleteRef = useRef(onSyncComplete);
    onSyncCompleteRef.current = onSyncComplete;

    // Active heartbeat to verify genuine internet reachability and measure latency
    const pingServer = useCallback(async (): Promise<boolean> => {
        if (!navigator.onLine) {
            setLatencyMs(null);
            return false;
        }
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 4000);
            const t0 = performance.now();
            const isFileProtocol = typeof window !== 'undefined' && window.location?.protocol === 'file:';
            const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
            const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
            const pingUrl = isFileProtocol && supabaseUrl
                ? `${supabaseUrl}/rest/v1/`
                : 'favicon.svg?ping=' + Date.now();
            const res = await fetch(pingUrl, {
                method: 'HEAD',
                cache: 'no-store',
                headers: isFileProtocol && supabaseKey ? { apikey: supabaseKey } : undefined,
                signal: controller.signal
            });
            clearTimeout(timeout);
            const rtt = Math.round(performance.now() - t0);
            const isReachable = res.ok || res.status === 304;
            setLatencyMs(isReachable ? rtt : null);
            return isReachable;
        } catch {
            setLatencyMs(null);
            return false;
        }
    }, []);

    // Check queue status
    const checkQueue = useCallback(async () => {
        try {
            await localJournal.recoverPendingIntoIndexedDB();
            const pending = await posDB.getPendingOperations();
            releaseTransactionLock('pos:queue-unverified');
            const failedItems = pending.filter(op => (op.retryCount || 0) > 0 || Boolean(op.lastError));
            setPendingCount(pending.length);
            setPendingSyncOperationCount(pending.length);
            recordSyncQueueTelemetry({
                pendingCount: pending.length,
                failedCount: failedItems.length,
                lastSyncError: failedItems[0]?.lastError || null
            });

            setSyncStatus(prev => {
                if (pending.length > 0 && navigator.onLine && prev !== 'syncing') {
                    return 'pending';
                }
                if (!navigator.onLine) return 'offline';
                if (pending.length === 0 && prev !== 'syncing') return 'synced';
                return prev;
            });
        } catch (err: any) {
            acquireTransactionLock('pos:queue-unverified', 'Local transaction queue requires verification');
            setSyncStatus('error');
            logger.warn('usePosSync', 'POS sync queue check failed');
        }
    }, []);

    // Main Sync Process
    const processQueue = useCallback(async () => {
        if (isSyncingRef.current) return;

        if (!navigator.onLine) {
            setIsOnline(false);
            setSyncStatus('offline');
            return;
        }

        try {
            isSyncingRef.current = true;
            acquireTransactionLock('pos:sync-in-progress', 'Synchronizing pending store sales');
            await localJournal.recoverPendingIntoIndexedDB();
            const pending = await posDB.getPendingOperations();
            releaseTransactionLock('pos:queue-unverified');
            const failedItems = pending.filter(op => (op.retryCount || 0) > 0 || Boolean(op.lastError));
            setPendingCount(pending.length);
            setPendingSyncOperationCount(pending.length);
            recordSyncQueueTelemetry({
                pendingCount: pending.length,
                failedCount: failedItems.length,
                lastSyncError: failedItems[0]?.lastError || null
            });

            if (pending.length === 0) {
                setSyncStatus('synced');
                setIsOnline(true);
                return;
            }

            // Verify live reachability before starting bulk sync
            const reachable = await pingServer();
            if (!reachable) {
                setIsOnline(false);
                setSyncStatus('offline');
                return;
            }

            setIsOnline(true);
            setSyncStatus('syncing');

            let successfulSyncs = 0;

            for (const op of pending) {
                try {
                    if (op.type === 'CREATE_SALE') {
                        const salePayload = op.payload;
                        const { items, loyaltyRate, enableLoyalty, discountCodeId, ...saleData } = salePayload;

                        // 1. Send sale to Supabase with original queue attribution
                        const persistedSale = await salesService.create(
                            {
                                ...saleData,
                                terminalId: op.terminalKey || saleData.terminalId || getOrCreateTerminalKey(),
                                clientVersion: op.clientVersion || saleData.clientVersion || APP_VERSION,
                                syncOrigin: 'offline_queue'
                            },
                            items,
                            discountCodeId
                        );
                        if (typeof posDB.updateSale === 'function') {
                            await posDB.updateSale({ ...salePayload, ...persistedSale, items });
                        }

                        openDrawerForPostedCashReceipt(persistedSale.id);

                        // Customer points/spending are posted atomically by the sale RPC.

                    } else {
                        throw new Error('Unsupported queued operation remains pending');
                    }

                    // Remove from queue upon success
                    const opSaleId = String((op.payload as { id?: string } | undefined)?.id || '');
                    await localJournal.markSynced(opSaleId);
                    if (op.id) await posDB.removeOperation(op.id);
                    successfulSyncs++;

                } catch (err: unknown) {
                    const errMsg = err instanceof Error ? err.message : String(err || 'Sync failed');
                    const { kind, telemetryMessage } = formatSyncFailureTelemetry(errMsg);
                    const opSaleId = String((op.payload as { id?: string } | undefined)?.id || '');
                    await localJournal.markError(opSaleId, telemetryMessage, kind === 'price_variance');
                    if (op.id && typeof posDB.markOperationError === 'function') {
                        await posDB.markOperationError(op.id, telemetryMessage);
                    }
                    logger.error('usePosSync', `POS operation ${op.id} remains queued after a failed save`, err);
                }
            }

            // Re-check status
            const remaining = await posDB.getPendingOperations();
            const remainingFailed = remaining.filter(op => (op.retryCount || 0) > 0 || Boolean(op.lastError));
            setPendingCount(remaining.length);
            setPendingSyncOperationCount(remaining.length);
            setSyncStatus(remaining.length === 0 ? 'synced' : 'error');
            const nowIso = new Date().toISOString();
            recordSyncQueueTelemetry({
                pendingCount: remaining.length,
                failedCount: remainingFailed.length,
                lastSyncError: remainingFailed[0]?.lastError || null,
                lastSyncedAtIso: successfulSyncs > 0 && remaining.length === 0 ? nowIso : undefined
            });
            if (successfulSyncs > 0) setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

            if (successfulSyncs > 0 && remaining.length === 0 && onSyncCompleteRef.current) {
                onSyncCompleteRef.current(successfulSyncs);
            }

        } catch (err: any) {
            acquireTransactionLock('pos:queue-unverified', 'Local transaction queue requires verification');
            logger.error('usePosSync', 'Core POS sync process failed', err as Error);
            setSyncStatus('error');
        } finally {
            isSyncingRef.current = false;
            releaseTransactionLock('pos:sync-in-progress');
        }
    }, [pingServer]);

    // Effect: Network Listeners & Periodic Sync
    useEffect(() => {
        const handleOnline = () => {
            setIsOnline(true);
            setSyncStatus('pending');
            processQueue();
        };
        const handleOffline = () => {
            setIsOnline(false);
            setSyncStatus('offline');
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        checkQueue();
        if (navigator.onLine) {
            processQueue();
        } else {
            setIsOnline(false);
            setSyncStatus('offline');
        }

        // Periodic sync check every 25s
        const interval = setInterval(() => {
            if (navigator.onLine) processQueue();
        }, 25000);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            clearInterval(interval);
        };
    }, [checkQueue, processQueue]);

    const triggerSync = async () => {
        await processQueue();
    };

    return {
        syncStatus,
        pendingCount,
        lastSyncedAt,
        isOnline,
        latencyMs,
        triggerSync,
        checkQueue
    };
};

