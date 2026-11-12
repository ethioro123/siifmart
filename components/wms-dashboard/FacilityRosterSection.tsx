import React from 'react';
import { UserPlus } from 'lucide-react';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { useLanguage } from '../../contexts/LanguageContext';
import { getRoleDisplayName } from '../../utils/roleDisplay';
import type { Employee, Site, WorkerPoints } from '../../types';
import RosterManager from '../RosterManager';
import DashboardLeaderboard from './DashboardLeaderboard';

interface Props {
  canOnboard: boolean;
  onOpenOnboardModal: () => void;
  siteLeaderboard: WorkerPoints[];
  activeSite: Site;
  currentSiteId?: string;
  pointsAvailable: boolean;
  employees: Employee[];
}

export function FacilityRosterSection({ canOnboard, onOpenOnboardModal, siteLeaderboard, activeSite, currentSiteId, pointsAvailable, employees }: Props) {
  const { t } = useLanguage();
  const [rosterOpen, setRosterOpen] = React.useState(false);
  const team = employees.filter(employee => employee.siteId === activeSite.id || employee.site_id === activeSite.id);
  const isCurrentSite = currentSiteId === activeSite.id;
  return <section className="space-y-5" aria-labelledby="wms-team-title">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id="wms-team-title" className="text-lg font-semibold">{t('warehouse.dashboard.teamTitle')}</h2>
        <p className="mt-1 text-sm text-[var(--theme-text-secondary)] break-words">{t('warehouse.dashboard.teamScope', { site: activeSite.name, count: team.length })}</p>
      </div>
      {isCurrentSite && <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setRosterOpen(value => !value)} aria-expanded={rosterOpen} className="ui-action ui-action--secondary min-h-11">{t('warehouse.dashboard.manageRoster')}</button>
        {canOnboard && <button type="button" onClick={onOpenOnboardModal} className="ui-action ui-action--secondary min-h-11"><UserPlus size={16} aria-hidden="true" />{t('warehouse.dashboard.onboardTalent')}</button>}
      </div>}
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6 min-w-0">
      <div className={`${dashboardPanelClass} min-w-0`}>
        <h3 className="text-base font-semibold">{t('warehouse.dashboard.facilityTeam')}</h3>
        {team.length === 0 ? <p className="mt-4 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.noTeamMembers')}</p> : <ul className="mt-3 divide-y divide-[var(--theme-border)]">
          {team.slice(0, 8).map(employee => <li key={employee.id} className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-sm">
            <span className="min-w-0 break-words font-medium">{employee.name}</span>
            <span className="min-w-0 break-words text-[var(--theme-text-secondary)]">{employee.jobTitle || getRoleDisplayName(employee.role)}</span>
          </li>)}
        </ul>}
        {team.length > 8 && <p className="mt-3 text-xs text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.showingTeam', { count: 8, total: team.length })}</p>}
      </div>
      <DashboardLeaderboard siteLeaderboard={siteLeaderboard} activeSite={activeSite} pointsAvailable={pointsAvailable} />
    </div>
    {!isCurrentSite && <p className="text-xs text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.rosterAtActiveSite')}</p>}
    {isCurrentSite && rosterOpen && <div className={`${dashboardPanelClass} min-w-0`}><RosterManager /></div>}
  </section>;
}

export default FacilityRosterSection;
