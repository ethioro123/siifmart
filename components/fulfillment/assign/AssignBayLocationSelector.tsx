import React from 'react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { WarehouseZone } from '../../../types';

interface AssignBayLocationSelectorProps {
    bayConfig: { zone: string; aisle: string; bay: string };
    setBayConfig: (val: { zone: string; aisle: string; bay: string }) => void;
    zoneLetters: string[];
    maxAisles: number;
    maxBays: number;
    zones?: WarehouseZone[];
}

export const AssignBayLocationSelector: React.FC<AssignBayLocationSelectorProps> = ({
    bayConfig,
    setBayConfig,
    zoneLetters,
    maxAisles,
    maxBays,
    zones = []
}) => {
    const { t } = useLanguage();
    return (
        <div className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-3">
            <div>
                <label className="text-xs uppercase font-semibold text-[var(--theme-text-secondary)] mb-1.5 flex items-center justify-between">
                    <span>{t('warehouse.zoneFieldLabel', { min: zoneLetters[0] || 'A', max: zoneLetters[zoneLetters.length - 1] || 'Z' })}</span>
                    {zoneLetters.length > 0 && (
                        <span className="text-[10px] font-bold text-[var(--theme-accent)] bg-[var(--theme-accent)]/10 px-1.5 py-0.5 rounded">
                            {zoneLetters.length}
                        </span>
                    )}
                </label>
                <select
                    title={t('warehouse.zoneTitle')}
                    aria-label={t('warehouse.zoneTitle')}
                    disabled={!zoneLetters.length}
                    className="w-full bg-[var(--theme-bg-app)] border border-[var(--theme-border)] rounded-xl p-3 text-[var(--theme-text-primary)] text-sm font-semibold min-h-[44px] outline-none cursor-pointer focus:ring-2 focus:ring-[var(--theme-accent)]/30 transition-all disabled:opacity-50"
                    value={bayConfig.zone}
                    onChange={(e) => setBayConfig({ ...bayConfig, zone: e.target.value })}
                >
                    {zoneLetters.map(z => {
                        const matched = zones.find(item => {
                            const letter = item.name.trim().toUpperCase().match(/^(?:ZONE\s+)?([A-Z])(?:$|[\s-])/)?.[1];
                            return letter === z;
                        });
                        return <option key={z} value={z}>{matched?.name || z}</option>;
                    })}
                </select>
            </div>
            <div>
                <label className="text-xs uppercase font-semibold text-[var(--theme-text-secondary)] mb-1.5 block">
                    {t('warehouse.aisleFieldLabel', { max: maxAisles })}
                </label>
                <select
                    title={t('warehouse.aisleTitle')}
                    aria-label={t('warehouse.aisleTitle')}
                    className="w-full bg-[var(--theme-bg-app)] border border-[var(--theme-border)] rounded-xl p-3 text-[var(--theme-text-primary)] text-sm font-semibold min-h-[44px] outline-none cursor-pointer focus:ring-2 focus:ring-[var(--theme-accent)]/30 transition-all"
                    value={bayConfig.aisle}
                    onChange={(e) => setBayConfig({ ...bayConfig, aisle: e.target.value })}
                >
                    {Array.from({ length: maxAisles }, (_, i) => {
                        const val = (i + 1).toString().padStart(2, '0');
                        return <option key={val} value={val}>{val}</option>;
                    })}
                </select>
            </div>
            <div>
                <label className="text-xs uppercase font-semibold text-[var(--theme-text-secondary)] mb-1.5 block">
                    {t('warehouse.bayFieldLabel', { max: maxBays })}
                </label>
                <select
                    title={t('warehouse.bayTitle')}
                    aria-label={t('warehouse.bayTitle')}
                    className="w-full bg-[var(--theme-bg-app)] border border-[var(--theme-border)] rounded-xl p-3 text-[var(--theme-text-primary)] text-sm font-semibold min-h-[44px] outline-none cursor-pointer focus:ring-2 focus:ring-[var(--theme-accent)]/30 transition-all"
                    value={bayConfig.bay}
                    onChange={(e) => setBayConfig({ ...bayConfig, bay: e.target.value })}
                >
                    {Array.from({ length: maxBays }, (_, i) => {
                        const val = (i + 1).toString().padStart(2, '0');
                        return <option key={val} value={val}>{val}</option>;
                    })}
                </select>
            </div>
        </div>
    );
};
