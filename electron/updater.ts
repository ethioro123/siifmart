import { app, BrowserWindow } from 'electron';
import updater from 'electron-updater';
import https from 'node:https';
import { compareSemver } from '../utils/terminalIdentity';
import { logger } from '../utils/logger';
import type { DesktopUpdateStatus } from '../types/electron';

const { autoUpdater } = updater;
let state: DesktopUpdateStatus = { status: 'idle', currentVersion: app.getVersion() };
let nativeReady = false;
let webReadyUrl: string | null = null;
let checking: Promise<DesktopUpdateStatus> | null = null;
let timer: ReturnType<typeof setInterval> | undefined;

function broadcast(window: BrowserWindow | null, patch: Partial<DesktopUpdateStatus>) {
    state = { ...state, ...patch, currentVersion: app.getVersion() };
    if (window && !window.isDestroyed()) window.webContents.send('updater:status', state);
    return state;
}
function trustedUrl(raw: string): URL {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('HTTPS update location required');
    return url;
}
function fetchManifest(url: URL): Promise<{ version: string }> {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { timeout: 5000, headers: { 'Cache-Control': 'no-cache' } }, res => {
            if (res.statusCode !== 200) { res.resume(); reject(new Error('Update manifest unavailable')); return; }
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => { raw += chunk; if (raw.length > 16384) req.destroy(new Error('Update manifest exceeds limit')); });
            res.on('error', reject);
            res.on('end', () => {
                try {
                    const value: { version?: unknown } = JSON.parse(raw);
                    if (typeof value.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(value.version)) throw new Error('Invalid update version');
                    resolve({ version: value.version });
                } catch (error) { reject(error); }
            });
        });
        req.on('timeout', () => req.destroy(new Error('Update check timed out')));
        req.on('error', reject);
    });
}
export function isUrlReachable(raw: string, timeoutMs = 2500): Promise<boolean> {
    return new Promise(resolve => {
        try {
            const req = https.request(trustedUrl(raw), { method: 'HEAD', timeout: timeoutMs }, res => {
                res.resume(); resolve(Boolean(res.statusCode && res.statusCode >= 200 && res.statusCode < 300));
            });
            req.on('timeout', () => { req.destroy(); resolve(false); });
            req.on('error', () => resolve(false)); req.end();
        } catch { resolve(false); }
    });
}
export async function checkForDesktopUpdates(window: BrowserWindow | null): Promise<DesktopUpdateStatus> {
    if (nativeReady || webReadyUrl) return state;
    if (checking) return checking;
    checking = (async () => {
        broadcast(window, { status: 'checking', lastCheckedAt: new Date().toISOString(), message: undefined });
        try {
            if (process.env.SIIFMART_UPDATE_FEED_URL && app.isPackaged) {
                trustedUrl(process.env.SIIFMART_UPDATE_FEED_URL);
                await autoUpdater.checkForUpdates();
                return state;
            }
            const hosted = process.env.SIIFMART_DESKTOP_URL || process.env.VITE_DESKTOP_APP_URL;
            if (!hosted) return broadcast(window, { status: 'idle', message: 'No update source configured.' });
            const base = trustedUrl(hosted);
            const manifest = await fetchManifest(new URL('version.json', `${base.href.replace(/\/$/, '')}/`));
            if (compareSemver(manifest.version, app.getVersion()) > 0) {
                webReadyUrl = base.href;
                // Hosted assets have not been downloaded; activation loads this version online.
                return broadcast(window, { status: 'downloaded', availableVersion: manifest.version });
            }
            return broadcast(window, { status: 'up-to-date', availableVersion: undefined });
        } catch (error) {
            return broadcast(window, { status: 'error', message: error instanceof Error ? error.message : 'Update check failed' });
        }
    })();
    try { return await checking; } finally { checking = null; }
}
export async function applyDesktopUpdate(window: BrowserWindow | null): Promise<{ applied: boolean }> {
    if (!window || window.isDestroyed() || state.status !== 'downloaded') return { applied: false };
    if (nativeReady) { autoUpdater.quitAndInstall(false, true); return { applied: true }; }
    if (!webReadyUrl) return { applied: false };
    try {
        const target = trustedUrl(webReadyUrl);
        const manifest = await fetchManifest(new URL('version.json', `${target.href.replace(/\/$/, '')}/`));
        if (manifest.version !== state.availableVersion) return { applied: false };
        await window.loadURL(target.href);
        webReadyUrl = null;
        broadcast(window, { status: 'up-to-date', availableVersion: undefined });
        return { applied: true };
    } catch { return { applied: false }; }
}
export function getDesktopUpdateState(): DesktopUpdateStatus { return state; }
export function setupAutoUpdater(window: BrowserWindow): void {
    // NSIS-compatible updater. Installation must never happen automatically at app exit.
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowDowngrade = false;
    const feed = process.env.SIIFMART_UPDATE_FEED_URL;
    if (feed && app.isPackaged) {
        try {
            autoUpdater.setFeedURL({ provider: 'generic', url: trustedUrl(feed).href });
            autoUpdater.on('checking-for-update', () => broadcast(window, { status: 'checking' }));
            autoUpdater.on('update-available', info => broadcast(window, { status: 'downloading', availableVersion: info.version }));
            autoUpdater.on('update-not-available', () => broadcast(window, { status: 'up-to-date' }));
            autoUpdater.on('update-downloaded', info => {
                nativeReady = true;
                broadcast(window, { status: 'downloaded', availableVersion: info.version });
            });
            autoUpdater.on('error', error => broadcast(window, { status: 'error', message: error.message }));
        } catch { logger.warn('DesktopUpdater', 'Update feed configuration is invalid'); }
    }
    const initial = setTimeout(() => { void checkForDesktopUpdates(window); }, 8000);
    if (timer) clearInterval(timer);
    timer = setInterval(() => { void checkForDesktopUpdates(window); }, 15 * 60 * 1000);
    window.once('closed', () => { clearTimeout(initial); clearInterval(timer); });
}
