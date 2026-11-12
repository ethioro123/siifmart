import React from 'react';
import { ArrowRight, ShieldAlert, Truck } from 'lucide-react';
import type { OverrideVelocityBreach } from '../../hooks/useRegionalOperationsData';
import { formatCompactNumber } from '../../utils/formatting';

interface RegionalOperationsAlertBannersProps {
  pendingAutonomousPOCount: number;
  autonomousLimit: number;
  currencySymbol: string;
  onOpenProcurement: () => void;
  overrideVelocityBreaches: OverrideVelocityBreach[];
  onAuditLPIncidents: () => void;
}

export function RegionalOperationsAlertBanners({
  pendingAutonomousPOCount, autonomousLimit, currencySymbol, onOpenProcurement,
  overrideVelocityBreaches, onAuditLPIncidents
}: RegionalOperationsAlertBannersProps) {
  if (!pendingAutonomousPOCount && !overrideVelocityBreaches.length) return null;

  return <section aria-label="Regional work requiring attention" className="ui-panel divide-y divide-[var(--theme-border)] px-4 sm:px-6">
    {pendingAutonomousPOCount > 0 && <div className="flex min-w-0 flex-wrap items-center gap-3 py-4">
      <Truck size={20} aria-hidden="true" className="shrink-0 text-[var(--theme-status-warning-text)]" />
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold">Purchase orders awaiting review</h2>
        <p className="text-sm text-[var(--theme-text-secondary)]">
          {pendingAutonomousPOCount} order{pendingAutonomousPOCount === 1 ? '' : 's'} within the regional limit of {formatCompactNumber(autonomousLimit, { currency: currencySymbol })}.
        </p>
      </div>
      <button type="button" onClick={onOpenProcurement} className="ui-action ui-action--secondary">
        Review orders <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>}
    {overrideVelocityBreaches.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-3 py-4">
      <ShieldAlert size={20} aria-hidden="true" className="shrink-0 text-[var(--theme-status-danger-text)]" />
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold">Manager override alerts</h2>
        <p className="text-sm text-[var(--theme-text-secondary)]">
          {overrideVelocityBreaches.length} flagged override{overrideVelocityBreaches.length === 1 ? '' : 's'} in the 24-hour window.
        </p>
      </div>
      <button type="button" onClick={onAuditLPIncidents} className="ui-action ui-action--secondary">
        Review incidents <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>}
  </section>;
}
