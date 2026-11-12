import React from 'react';
import { Store } from 'lucide-react';
import { formatCompactNumber } from '../../utils/formatting';
import type { RegionalSitePerformance } from '../../hooks/useRegionalOperationsData';

interface RegionalVelocityDeckProps {
  sitePerformance: RegionalSitePerformance[];
  currencySymbol: string;
}

export const RegionalVelocityDeck: React.FC<RegionalVelocityDeckProps> = ({ sitePerformance, currencySymbol }) => {
  const maxRevenue = Math.max(1, ...sitePerformance.map(site => site.revenue));
  return <section className="ui-panel min-w-0 p-4 sm:p-6" aria-labelledby="regional-sales-heading">
    <h2 id="regional-sales-heading" className="flex items-center gap-2 text-lg font-semibold text-[var(--theme-text-primary)]"><Store size={18} aria-hidden="true" className="text-[var(--theme-text-secondary)]" />Monthly facility sales</h2>
    <p className="mb-4 mt-1 text-sm text-[var(--theme-text-secondary)]">Ranked by completed sales this month. Transaction counts are for today.</p>
    <div>
      {sitePerformance.map((site, index) => <div key={site.id} className="min-w-0 border-t border-[var(--theme-border)] py-3">
        <div className="mb-2 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
          <span className="min-w-0 break-words font-medium text-[var(--theme-text-primary)]">{index + 1}. {site.name}</span>
          <span className="tabular-nums text-[var(--theme-text-primary)]">{formatCompactNumber(site.revenue, { currency: currencySymbol })} · {site.transactionCount} today</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--theme-bg-subtle)]" aria-hidden="true"><div className="h-full bg-[var(--theme-accent)]" style={{ width: `${Math.round(site.revenue / maxRevenue * 100)}%` }} /></div>
      </div>)}
      {sitePerformance.length === 0 && <p className="text-sm text-[var(--theme-text-secondary)]">No facilities in this region.</p>}
    </div>
  </section>;
};
