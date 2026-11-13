import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({
    handlers: new Map<string, (...args: unknown[]) => void>(),
    check: vi.fn(), install: vi.fn(), feed: vi.fn(), get: vi.fn(), request: vi.fn()
}));
vi.mock('electron', () => ({ app: { getVersion: () => '3.6.2', isPackaged: true } }));
vi.mock('electron-updater', () => ({ default: { autoUpdater: {
    checkForUpdates: mock.check, quitAndInstall: mock.install, setFeedURL: mock.feed,
    on: (event: string, handler: (...args: unknown[]) => void) => mock.handlers.set(event, handler)
} } }));
vi.mock('node:https', () => ({ default: { get: mock.get, request: mock.request } }));
vi.mock('../../utils/logger', () => ({ logger: { warn: vi.fn() } }));
describe('desktop update lifecycle', () => {
    beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); vi.unstubAllEnvs(); mock.handlers.clear(); });
    it('reports no configured update source without claiming up-to-date or reloading', async () => {
        vi.stubEnv('SIIFMART_UPDATE_FEED_URL', ''); vi.stubEnv('SIIFMART_DESKTOP_URL', ''); vi.stubEnv('VITE_DESKTOP_APP_URL', '');
        const updater = await import('../../electron/updater');
        expect((await updater.checkForDesktopUpdates(null)).status).toBe('idle');
        expect(await updater.applyDesktopUpdate(null)).toEqual({ applied: false });
    });
    it('reports an unreachable update source as an error', async () => {
        vi.stubEnv('SIIFMART_UPDATE_FEED_URL', ''); vi.stubEnv('SIIFMART_DESKTOP_URL', 'https://updates.example.invalid');
        mock.get.mockImplementation(() => { throw new Error('Connection failed'); });
        const updater = await import('../../electron/updater');
        expect((await updater.checkForDesktopUpdates(null)).status).toBe('error');
    });
    it('rejects insecure update locations', async () => {
        vi.stubEnv('SIIFMART_UPDATE_FEED_URL', 'http://updates.example.invalid');
        const updater = await import('../../electron/updater');
        expect((await updater.checkForDesktopUpdates(null)).status).toBe('error');
        expect(mock.check).not.toHaveBeenCalled();
    });
});
