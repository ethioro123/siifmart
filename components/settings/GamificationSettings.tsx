import { useState } from 'react';
import { Building2, Store, Warehouse } from 'lucide-react';
import { getCountryProfile } from '../../utils/localization';
import { useData } from '../../contexts/DataContext';
import { useGamificationSettingsMutation } from '../../hooks/useGamificationSettingsMutation';
import { useGamificationState } from './gamification/hooks/useGamificationState';
import { GamificationProvider } from './gamification/GamificationContext';
import { WarehouseTab } from './gamification/WarehouseTab';
import { WarehouseRuleModal } from './gamification/WarehouseRuleModal';
import { BonusTierModal } from './gamification/BonusTierModal';
import { StoreCommissionSettings } from './gamification/StoreCommissionSettings';

const programs = [
    { id: 'store', label: 'Stores', key: 'posBonusEnabled', Icon: Store },
    { id: 'warehouse', label: 'Warehouses', key: 'bonusEnabled', Icon: Warehouse },
    { id: 'dc', label: 'Distribution centers', key: 'dcPointsEnabled', Icon: Building2 },
] as const;

function OperationsPointsSettings({ distributionCenter }: { distributionCenter: boolean }) {
    const state = useGamificationState(distributionCenter);
    return (
        <GamificationProvider value={state}>
            <WarehouseTab distributionCenter={distributionCenter} />
            <div className="flex justify-end">
                <button type="button" onClick={state.handleSave} disabled={!state.canSave || state.isSaving}
                    className="min-h-11 rounded-xl bg-[var(--theme-primary)] px-4 text-sm font-semibold text-[var(--theme-primary-text)] disabled:opacity-50">
                    {state.isSaving ? 'Saving rules…' : 'Save rules'}
                </button>
            </div>
            <BonusTierModal />
            <WarehouseRuleModal />
        </GamificationProvider>
    );
}

export default function GamificationSettings() {
    const [program, setProgram] = useState<(typeof programs)[number]['id']>('store');
    const { effectiveCountry, settings } = useData();
    const { save, canSave } = useGamificationSettingsMutation();
    const country = effectiveCountry || settings.country;
    const activeCountry = country ?? 'ET';
    const countryProfile = getCountryProfile(activeCountry);
    const config = country ? settings.countryConfigs?.[country] : undefined;

    return (
        <div className="space-y-5">
            <div>
                <h2 className="text-lg font-semibold text-[var(--theme-text-primary)]">Points &amp; bonuses</h2>
                <p className="text-sm text-[var(--theme-text-secondary)]">
                    {countryProfile.name} ({activeCountry}) · Turn earning on or off by workplace.
                </p>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
                {programs.map(({ id, label, key, Icon }) => {
                    const enabled = config?.[key] !== false;
                    return (
                        <div key={id} className="ui-card flex flex-col gap-3 p-4">
                            <div className="flex min-h-11 items-center gap-3">
                                <Icon size={18} aria-hidden />
                                <h3 className="flex-1 text-sm font-semibold">{label}</h3>
                                <button type="button" role="switch" aria-checked={enabled} aria-label={label + ' points'}
                                    disabled={!country || !canSave || save.isPending}
                                    onClick={() => country && save.mutate({ country, section: 'participation', changes: { [key]: !enabled } })}
                                    className="min-h-11 min-w-14 rounded-lg border border-[var(--theme-border)] px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-60">
                                    {enabled ? 'On' : 'Off'}
                                </button>
                            </div>
                            <button type="button" aria-pressed={program === id} onClick={() => setProgram(id)}
                                className="min-h-11 rounded-lg border border-[var(--theme-border)] px-3 text-sm aria-pressed:border-[var(--theme-accent)] aria-pressed:bg-[var(--theme-bg-subtle)] focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">
                                Edit {label.toLowerCase()} rules
                            </button>
                        </div>
                    );
                })}
            </div>
            {program === 'store'
                ? <StoreCommissionSettings key={country} />
                : <OperationsPointsSettings key={country + program} distributionCenter={program === 'dc'} />}
        </div>
    );
}
