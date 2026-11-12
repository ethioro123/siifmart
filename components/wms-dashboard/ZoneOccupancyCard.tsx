import React from 'react';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { useLanguage } from '../../contexts/LanguageContext';
import type { WarehouseAnalytics } from '../../hooks/useWarehouseDashboardMetrics';

interface Props {
  warehouseMetrics: WarehouseAnalytics;
  fastMovers: WarehouseAnalytics['fast_movers'];
}

export function ZoneOccupancyCard({ warehouseMetrics, fastMovers }: Props) {
  const { t } = useLanguage();
  const zones = warehouseMetrics.zone_data || [];
  return <section className={`${dashboardPanelClass} min-w-0`} aria-labelledby="wms-zones-title">
    <h2 id="wms-zones-title" className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)]">{t('warehouse.dashboard.zonesTitle')}</h2>
    <p className="mt-1 text-xs sm:text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.zonesDescription')}</p>
    <div className="mt-5 space-y-4">
      {zones.length === 0 ? <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.noZones')}</p> : zones.slice(0, 4).map(zone => {
        const capacity = Number(zone.capacity);
        const occupied = Number(zone.occupied);
        const measurable = zone.capacity != null && zone.occupied != null && Number.isFinite(capacity) && capacity > 0 && Number.isFinite(occupied) && occupied >= 0;
        const percent = measurable ? Math.round((occupied / capacity) * 100) : null;
        return <div key={zone.id} className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium break-words min-w-0">{zone.name}</span>
            <span className="tabular-nums text-[var(--theme-text-secondary)]">{percent == null ? t('warehouse.dashboard.capacityUnavailable') : t('warehouse.dashboard.occupiedPercent', { percent })}</span>
          </div>
          {zone.temperature && <p className="mt-0.5 text-xs text-[var(--theme-text-secondary)] break-words">{t('warehouse.dashboard.temperature', { value: zone.temperature })}</p>}
          {percent != null && <div className="mt-2 h-2 rounded-full bg-[var(--theme-bg-subtle)] overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)} aria-valuetext={t('warehouse.dashboard.occupiedPercent', { percent })} aria-label={zone.name}>
            <div className={`h-full rounded-full ${percent >= 90 ? 'bg-[var(--theme-status-danger)]' : percent >= 75 ? 'bg-[var(--theme-status-warning)]' : 'bg-[var(--chart-series-1)]'}`} style={{ width: `${Math.min(100, percent)}%` }} />
          </div>}
        </div>;
      })}
    </div>
    <div className="mt-6 border-t border-[var(--theme-border)] pt-4">
      <h3 className="text-sm font-semibold">{t('warehouse.dashboard.fastMoversTitle')}</h3>
      <p className="mt-1 text-xs text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.fastMoversDescription')}</p>
      {fastMovers.length === 0 ? <p className="mt-4 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.noFastMovers')}</p> : <ol className="mt-3 divide-y divide-[var(--theme-border)]">
        {fastMovers.slice(0, 3).map((item, index) => <li key={`${item.name}-${index}`} className="flex min-w-0 items-start justify-between gap-3 py-2 text-sm">
          <span className="min-w-0 break-words"><span className="mr-2 text-[var(--theme-text-muted)] tabular-nums">{index + 1}.</span>{item.name}</span>
          <strong className="shrink-0 tabular-nums">{t('warehouse.dashboard.movedUnits', { count: item.moved })}</strong>
        </li>)}
      </ol>}
    </div>
  </section>;
}

export default ZoneOccupancyCard;
