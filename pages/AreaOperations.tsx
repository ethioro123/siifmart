import { DashboardHeader, dashboardWorkspaceClass, dashboardPanelClass } from '../components/dashboard/shared/DashboardLayout';
import { DASHBOARD_NAMES } from '../utils/dashboardPresentation';
import { Building2, CreditCard, Users, Truck } from 'lucide-react';
import type { RegionalOperationsData } from '../hooks/useRegionalOperationsData';
import { formatCompactNumber } from '../utils/formatting';
import { RegionalTransferDesk } from '../components/regional-ops/RegionalTransferDesk';

interface Props {
  data: RegionalOperationsData;
  embedded?: boolean;
}

export default function AreaOperations({ data, embedded = false }: Props) {
  const { regionalSites, regionalEmployees, sitePerformance, metrics, currencySymbol } = data;

  if (data.areaMetricsUnavailable) {
    return <div className="p-6 text-[var(--theme-text-primary)]" role="status">
      Assigned store metrics are loading or unavailable. Refresh to try again.
    </div>;
  }

  const Wrapper = embedded ? 'div' : 'main';
  return <Wrapper className={dashboardWorkspaceClass}>
    {embedded ? <h2 className="text-lg font-semibold tracking-tight">Assigned store operations</h2> : <DashboardHeader title={DASHBOARD_NAMES.area} description={`Assigned stores in ${data.currentRegion?.name || data.regionCode}`} />}

    <section aria-label="Assigned store summary" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className={`${dashboardPanelClass} flex flex-col justify-between`}>
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">Assigned stores</span>
          <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
            <Building2 aria-hidden="true" size={18} />
          </div>
        </div>
        <div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{regionalSites.length}</div>
          <div className="mt-1 text-xs text-[var(--theme-text-secondary)]">Retail facilities in jurisdiction</div>
        </div>
      </div>
      <div className={`${dashboardPanelClass} flex flex-col justify-between`}>
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">Today’s sales</span>
          <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
            <CreditCard aria-hidden="true" size={18} />
          </div>
        </div>
        <div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{formatCompactNumber(metrics.todaySalesTotal, { currency: currencySymbol })}</div>
          <div className="mt-1 text-xs text-[var(--theme-text-secondary)]">{metrics.todaySalesCount} completed transactions</div>
        </div>
      </div>
      <div className={`${dashboardPanelClass} flex flex-col justify-between`}>
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">Active store staff</span>
          <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
            <Users aria-hidden="true" size={18} />
          </div>
        </div>
        <div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{sitePerformance.reduce((sum, site) => sum + site.staffCount, 0)}</div>
          <div className="mt-1 text-xs text-[var(--theme-text-secondary)]">Scheduled across {regionalSites.length} sites</div>
        </div>
      </div>
    </section>

    <section aria-label="Store performance" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold tracking-tight text-[var(--theme-text-primary)]">Store performance this month</h2>
        <span className="text-xs font-mono text-[var(--theme-text-secondary)]">{sitePerformance.length} stores monitored</span>
      </div>
      {sitePerformance.length === 0 ? <p className={`${dashboardPanelClass} p-4 text-sm text-[var(--theme-text-secondary)]`}>
        No stores are assigned to your area. Regional operations leadership can assign stores in Locations.
      </p> : <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {sitePerformance.map(site => <article key={site.id} className={`${dashboardPanelClass} flex flex-col justify-between`}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold text-[var(--theme-text-primary)] text-sm">{site.name}</h3>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)]">Store</span>
            </div>
            <p className="text-2xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">{formatCompactNumber(site.revenue, { currency: currencySymbol })}</p>
          </div>
          <div className="mt-3 pt-2.5 border-t border-[var(--theme-border)]/50 flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
            <span>{site.transactionCount} orders today</span>
            <span>{site.staffCount} active staff</span>
          </div>
        </article>)}
      </div>}
    </section>

    {regionalSites.length > 0 && <section aria-label="Store stock coordination" className="space-y-3">
      <div className="flex items-center gap-2"><Truck aria-hidden="true" className="w-4 h-4 text-[var(--theme-text-secondary)]" /><h2 className="text-base font-semibold tracking-tight text-[var(--theme-text-primary)]">Store stock coordination</h2></div>
      <RegionalTransferDesk regionCode={data.regionCode} regionalSites={regionalSites}
        regionalEmployees={regionalEmployees} currencySymbol={currencySymbol} />
    </section>}
  </Wrapper>;
}
