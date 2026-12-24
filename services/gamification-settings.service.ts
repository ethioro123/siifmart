import { supabase } from '../lib/supabase';
import type { SystemConfig } from '../types';
import type { Country } from '../utils/localization';

export type BonusSettingsSection = 'warehouse' | 'pos' | 'dc' | 'store' | 'participation';

export async function saveCountryBonusSettings(
    country: Country,
    section: BonusSettingsSection,
    changes: Partial<SystemConfig>,
): Promise<Partial<SystemConfig>> {
    const { data, error } = await supabase.rpc('save_country_bonus_settings', {
        p_country: country,
        p_section: section,
        p_changes: changes,
    });
    if (error) throw new Error(error.message);
    if (!data || typeof data !== 'object' || Array.isArray(data)
        || Object.keys(changes).some(key => !Object.hasOwn(data, key))) {
        throw new Error('Bonus settings save was not confirmed.');
    }
    return data;
}
