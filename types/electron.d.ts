export interface PrinterInfo {
    name: string;
    displayName: string;
    description: string;
    status?: number;
    isDefault?: boolean;
    options?: any;
}

export interface PrintOptions {
    printerName?: string;
    silent?: boolean;
    printBackground?: boolean;
    color?: boolean;
    margin?: {
        marginType?: 'default' | 'none' | 'printableArea' | 'custom';
        top?: number;
        bottom?: number;
        left?: number;
        right?: number;
    };
    landscape?: boolean;
    pagesPerSheet?: number;
    collate?: boolean;
    copies?: number;
    header?: string;
    footer?: string;
    pageSize?: 'A4' | 'A5' | 'A6' | 'Letter' | 'Legal' | { width: number; height: number };
}

export interface DesktopUpdateStatus {
    status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error';
    currentVersion: string;
    availableVersion?: string;
    lastCheckedAt?: string;
    message?: string;
}

export type JournalEventType = 'ENQUEUED' | 'SYNCED' | 'FAILED' | 'PRICE_VARIANCE';

export interface JournalPendingResult {
    validChain: boolean;
    corruptedLines: number;
    pendingOperations: Array<{
        operationId: string;
        timestamp: string;
        payload: unknown;
        lastError?: string;
    }>;
}

export interface JournalSummaryResult {
    journalPath: string;
    lastSeq: number;
    pendingCount: number;
    validChain: boolean;
    corruptedLines: number;
}

export interface ElectronAPI {
    isElectron: boolean;
    getAppVersion: () => Promise<string>;
    journalAppend?: (eventType: JournalEventType, operationId: string, payload?: unknown) => Promise<void>;
    journalGetPending?: () => Promise<JournalPendingResult>;
    journalGetSummary?: () => Promise<JournalSummaryResult>;
    checkForUpdates: () => Promise<DesktopUpdateStatus>;
    applyUpdate: () => Promise<{ applied: boolean }>;
    getUpdateStatus: () => Promise<DesktopUpdateStatus>;
    onUpdateStatus: (callback: (state: DesktopUpdateStatus) => void) => () => void;
    getPrinters: () => Promise<PrinterInfo[]>;
    printDirect: (html: string, options?: PrintOptions) => Promise<{ success: boolean; error?: string }>;
    openAuthorizedCashDrawer: (id: string, type: 'cash_sale' | 'no_sale_drawer_kick', token: string) => Promise<{ success: boolean; error?: string }>;
    beep: (type?: 'success' | 'warning' | 'error') => void;
    toggleFullscreen: () => Promise<boolean>;
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    onBarcodeScanned: (callback: (barcode: string) => void) => () => void;
}

declare global {
    interface Window {
        electronAPI?: ElectronAPI;
    }
}
