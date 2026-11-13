import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: mock }));
vi.mock('../../utils/terminalIdentity', () => ({ getOrCreateTerminalKey: () => 'terminal-key' }));
import { authorizeReleaseActivation } from '../../services/release-activation.service';
beforeEach(() => vi.clearAllMocks());
describe('fresh release activation authorization', () => {
    it('requires an explicit matching server version', async () => {
        mock.rpc.mockResolvedValueOnce({ data: { allowed: true, version: '3.6.3' }, error: null });
        expect(await authorizeReleaseActivation('site', '3.6.3')).toBe(true);
        expect(mock.rpc).toHaveBeenCalledWith('authorize_terminal_update', { p_terminal_key: 'terminal-key', p_site_id: 'site', p_version: '3.6.3' });
        mock.rpc.mockResolvedValueOnce({ data: { allowed: true, version: '3.6.4' }, error: null });
        expect(await authorizeReleaseActivation('site', '3.6.3')).toBe(false);
    });
    it('does not authorize an offline, denied or malformed response', async () => {
        mock.rpc.mockResolvedValueOnce({ data: { allowed: false }, error: null });
        expect(await authorizeReleaseActivation('site', '3.6.3')).toBe(false);
        mock.rpc.mockResolvedValueOnce({ data: null, error: new Error('Network unavailable') });
        await expect(authorizeReleaseActivation('site', '3.6.3')).rejects.toThrow('Network unavailable');
    });
});
