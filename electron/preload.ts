import { contextBridge, ipcRenderer } from 'electron';
import type {
    PrintOptions,
    PrinterInfo,
    DesktopUpdateStatus,
    JournalEventType,
    JournalPendingResult,
    JournalSummaryResult
} from '../types/electron';

const electronAPI = {
    isElectron: true,

    getAppVersion: (): Promise<string> => {
        return ipcRenderer.invoke('app:get-version');
    },

    journalAppend: (eventType: JournalEventType, operationId: string, payload?: unknown): Promise<void> => {
        return ipcRenderer.invoke('journal:append', { eventType, operationId, payload });
    },

    journalGetPending: (): Promise<JournalPendingResult> => {
        return ipcRenderer.invoke('journal:get-pending');
    },

    journalGetSummary: (): Promise<JournalSummaryResult> => {
        return ipcRenderer.invoke('journal:get-summary');
    },

    checkForUpdates: (): Promise<DesktopUpdateStatus> => {
        return ipcRenderer.invoke('updater:check');
    },

    applyUpdate: (): Promise<{ applied: boolean }> => {
        return ipcRenderer.invoke('updater:apply');
    },

    getUpdateStatus: (): Promise<DesktopUpdateStatus> => {
        return ipcRenderer.invoke('updater:get-status');
    },

    onUpdateStatus: (callback: (state: DesktopUpdateStatus) => void): (() => void) => {
        const handler = (_event: any, state: DesktopUpdateStatus) => callback(state);
        ipcRenderer.on('updater:status', handler);
        return () => {
            ipcRenderer.removeListener('updater:status', handler);
        };
    },

    getPrinters: (): Promise<PrinterInfo[]> => {
        return ipcRenderer.invoke('printer:get-list');
    },

    printDirect: (html: string, options?: PrintOptions): Promise<{ success: boolean; error?: string }> => {
        return ipcRenderer.invoke('printer:print-direct', { html, options });
    },

    openAuthorizedCashDrawer: (id: string, type: 'cash_sale' | 'no_sale_drawer_kick', token: string): Promise<{ success: boolean; error?: string }> => {
        return ipcRenderer.invoke('printer:open-authorized-cash-drawer', id, type, token);
    },

    beep: (type: 'success' | 'warning' | 'error' = 'success'): void => {
        ipcRenderer.send('app:beep', type);
    },

    toggleFullscreen: (): Promise<boolean> => {
        return ipcRenderer.invoke('window:toggle-fullscreen');
    },

    minimize: (): void => {
        ipcRenderer.send('window:minimize');
    },

    maximize: (): void => {
        ipcRenderer.send('window:maximize');
    },

    close: (): void => {
        ipcRenderer.send('window:close');
    },

    onBarcodeScanned: (callback: (barcode: string) => void): (() => void) => {
        const handler = (_event: any, barcode: string) => callback(barcode);
        ipcRenderer.on('scanner:barcode-scanned', handler);
        return () => {
            ipcRenderer.removeListener('scanner:barcode-scanned', handler);
        };
    }
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
