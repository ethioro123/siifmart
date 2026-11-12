export type TerminalPlatform = 'web' | 'windows' | 'macos' | 'linux' | 'android' | 'ios';
export type ReleaseChannel = 'internal' | 'pilot' | 'canary' | 'stable';
export type TerminalStatus = 'active' | 'draining' | 'revoked';

export const TERMINAL_KEY_STORAGE = 'siifmart_terminal_key_v1';
export const POS_LOCAL_SCHEMA_VERSION = 4;

let inMemoryTerminalKey: string | null = null;

interface CapacitorWindowShape {
    Capacitor?: {
        getPlatform?: () => string;
        isNativePlatform?: () => boolean;
    };
    AndroidNative?: unknown;
}

function generateUuidV4Fallback(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0'));
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

/**
 * Returns a durable, non-secret terminal identifier persisted per device/browser profile.
 */
export function getOrCreateTerminalKey(): string {
    if (typeof window === 'undefined') {
        if (!inMemoryTerminalKey) inMemoryTerminalKey = `term-${generateUuidV4Fallback()}`;
        return inMemoryTerminalKey;
    }

    try {
        const existing = window.localStorage.getItem(TERMINAL_KEY_STORAGE)?.trim();
        if (existing) {
            inMemoryTerminalKey = existing;
            return existing;
        }
        const created = `term-${generateUuidV4Fallback()}`;
        window.localStorage.setItem(TERMINAL_KEY_STORAGE, created);
        inMemoryTerminalKey = created;
        return created;
    } catch {
        if (!inMemoryTerminalKey) inMemoryTerminalKey = `term-${generateUuidV4Fallback()}`;
        return inMemoryTerminalKey;
    }
}

export function detectTerminalPlatform(): TerminalPlatform {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        return 'web';
    }
    const win = window as unknown as CapacitorWindowShape & { electronAPI?: { isElectron?: boolean } };
    const capPlatform = win.Capacitor?.getPlatform?.()?.toLowerCase();
    if (capPlatform === 'android') return 'android';
    if (capPlatform === 'ios') return 'ios';

    const ua = (navigator.userAgent || '').toLowerCase();
    if (!win.electronAPI && (Boolean(win.AndroidNative) || ua.includes('android'))) {
        return 'android';
    }
    if (!win.electronAPI && /iphone|ipad|ipod/.test(ua)) {
        return 'ios';
    }
    if (ua.includes('windows') || ua.includes('win32') || ua.includes('win64')) {
        return 'windows';
    }
    if (ua.includes('mac os') || ua.includes('macintosh')) {
        return 'macos';
    }
    if (ua.includes('linux')) {
        return 'linux';
    }
    return 'web';
}

export function getTerminalDeviceLabel(): string {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        return 'Server Session';
    }
    const win = window as unknown as { electronAPI?: { isElectron?: boolean } };
    const platform = detectTerminalPlatform();
    const isDesktop = Boolean(win.electronAPI?.isElectron);

    switch (platform) {
        case 'android':
            return 'Android Handheld / POS';
        case 'ios':
            return 'iOS Mobile';
        case 'windows':
            return isDesktop ? 'Windows Desktop POS' : 'Windows Web Terminal';
        case 'macos':
            return isDesktop ? 'macOS Desktop' : 'macOS Web Terminal';
        case 'linux':
            return isDesktop ? 'Linux Desktop' : 'Linux Web Terminal';
        default:
            return 'Web Browser Terminal';
    }
}

function parseSemverParts(version: string): [number, number, number] | null {
    const cleaned = version.trim().replace(/^v/i, '').split('-')[0];
    if (!cleaned || !/^\d+(\.\d+){0,2}$/.test(cleaned)) {
        return null;
    }
    const parts = cleaned.split('.').map(n => Number.parseInt(n, 10));
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function compareSemver(left: string, right: string): number {
    const a = parseSemverParts(left);
    const b = parseSemverParts(right);
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;

    for (let i = 0; i < 3; i++) {
        if (a[i] > b[i]) return 1;
        if (a[i] < b[i]) return -1;
    }
    return 0;
}

export function isVersionSupported(currentVersion: string, minSupportedVersion: string): boolean {
    if (!currentVersion || currentVersion === 'development' || currentVersion === '0.0.0-dev') {
        return true;
    }
    const currentParsed = parseSemverParts(currentVersion);
    const minParsed = parseSemverParts(minSupportedVersion);
    if (!currentParsed || !minParsed) {
        return true;
    }
    return compareSemver(currentVersion, minSupportedVersion) >= 0;
}

export function resetTerminalIdentityForTests(): void {
    inMemoryTerminalKey = null;
}
