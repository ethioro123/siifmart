import React from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { useLanguage } from '../../contexts/LanguageContext';
import type { StockMovement } from '../../types';

interface Props {
  movements: StockMovement[];
  handleViewAllLogs: () => void;
}

export function DashboardStreamMonitor({ movements, handleViewAllLogs }: Props) {
  const { t } = useLanguage();
  const movementLabel = (type: StockMovement['type']) => {
    const key = ({ IN: 'movementIn', OUT: 'movementOut', TRANSFER: 'movementTransfer', ADJUSTMENT: 'movementAdjustment' } as const)[type];
    return t(`warehouse.dashboard.${key}`);
  };
  return <section className={`${dashboardPanelClass} xl:col-span-2 min-w-0`} aria-labelledby="wms-movements-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id="wms-movements-title" className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)]">{t('warehouse.dashboard.movementsTitle')}</h2>
        <p className="mt-1 text-xs sm:text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.movementsDescription')}</p>
      </div>
      <button type="button" onClick={handleViewAllLogs} className="ui-action ui-action--secondary min-h-11">{t('warehouse.dashboard.openInventoryHistory')}</button>
    </div>
    {movements.length === 0 ? <p className="mt-8 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.noMovements')}</p> :
      <ul className="mt-4 divide-y divide-[var(--theme-border)]">
        {movements.slice(0, 8).map(move => <li key={move.id} className="flex min-w-0 items-start gap-3 py-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)]">
            {move.type === 'IN' ? <ArrowDownLeft size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="min-w-0 font-medium text-sm break-words">{move.productName}</p>
              <strong className="tabular-nums text-sm">{move.type === 'IN' ? '+' : move.type === 'OUT' ? '−' : ''}{move.quantity}</strong>
            </div>
            <p className="mt-1 text-xs text-[var(--theme-text-secondary)] break-words">{movementLabel(move.type)}{move.performedBy ? ` · ${move.performedBy}` : ''}{move.date ? ` · ${move.date}` : ''}</p>
          </div>
        </li>)}
      </ul>}
  </section>;
}

export default DashboardStreamMonitor;
