import React from 'react';
import { useSettingsDraft } from '../../hooks/useSettingsDraft';
import { Smartphone, Shield, Save } from 'lucide-react';
import { GlassCard, SectionHeader } from './POSSettingsUI';
import { SystemConfig } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';
import { useData } from '../../contexts/DataContext';
import { getEffectiveCountry } from '../../utils/localization';
import { KenyaGatewaysPanel, MobileGatewaysFormState } from './pos/KenyaGatewaysPanel';
import { EthiopiaGatewaysPanel } from './pos/EthiopiaGatewaysPanel';

interface MobileGatewaysSettingsCardProps {
    settings?: Partial<SystemConfig>;
    onSave: (updates: Partial<SystemConfig>) => Promise<void>;
    isSaving: boolean;
}

export function MobileGatewaysSettingsCard({
    settings,
    onSave,
    isSaving
}: MobileGatewaysSettingsCardProps) {
    const { t } = useLanguage();
    const { effectiveCountry } = useData();

    // ── INVISIBLE TENANCY & AUTOMATIC BACKGROUND ISOLATION (AGENTS.md Rule 8 / §6) ──
    // The active national gateway is automatically bound to the global active country.
    // No tenant switcher chips or partition toggles exist within this card.
    const activeCountry = effectiveCountry || getEffectiveCountry(settings);
    const isKenya = activeCountry === 'KE';
    // Local state for all mobile gateways
    const { value: form, setValue: setForm, acknowledge } = useSettingsDraft<MobileGatewaysFormState>({
        // Kenya M-Pesa Buy Goods Till
        mpesaTillEnabled: settings?.mpesaTillEnabled ?? true,
        mpesaTillNumber: settings?.mpesaTillNumber ?? '',
        mpesaTillName: settings?.mpesaTillName ?? '',

        // Kenya M-Pesa STK Push Express
        mpesaStkEnabled: settings?.mpesaStkEnabled ?? false,
        mpesaStkShortcode: settings?.mpesaStkShortcode ?? '',
        mpesaPasskey: '',
        mpesaConsumerKey: '',
        mpesaConsumerSecret: '',
        mpesaEnvironment: settings?.mpesaEnvironment || 'sandbox',

        // Kenya M-Pesa Paybill
        mpesaPaybillEnabled: settings?.mpesaPaybillEnabled ?? false,
        mpesaPaybillNumber: settings?.mpesaPaybillNumber ?? '',
        mpesaPaybillAccount: settings?.mpesaPaybillAccount ?? '',

        // Kenya Airtel Money
        airtelMoneyEnabled: settings?.airtelMoneyEnabled ?? true,
        airtelTillNumber: settings?.airtelTillNumber ?? '',
        airtelMerchantName: settings?.airtelMerchantName ?? '',

        // Ethiopia Gateways
        telebirrEnabled: settings?.telebirrEnabled ?? true,
        telebirrMerchantId: settings?.telebirrMerchantId ?? '',
        cbeBirrEnabled: settings?.cbeBirrEnabled ?? true,
        cbeBirrMerchantCode: settings?.cbeBirrMerchantCode ?? '',
    });

    const handleSave = async () => {
        try {
            const { telebirrEnabled, telebirrMerchantId, cbeBirrEnabled, cbeBirrMerchantCode, ...kenya } = form;
            const { mpesaStkEnabled, mpesaStkShortcode, mpesaPasskey, mpesaConsumerKey, mpesaConsumerSecret, mpesaEnvironment, ...manualKenya } = kenya;
            await onSave(isKenya ? manualKenya : { telebirrEnabled, telebirrMerchantId, cbeBirrEnabled, cbeBirrMerchantCode });
            acknowledge(form, { ...form, mpesaPasskey: '', mpesaConsumerSecret: '', mpesaConsumerKey: '' });
        } catch {
            // The mutation owns the error message. Keep entered values for retry.
        }
    };

    if (!['ET', 'KE'].includes(activeCountry)) return null;
    return (
        <GlassCard className="p-6 lg:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--theme-border)] pb-4">
                <SectionHeader
                    title="Mobile Money & Digital Payment Gateways"
                    desc={t('pos.gatewaySetup')}
                    icon={Smartphone}
                    compact
                />
            </div>

            {/* Content for the globally active national tenant — zero tenant switcher */}
            {isKenya ? (
                <KenyaGatewaysPanel
                    form={form}
                    setForm={setForm}
                />
            ) : (
                <EthiopiaGatewaysPanel
                    form={form}
                    setForm={setForm}
                />
            )}

            {/* ACTION FOOTER */}
            <div className="pt-6 border-t border-[var(--theme-border)] flex items-center justify-between">
                <div className="text-[11px] text-[var(--theme-text-secondary)] flex items-center gap-1.5">
                    <Shield size={14} className="text-[var(--theme-accent)] dark:text-[var(--theme-accent)] shrink-0" />
                    <span>{t('pos.gatewaySetup')}</span>
                </div>

                <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving}
                    className="h-10 px-5 bg-[var(--theme-accent)] dark:bg-[var(--theme-accent)] hover:opacity-90 active:scale-[0.98] text-[var(--theme-text-primary)] font-semibold rounded-xl text-xs flex items-center gap-2 shadow-xs cursor-pointer transition-all disabled:opacity-40"
                >
                    {isSaving ? <span className="w-4 h-4 border-2 border-[color-mix(in_srgb,var(--theme-border)_30%,transparent)] border-t-[var(--theme-border)] rounded-full animate-spin" /> : <Save size={15} />}
                    Save Gateways
                </button>
            </div>
        </GlassCard>
    );
}
