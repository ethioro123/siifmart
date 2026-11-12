import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ClipboardList, PackageCheck, Truck } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { METRIC_ROUTES } from '../../utils/metrics';
import type { WarehouseAnalytics } from '../../hooks/useWarehouseDashboardMetrics';

export interface WarehouseMetricsData {
  totalRevenue: number;
  active_alerts: number;
  inboundPOs: number;
  pendingPicks: number;
  completedJobs: number;
  criticalPicks: number;
  avgCycleTime: string | number;
  pickAccuracy: string;
}

export function WarehouseCommandDeck({ metrics }: { metrics: WarehouseAnalytics; dateRange?: string }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const cards = [
    { label: t('warehouse.dashboard.openPOs'), value: metrics.inbound_pos, detail: t('warehouse.dashboard.currentOpenPOs'), icon: Truck, route: METRIC_ROUTES.procurement },
    { label: t('warehouse.dashboard.pendingPicks'), value: metrics.job_stats.pending_picks, detail: t('warehouse.dashboard.currentPickQueue'), icon: ClipboardList, route: METRIC_ROUTES.picks },
    { label: t('warehouse.dashboard.activeExceptions'), value: metrics.active_alerts, detail: t('warehouse.dashboard.criticalOrDiscrepant'), icon: AlertTriangle, route: METRIC_ROUTES.wms },
    { label: t('warehouse.dashboard.completedJobs'), value: metrics.job_stats.completed, detail: t('warehouse.dashboard.selectedPeriod'), icon: PackageCheck, route: METRIC_ROUTES.wms },
  ];

  return <section className="ui-panel p-4 sm:p-6" aria-label={t('warehouse.dashboard.overview')}>
    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
      <h2 className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)]">{t('warehouse.dashboard.overview')}</h2>
      <p className="text-xs text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.currentAndPeriodNote')}</p>
    </div>
    <div className="grid grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-4 divide-y min-[360px]:divide-y-0 divide-[var(--theme-border)]">
      {cards.map(card => <button key={card.label} type="button" onClick={() => navigate(card.route)}
        className="min-w-0 min-h-24 p-3 text-left rounded-xl hover:bg-[var(--theme-bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] transition-colors">
        <div className="flex items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
          <card.icon size={16} className="shrink-0" aria-hidden="true" />
          <span className="break-words">{card.label}</span>
        </div>
        <strong className="block mt-2 text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{Number.isFinite(card.value) ? card.value.toLocaleString() : '—'}</strong>
        <span className="block mt-1 text-xs text-[var(--theme-text-secondary)] break-words">{card.detail}</span>
      </button>)}
    </div>
  </section>;
}

export default WarehouseCommandDeck;
