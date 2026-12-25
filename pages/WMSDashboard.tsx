import React from 'react';
import { useNavigate } from 'react-router-dom';
import { dashboardWorkspaceClass } from '../components/dashboard/shared/DashboardLayout';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { useGamification } from '../contexts/GamificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useDateFilter } from '../hooks/useDateFilter';
import { useWarehouseDashboardMetrics } from '../hooks/useWarehouseDashboardMetrics';
import { Country, getCountryProfile } from '../utils/localization';
import { isManagerialRole } from '../utils/roles';
import OnboardTalentModal from '../components/employees/OnboardTalentModal';
import NewHireHandoverBanner from '../components/employees/NewHireHandoverBanner';
import WMSHeaderBar from '../components/wms-dashboard/WMSHeaderBar';
import WarehouseCommandDeck from '../components/wms-dashboard/WarehouseCommandDeck';
import OperationalThroughputCard from '../components/wms-dashboard/OperationalThroughputCard';
import NetworkLoadCard from '../components/wms-dashboard/NetworkLoadCard';
import DashboardFlowDynamics from '../components/wms-dashboard/DashboardFlowDynamics';
import ZoneOccupancyCard from '../components/wms-dashboard/ZoneOccupancyCard';
import DashboardStreamMonitor from '../components/wms-dashboard/DashboardStreamMonitor';
import FacilityRosterSection from '../components/wms-dashboard/FacilityRosterSection';

export default function WMSDashboard({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { user } = useStore();
  const { movements, activeSite, sites, employees, settings, effectiveCountry } = useData();
  const { getLeaderboard } = useGamification();
  const activeCountry = (activeSite?.country || effectiveCountry || settings?.country || 'ET') as Country;
  const countryProfile = getCountryProfile(activeCountry);
  const countryWarehouses = React.useMemo(() => sites.filter(site =>
    (site.country || 'ET').toUpperCase() === activeCountry.toUpperCase() &&
    (site.type === 'Warehouse' || site.type === 'Distribution Center')
  ), [sites, activeCountry]);
  const isCurrentSiteWarehouse = Boolean(activeSite && countryWarehouses.some(site => site.id === activeSite.id));
  const [selectedWarehouseId, setSelectedWarehouseId] = React.useState('');
  const effectiveWarehouse = isCurrentSiteWarehouse
    ? activeSite || null
    : countryWarehouses.find(site => site.id === selectedWarehouseId) || countryWarehouses[0] || null;
  const { dateRange, setDateRange, startDate, endDate } = useDateFilter('This Quarter');
  const metricsQuery = useWarehouseDashboardMetrics(effectiveWarehouse?.id, activeCountry, startDate, endDate);
  const metrics = metricsQuery.data;
  const [isOnboardModalOpen, setIsOnboardModalOpen] = React.useState(false);
  const canOnboard = isManagerialRole(user?.role) && [
    'warehouse_manager', 'regional_supply_chain_manager', 'inventory_manager', 'dispatch_supervisor',
    'shift_supervisor', 'group_ceo', 'country_managing_director', 'country_operations_director',
    'regional_operations_manager',
  ].includes(user?.role || '');

  const siteMovements = React.useMemo(() => movements.filter(move =>
    move.siteId === effectiveWarehouse?.id || move.site_id === effectiveWarehouse?.id
  ).sort((a, b) => b.date.localeCompare(a.date)), [movements, effectiveWarehouse?.id]);
  const siteLeaderboard = React.useMemo(() => {
    if (!effectiveWarehouse?.id || effectiveWarehouse.id !== activeSite?.id) return [];
    const employeeIds = new Set(employees.filter(employee => employee.siteId === effectiveWarehouse.id).map(employee => employee.id));
    return getLeaderboard(effectiveWarehouse.id, 'week')
      .filter(worker => employeeIds.has(worker.employeeId) && worker.weeklyPoints > 0)
      .sort((a, b) => b.weeklyPoints - a.weeklyPoints)
      .slice(0, 5);
  }, [employees, effectiveWarehouse?.id, activeSite?.id, getLeaderboard]);

  const goToWork = (action: 'receive' | 'cycle') => navigate(`/wms-ops?tab=${action === 'receive' ? 'RECEIVE' : 'COUNT'}`);
  const lastUpdated = metricsQuery.dataUpdatedAt
    ? new Date(metricsQuery.dataUpdatedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : null;

  const Wrapper = embedded ? 'div' : 'main';

  return (
    <Wrapper className={dashboardWorkspaceClass} data-wms-dashboard>
      <WMSHeaderBar
        embedded={embedded}
        countryProfile={countryProfile}
        activeCountry={activeCountry}
        refreshing={metricsQuery.isFetching}
        isCurrentSiteWarehouse={isCurrentSiteWarehouse}
        effectiveWarehouse={effectiveWarehouse}
        countryWarehouses={countryWarehouses}
        onSelectWarehouse={setSelectedWarehouseId}
        activeAlerts={metrics?.active_alerts}
        coldZone={(() => { const zone = metrics?.zone_data?.find(item => item.type?.toLowerCase() === 'cold' || Boolean(item.temperature)); return zone ? { name: zone.name, temperature: zone.temperature || undefined } : null; })()}
        totalZonesCount={metrics?.zone_data?.length}
        canOnboard={canOnboard && activeSite?.id === effectiveWarehouse?.id}
        onOpenOnboardModal={() => setIsOnboardModalOpen(true)}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
      />
      {effectiveWarehouse?.id === activeSite?.id && <NewHireHandoverBanner />}

      {!effectiveWarehouse ? (
        <section className="ui-panel p-5 sm:p-6" role="status">
          <h2 className="text-lg font-semibold">{t('warehouse.dashboard.noWarehouseTitle')}</h2>
          <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.noWarehouseDescription')}</p>
        </section>
      ) : metricsQuery.isPending ? (
        <section className="ui-panel p-5 sm:p-6" role="status" aria-live="polite">
          <h2 className="text-lg font-semibold">{t('warehouse.dashboard.loadingTitle')}</h2>
          <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.loadingDescription')}</p>
        </section>
      ) : !metrics ? (
        <section className="ui-panel p-5 sm:p-6" role="alert">
          <h2 className="text-lg font-semibold">{t('warehouse.dashboard.unavailableTitle')}</h2>
          <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.unavailableDescription')}</p>
          <button type="button" className="ui-action ui-action--secondary mt-4" onClick={() => void metricsQuery.refetch()}>{t('warehouse.dashboard.retry')}</button>
        </section>
      ) : (
        <div className="space-y-5 sm:space-y-6 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--theme-text-secondary)]">
            <span>{t('warehouse.dashboard.siteScope', { site: effectiveWarehouse.name })}</span>
            {lastUpdated && <span>{t('warehouse.dashboard.updatedAt', { time: lastUpdated })}</span>}
          </div>
          {metricsQuery.isError && <div className="ui-panel p-4 flex flex-wrap items-center justify-between gap-3" role="alert">
            <p className="text-sm">{t('warehouse.dashboard.refreshFailed')}</p>
            <button type="button" className="ui-action ui-action--secondary" onClick={() => void metricsQuery.refetch()}>{t('warehouse.dashboard.retry')}</button>
          </div>}
          <WarehouseCommandDeck metrics={metrics} />
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 sm:gap-6 min-w-0">
            <DashboardFlowDynamics data={metrics.flow_data || []} />
            <NetworkLoadCard activeJobs={metrics.job_stats?.active} completedJobs={metrics.job_stats?.completed} onQuickAction={goToWork} />
          </div>
          <OperationalThroughputCard queueBreakdown={metrics.queue_breakdown} />
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 sm:gap-6 min-w-0">
            <DashboardStreamMonitor movements={siteMovements} handleViewAllLogs={() => navigate('/inventory')} />
            <ZoneOccupancyCard warehouseMetrics={metrics} fastMovers={metrics.fast_movers || []} />
          </div>
          <FacilityRosterSection
            canOnboard={canOnboard}
            onOpenOnboardModal={() => setIsOnboardModalOpen(true)}
            siteLeaderboard={siteLeaderboard}
            activeSite={effectiveWarehouse}
            currentSiteId={activeSite?.id}
            pointsAvailable={effectiveWarehouse.id === activeSite?.id}
            employees={employees}
          />
        </div>
      )}

      <OnboardTalentModal isOpen={isOnboardModalOpen} onClose={() => setIsOnboardModalOpen(false)} />
    </Wrapper>
  );
}
