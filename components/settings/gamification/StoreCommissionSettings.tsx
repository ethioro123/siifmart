import { useData } from '../../../contexts/DataContext';
import { useGamificationSettingsMutation } from '../../../hooks/useGamificationSettingsMutation';
import { useSettingsDraft } from '../../../hooks/useSettingsDraft';
import { getCountryProfile } from '../../../utils/localization';

export function StoreCommissionSettings() {
    const { settings, effectiveCountry } = useData();
    const { save, canSave } = useGamificationSettingsMutation();
    const country = effectiveCountry || settings.country;
    const config = country ? settings.countryConfigs?.[country] : undefined;
    const currency = getCountryProfile(country || 'ET').currencyCode;
    const profit = useSettingsDraft(config?.storeProfitPerPoint ?? 100);
    const rate = useSettingsDraft(config?.storeCommissionPerPoint ?? 0);
    const share = useSettingsDraft(config?.storeManagerShare ?? 35);

    return (
        <form className="ui-card space-y-4 p-4" onSubmit={event => {
            event.preventDefault();
            if (!country) return;
            save.mutate({ country, section: 'store', changes: {
                posBonusEnabled: config?.posBonusEnabled !== false,
                storeProfitPerPoint: profit.value,
                storeCommissionPerPoint: rate.value,
                storeManagerShare: share.value,
            } }, { onSuccess: () => {
                profit.acknowledge(profit.value);
                rate.acknowledge(rate.value);
                share.acknowledge(share.value);
            } });
        }}>
            <h3 className="font-semibold">Store commission rules</h3>
            <div className="grid gap-3 sm:grid-cols-3">
                {[
                    { label: `Profit needed for one point (${currency})`, draft: profit, min: 1, max: 9_999_999 },
                    { label: `Commission per point (${currency})`, draft: rate, min: 0, max: 9_999 },
                    { label: 'Manager share (%)', draft: share, min: 0, max: 100 },
                ].map(({ label, draft, min, max }) => (
                    <label key={label} className="space-y-1 text-sm">
                        <span>{label}</span>
                        <input type="number" required min={min} max={max} step={1} value={draft.value}
                            disabled={save.isPending || !canSave}
                            onChange={event => draft.setValue(event.currentTarget.valueAsNumber)}
                            className="block min-h-11 w-full rounded-lg border border-[var(--theme-input-border)] bg-[var(--theme-input-bg)] px-3 focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" />
                    </label>
                ))}
            </div>
            <p className="text-sm text-[var(--theme-text-secondary)]">
                At these rates, {profit.value || 0} {currency} of eligible profit earns one point and adds {rate.value || 0} {currency}
                {' '}to the estimated pool. The manager share is {share.value || 0}% and the team share is {100 - (share.value || 0)}%.
            </p>
            <button type="submit" disabled={!canSave || save.isPending}
                className="min-h-11 rounded-xl bg-[var(--theme-primary)] px-4 text-sm font-semibold text-[var(--theme-primary-text)] disabled:opacity-50">
                {save.isPending ? 'Saving rules…' : 'Save store rules'}
            </button>
        </form>
    );
}
