import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { useLanguage } from '../../contexts/LanguageContext';

interface Props {
  queueBreakdown?: Record<string, number>;
  onSelectQueue?: (key: string) => void;
}

const workflows = [
  ['RECEIVE', 'queueReceive'], ['PUTAWAY', 'queuePutaway'], ['PICK', 'queuePick'],
  ['PACK', 'queuePack'], ['DISPATCH', 'queueDispatch'], ['TRANSFER', 'queueTransfer'],
  ['COUNT', 'queueCount'], ['WASTE', 'queueWaste'], ['RETURNS', 'queueReturns'],
  ['REPLENISH', 'queueReplenish'],
] as const;

export function OperationalThroughputCard({ queueBreakdown, onSelectQueue }: Props) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const total = Object.values(queueBreakdown || {}).reduce((sum, count) => sum + (Number(count) || 0), 0);
  const openQueue = (key: string) => onSelectQueue ? onSelectQueue(key) : navigate(`/wms-ops?tab=${key}`);

  return <section className={dashboardPanelClass} aria-labelledby="wms-queue-title">
    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
      <div>
        <h2 id="wms-queue-title" className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)]">{t('warehouse.dashboard.queueTitle')}</h2>
        <p className="mt-1 text-xs sm:text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.queueDescription')}</p>
      </div>
      <span className="text-xs font-medium text-[var(--theme-text-secondary)] tabular-nums">{t('warehouse.dashboard.activeTasks', { count: total })}</span>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-x-4">
      {workflows.map(([key, label]) => key === 'DISPATCH'
        ? <div key={key} className="flex min-h-12 min-w-0 items-center justify-between gap-3 border-t border-[var(--theme-border)] py-2">
          <span className="min-w-0 text-sm font-medium break-words">{t(`warehouse.dashboard.${label}`)}</span>
          <strong className="shrink-0 text-sm tabular-nums">{queueBreakdown?.[key] ?? 0}</strong>
        </div>
        : <button type="button" key={key} onClick={() => openQueue(key)}
          className="flex min-h-12 min-w-0 items-center justify-between gap-3 border-t border-[var(--theme-border)] py-2 text-left hover:text-[var(--theme-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] rounded-sm transition-colors">
          <span className="min-w-0 text-sm font-medium break-words">{t(`warehouse.dashboard.${label}`)}</span>
          <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums"><strong>{queueBreakdown?.[key] ?? 0}</strong><ArrowRight size={14} className="text-[var(--theme-text-muted)]" aria-hidden="true" /></span>
        </button>)}
    </div>
  </section>;
}

export default OperationalThroughputCard;
