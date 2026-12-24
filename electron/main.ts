import { openAuthorizedCashDrawer } from './authorizedDrawer';
import { app, BrowserWindow, ipcMain, nativeImage, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { setupAppMenu } from './menu';
import { getSystemPrinters, printHtmlDirect, ElectronPrintOptions } from './printer';
import {
    setupAutoUpdater,
    checkForDesktopUpdates,
    applyDesktopUpdate,
    getDesktopUpdateState,
    isUrlReachable
} from './updater';
import { DurableDiskJournal, type JournalEventType } from './journal';

let desktopJournal: DurableDiskJournal | null = null;
function getDesktopJournal(): DurableDiskJournal {
    if (!desktopJournal) {
        desktopJournal = new DurableDiskJournal(app.getPath('userData'));
    }
    return desktopJournal;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveBrandIconPath(): string {
    const candidates = [
        path.join(__dirname, '../build/icon.png'),
        path.join(__dirname, '../public/icon-512.png'),
        path.join(__dirname, '../public/icon.png'),
        path.join(__dirname, '../dist/icon-512.png'),
        path.join(__dirname, '../dist/icon.png')
    ];
    return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

// Explicitly set Application Name for macOS Menu Bar & Task Manager
app.setName('SIIFMART');
if (process.platform === 'win32') {
    app.setAppUserModelId('com.siifmart.app');
}

// Disable GPU acceleration if needed for low-power POS terminals, or keep hardware acceleration enabled by default
app.commandLine.appendSwitch('disable-color-correct-rendering');

let mainWindow: BrowserWindow | null = null;

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });

    app.whenReady().then(createWindow);
}

function createWindow(): void {
    const isDev = process.env.NODE_ENV === 'development' || !!process.env.VITE_DEV_SERVER_URL;
    const iconPath = resolveBrandIconPath();
    const appIcon = nativeImage.createFromPath(iconPath);

    if (process.platform === 'darwin' && app.dock && !appIcon.isEmpty()) {
        app.dock.setIcon(appIcon);
    }

    app.setAboutPanelOptions({
        applicationName: 'SIIFMART',
        applicationVersion: app.getVersion(),
        copyright: 'Copyright © 2026 SIIFMART — Since 2026',
        iconPath
    });

    mainWindow = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 1024,
        minHeight: 700,
        title: 'SIIFMART',
        icon: !appIcon.isEmpty() ? appIcon : iconPath,
        show: false, // Wait until ready-to-show to prevent white flash
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            spellcheck: false
        }
    });

    // Native App Menu
    setupAppMenu(mainWindow);

    // Show when ready
    mainWindow.once('ready-to-show', () => {
        mainWindow?.show();
        mainWindow?.focus();
        if (app.dock) app.dock.show();
    });

    // Fallback: force show within 1.5s if ready-to-show is delayed
    setTimeout(() => {
        if (mainWindow && !mainWindow.isVisible()) {
            mainWindow.show();
            mainWindow.focus();
            if (app.dock) app.dock.show();
        }
    }, 1500);

    // Load dev server, live hosted PWA (with automatic offline fallback), or bundled dist
    const localDistIndex = path.join(__dirname, '../dist/index.html');
    const hostedDesktopUrl = process.env.SIIFMART_DESKTOP_URL || process.env.VITE_DESKTOP_APP_URL;

    mainWindow.webContents.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) return;
        if (mainWindow && validatedURL && !validatedURL.startsWith('file:') && fs.existsSync(localDistIndex)) {
            mainWindow.loadFile(localDistIndex);
        }
    });

    if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        if (isDev) {
            mainWindow.webContents.openDevTools({ mode: 'detach' });
        }
    } else if (hostedDesktopUrl) {
        const currentWindow = mainWindow;
        isUrlReachable(hostedDesktopUrl).then((reachable) => {
            if (!currentWindow || currentWindow.isDestroyed()) return;
            if (reachable) {
                currentWindow.loadURL(hostedDesktopUrl);
            } else {
                currentWindow.loadFile(localDistIndex);
            }
        });
    } else {
        mainWindow.loadFile(localDistIndex);
    }

    setupAutoUpdater(mainWindow);

    // Open external links in default browser
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('https:') || url.startsWith('http:')) {
            shell.openExternal(url);
        }
        return { action: 'deny' };
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// --- IPC HANDLERS ---

ipcMain.handle('app:get-version', () => {
    return app.getVersion();
});

ipcMain.handle('updater:check', async () => {
    return checkForDesktopUpdates(mainWindow);
});

ipcMain.handle('updater:apply', async (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) return { applied: false };
    const journal = getDesktopJournal().readPending();
    if (!journal.validChain || journal.pendingOperations.length > 0) return { applied: false };
    const safe: boolean = await mainWindow.webContents.executeJavaScript('window.__SIIFMART_UPDATE_SAFETY__?.safe === true');
    if (!safe) return { applied: false };
    return applyDesktopUpdate(mainWindow);
});

ipcMain.handle('updater:get-status', () => {
    return getDesktopUpdateState();
});

ipcMain.handle('journal:append', (_event, { eventType, operationId, payload }: {
    eventType: JournalEventType;
    operationId: string;
    payload?: unknown;
}) => {
    getDesktopJournal().append(eventType, operationId, payload);
});

ipcMain.handle('journal:get-pending', () => {
    return getDesktopJournal().readPending();
});

ipcMain.handle('journal:get-summary', () => {
    return getDesktopJournal().getSummary();
});

ipcMain.handle('printer:get-list', async () => {
    if (!mainWindow) return [];
    return getSystemPrinters(mainWindow);
});

ipcMain.handle('printer:print-direct', async (_event, { html, options }: { html: string; options?: ElectronPrintOptions }) => {
    return printHtmlDirect(html, options);
});

ipcMain.handle('printer:open-authorized-cash-drawer', async (event, id: unknown, type: unknown, token: unknown) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) {
        return { success: false, error: 'Drawer authorization was not confirmed' };
    }
    return openAuthorizedCashDrawer(id, type, token);
});

ipcMain.on('app:beep', () => {
    shell.beep();
});

ipcMain.handle('window:toggle-fullscreen', () => {
    if (!mainWindow) return false;
    const isFullScreen = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(isFullScreen);
    return isFullScreen;
});

ipcMain.on('window:minimize', () => {
    mainWindow?.minimize();
});

ipcMain.on('window:maximize', () => {
    if (mainWindow) {
        if (mainWindow.isMaximized()) {
            mainWindow.unmaximize();
        } else {
            mainWindow.maximize();
        }
    }
});

ipcMain.on('window:close', () => {
    mainWindow?.close();
});

// App Lifecycle
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});
