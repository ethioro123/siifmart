import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openAuthorizedCashDrawer } from '../../electron/authorizedDrawer';
import { openCashDrawer } from '../../electron/printer';

vi.mock('../../electron/printer', () => ({ openCashDrawer: vi.fn() }));

const approval = '00000000-0000-4000-8000-000000000001';
const fetchMock = vi.fn();

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.invalid');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-public-key');
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

describe('Electron cash drawer authorization', () => {
    it('sends a printer command only after the trusted server confirms consumption', async () => {
        fetchMock.mockResolvedValue({ ok: true, json: async () => true });
        vi.mocked(openCashDrawer).mockResolvedValue({ success: true });

        await expect(openAuthorizedCashDrawer(approval, 'no_sale_drawer_kick', 'test-session-token'))
            .resolves.toEqual({ success: true });
        expect(fetchMock).toHaveBeenCalledWith(
            new URL('https://project.example.invalid/rest/v1/rpc/consume_pos_drawer_or_void'),
            expect.objectContaining({
                redirect: 'error',
                body: JSON.stringify({ p_id: approval, p_type: 'no_sale_drawer_kick' })
            })
        );
        expect(openCashDrawer).toHaveBeenCalledTimes(1);
    });

    it('keeps the hardware idle when authorization is denied or unavailable', async () => {
        fetchMock.mockResolvedValueOnce({ ok: true, json: async () => false })
            .mockRejectedValueOnce(new Error('network unavailable'));
        await expect(openAuthorizedCashDrawer(approval, 'cash_sale', 'test-session-token')).resolves.toMatchObject({ success: false });
        await expect(openAuthorizedCashDrawer(approval, 'cash_sale', 'test-session-token')).resolves.toMatchObject({ success: false });
        await expect(openAuthorizedCashDrawer(approval, 'cart_void', 'test-session-token')).resolves.toMatchObject({ success: false });
        expect(openCashDrawer).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});
