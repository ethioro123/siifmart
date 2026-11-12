import React from 'react';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { useLanguage } from '../../contexts/LanguageContext';
import type { Site, WorkerPoints } from '../../types';

interface Props {
  siteLeaderboard: WorkerPoints[];
  activeSite: Site;
  pointsAvailable: boolean;
}

export function DashboardLeaderboard({ siteLeaderboard, activeSite, pointsAvailable }: Props) {
  const { t } = useLanguage();
  return <section className={`${dashboardPanelClass} min-w-0`} aria-labelledby="wms-leaderboard-title">
    <h3 id="wms-leaderboard-title" className="text-base font-semibold">{t('warehouse.dashboard.weeklyRecognition')}</h3>
    <p className="mt-1 text-xs sm:text-sm text-[var(--theme-text-secondary)] break-words">{t('warehouse.dashboard.pointsAtSite', { site: activeSite.name })}</p>
    {!pointsAvailable ? <p className="mt-4 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.pointsAtActiveSite')}</p> : siteLeaderboard.length === 0 ? <p className="mt-4 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.noPointsThisWeek')}</p> : <ol className="mt-4 divide-y divide-[var(--theme-border)]">
      {siteLeaderboard.map((worker, index) => <li key={worker.id} className="flex min-w-0 items-center gap-3 py-3">
        <span className="w-7 shrink-0 text-sm tabular-nums text-[var(--theme-text-secondary)]">{index + 1}.</span>
        <span className="min-w-0 flex-1 break-words text-sm font-medium">{worker.employeeName}</span>
        <span className="shrink-0 text-sm tabular-nums font-semibold">{t('warehouse.dashboard.points', { count: worker.weeklyPoints })}</span>
      </li>)}
    </ol>}
  </section>;
}

export default DashboardLeaderboard;
