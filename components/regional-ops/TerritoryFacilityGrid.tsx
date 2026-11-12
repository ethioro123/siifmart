import { useStore } from '../../contexts/CentralStore';
import { isTerritoryOverviewRole, facilityInspectionRoute } from '../../utils/territoryOverview';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Store, Warehouse, Building2, ArrowUpRight } from 'lucide-react';
import type { Site } from '../../types';
import type { RegionalOperatingSummaryRow } from '../../hooks/useRegionalOperatingSummary';
import { formatCompactNumber } from '../../utils/formatting';
import { useData } from '../../contexts/DataContext';

interface TerritoryFacilityGridProps {
  sites: Site[];
  summaryRows: RegionalOperatingSummaryRow[];
  currencySymbol: string;
}

export const TerritoryFacilityGrid: React.FC<TerritoryFacilityGridProps> = ({ sites, summaryRows, currencySymbol }) => {
  const navigate = useNavigate();
  const { setActiveSite } = useData();
  const { user } = useStore();
  if (sites.length === 0) return (
    <div className="ui-panel p-8 text-center">
      <Store className="w-10 h-10 mx-auto text-[var(--theme-text-secondary)] mb-3" />
      <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">No territorial facilities found</h3>
    </div>
  );

  return <section className="space-y-4">
    <div>
      <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Territorial Facility Grid</h3>
      <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">Current country day sales, open tills, and active staff by facility</p>
    </div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {sites.map(site => {
        const row = summaryRows.find(item => item.site_id === site.id);
        const type = (site.type || '').toLowerCase();
        const isWarehouse = type.includes('warehouse') || type.includes('distribution');
        const isAdministration = type.includes('admin');
        return <article key={site.id} className="ui-card flex min-w-0 flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center text-[var(--theme-text-secondary)]">
                {isAdministration ? <Building2 size={20} aria-hidden="true" /> : isWarehouse ? <Warehouse size={20} aria-hidden="true" /> : <Store size={20} aria-hidden="true" />}
              </div>
              <div className="min-w-0">
                <h4 className="break-words text-base font-semibold text-[var(--theme-text-primary)]">{site.name}</h4>
                <span className="text-sm text-[var(--theme-text-secondary)]">{site.type}</span>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div className="min-w-0"><dt className="text-[var(--theme-text-secondary)]">Today sales</dt><dd className="break-words font-semibold tabular-nums">{row ? formatCompactNumber(row.today_sales_total, { currency: currencySymbol }) : '—'}</dd></div>
              <div><dt className="text-[var(--theme-text-secondary)]">Transactions</dt><dd className="font-semibold tabular-nums">{row?.today_sales_count ?? '—'}</dd></div>
              <div><dt className="text-[var(--theme-text-secondary)]">Open tills</dt><dd className="font-semibold tabular-nums">{row?.open_register_count ?? '—'}</dd></div>
              <div><dt className="text-[var(--theme-text-secondary)]">Active staff</dt><dd className="font-semibold tabular-nums">{row?.staff_count ?? '—'}</dd></div>
            </dl>
          </div>
          <button type="button" onClick={() => {
            if (isTerritoryOverviewRole(user?.role)) { navigate(facilityInspectionRoute(site.id)); return; }
            setActiveSite?.(site.id);
            navigate(isAdministration ? '/regional-ops' : isWarehouse ? '/wms-dashboard' : '/pos-dashboard');
          }} className="ui-action ui-action--secondary mt-4 w-full">
            Inspect facility <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </article>;
      })}
    </div>
  </section>;
};
