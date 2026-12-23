import { useMutation } from '@tanstack/react-query';
import { useData } from '../contexts/DataContext';
import { useStore } from '../contexts/CentralStore';
import { saveCountryBonusSettings, type BonusSettingsSection } from '../services/gamification-settings.service';
import type { SystemConfig } from '../types';
import type { Country } from '../utils/localization';

export function useGamificationSettingsMutation() {
    const { settings, applyConfirmedSettings } = useData();
    const { showToast, user } = useStore();
    const canSave = ['group_ceo', 'country_managing_director', 'country_operations_director'].includes(user?.role || '');
    const save = useMutation({
        mutationFn: async ({ country, section, changes }: {
            country: Country;
            section: BonusSettingsSection;
            changes: Partial<SystemConfig>;
        }) => {
            if (!canSave) throw new Error('This account cannot change country bonus settings.');
            const saved = await saveCountryBonusSettings(country, section, changes);
            applyConfirmedSettings({ ...settings, countryConfigs: { [country]: saved } }, country,
                Object.keys(changes) as Array<keyof SystemConfig>);
        },
        onError: error => showToast(error.message, 'error'),
        onSuccess: () => showToast('Bonus settings saved.', 'success'),
    });

    return { save, canSave };
}
