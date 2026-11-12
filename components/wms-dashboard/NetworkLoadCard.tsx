import React from 'react';
import { ArrowRight, ClipboardCheck, PackagePlus } from 'lucide-react';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { useLanguage } from '../../contexts/LanguageContext';

interface Props {
  onQuickAction: (action: 'receive' | 'cycle') => void;
  activeJobs?: number;
  completedJobs?: number;
}

export function NetworkLoadCard({ onQuickAction, activeJobs, completedJobs }: Props) {
  const { t } = useLanguage();
  return <section className={`${dashboardPanelClass} min-w-0 flex flex-col`} aria-labelledby="wms-work-title">
    <h2 id="wms-work-title" className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)]">{t('warehouse.dashboard.workTitle')}</h2>
    <p className="mt-1 text-xs sm:text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.workDescription')}</p>
    <dl className="mt-5 grid grid-cols-2 gap-3 border-y border-[var(--theme-border)] py-4">
      <div className="min-w-0"><dt className="text-xs text-[var(--theme-text-secondary)] break-words">{t('warehouse.dashboard.activeJobsNow')}</dt><dd className="mt-1 text-xl sm:text-2xl font-semibold tabular-nums">{activeJobs ?? '—'}</dd></div>
      <div className="min-w-0"><dt className="text-xs text-[var(--theme-text-secondary)] break-words">{t('warehouse.dashboard.completedSelectedPeriod')}</dt><dd className="mt-1 text-xl sm:text-2xl font-semibold tabular-nums">{completedJobs ?? '—'}</dd></div>
    </dl>
    <div className="mt-auto pt-4 space-y-2">
      <button type="button" onClick={() => onQuickAction('receive')} className="ui-action ui-action--primary w-full min-h-11 flex items-center justify-between gap-3 text-left">
        <span className="inline-flex min-w-0 items-center gap-2"><PackagePlus size={16} className="shrink-0" aria-hidden="true" /><span className="break-words">{t('warehouse.dashboard.openReceiving')}</span></span><ArrowRight size={16} className="shrink-0" aria-hidden="true" />
      </button>
      <button type="button" onClick={() => onQuickAction('cycle')} className="ui-action ui-action--secondary w-full min-h-11 flex items-center justify-between gap-3 text-left">
        <span className="inline-flex min-w-0 items-center gap-2"><ClipboardCheck size={16} className="shrink-0" aria-hidden="true" /><span className="break-words">{t('warehouse.dashboard.openCounting')}</span></span><ArrowRight size={16} className="shrink-0" aria-hidden="true" />
      </button>
    </div>
  </section>;
}

export default NetworkLoadCard;
