import React from 'react';
import { AlertTriangle, Box, Thermometer, UserPlus } from 'lucide-react';
import DateRangeSelector, { DateRangeOption } from '../DateRangeSelector';
import { DashboardHeader, dashboardControlClass } from '../dashboard/shared/DashboardLayout';
import { useLanguage } from '../../contexts/LanguageContext';
import type { Site } from '../../types';

interface WMSHeaderBarProps {
  embedded?: boolean;
  countryProfile: { name: string };
  activeCountry: string;
  refreshing: boolean;
  isCurrentSiteWarehouse: boolean;
  effectiveWarehouse: Partial<Site> | null;
  countryWarehouses: Site[];
  onSelectWarehouse: (id: string) => void;
  activeAlerts?: number;
  coldZone?: { name: string; temperature?: string } | null;
  totalZonesCount?: number;
  canOnboard: boolean;
  onOpenOnboardModal: () => void;
  dateRange: DateRangeOption;
  onDateRangeChange: (range: DateRangeOption) => void;
}

export const WMSHeaderBar: React.FC<WMSHeaderBarProps> = ({ embedded = false, countryProfile, activeCountry, refreshing, isCurrentSiteWarehouse, effectiveWarehouse, countryWarehouses, onSelectWarehouse, activeAlerts, coldZone, totalZonesCount, canOnboard, onOpenOnboardModal, dateRange, onDateRangeChange }) => {
    const { t } = useLanguage();
    const actions=<>
            {!isCurrentSiteWarehouse && countryWarehouses.length > 1 && <select aria-label={t('warehouse.dashboard.selectWarehouse')} value={effectiveWarehouse?.id || ''} onChange={event => onSelectWarehouse(event.target.value)} className={`${dashboardControlClass} min-w-0 max-w-full bg-[var(--theme-bg-card)]`}>{countryWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select>}
            {activeAlerts !== undefined && <span className="inline-flex min-w-0 items-center gap-2 text-sm text-[var(--theme-text-secondary)]"><AlertTriangle size={16} className="shrink-0" aria-hidden="true" />{t('warehouse.dashboard.activeAlerts', { count: activeAlerts })}</span>}
            {totalZonesCount !== undefined && <span className="inline-flex min-w-0 items-center gap-2 text-sm text-[var(--theme-text-secondary)]">{coldZone ? <Thermometer size={16} className="shrink-0" aria-hidden="true" /> : <Box size={16} className="shrink-0" aria-hidden="true" />}{coldZone ? `${coldZone.name}: ${coldZone.temperature || t('warehouse.dashboard.coldChain')}` : t('warehouse.dashboard.storageZones', { count: totalZonesCount })}</span>}
            {canOnboard && <button type="button" onClick={onOpenOnboardModal} className={`${dashboardControlClass} min-w-0 max-w-full`}><UserPlus size={16} className="shrink-0" aria-hidden="true" />{t('warehouse.dashboard.onboardTalent')}</button>}
            <DateRangeSelector value={dateRange} onChange={onDateRangeChange} />
    </>;
    if(embedded)return <section className="space-y-3"><div><h2 className="text-lg font-semibold">{t('warehouse.dashboard.performanceTitle')}</h2><p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{effectiveWarehouse?.name || t('warehouse.dashboard.unavailableFacility')}</p></div><div className="flex flex-wrap items-center gap-3 min-w-0">{actions}</div></section>;
    return <DashboardHeader title={t('warehouse.dashboard.operationsTitle')} description={`${effectiveWarehouse?.name || t('warehouse.dashboard.unavailableFacility')} · ${countryProfile.name} (${activeCountry})${refreshing ? ` · ${t('warehouse.dashboard.synchronizing')}` : ''}`} actions={actions}/>;
};
export default WMSHeaderBar;
