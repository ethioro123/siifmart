import { describe, expect, it, vi } from 'vitest';
import { saveCountryBonusSettings } from '../../services/gamification-settings.service';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));

describe('country bonus settings persistence', () => {
    it('sends only the selected country and section and returns confirmed fields', async () => {
        const changes = { bonusEnabled: false, warehousePointRules: [] };
        rpc.mockResolvedValue({ data: changes, error: null });
        await expect(saveCountryBonusSettings('KE', 'warehouse', changes)).resolves.toEqual(changes);
        expect(rpc).toHaveBeenCalledWith('save_country_bonus_settings', {
            p_country: 'KE', p_section: 'warehouse', p_changes: changes,
        });
    });
    it('rejects an incomplete confirmation', async () => {
        rpc.mockResolvedValue({ data: {}, error: null });
        await expect(saveCountryBonusSettings('ET', 'pos', { posBonusEnabled: true }))
            .rejects.toThrow('not confirmed');
    });
});
