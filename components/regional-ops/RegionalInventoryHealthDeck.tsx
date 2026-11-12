import React from 'react';
import { Box, ArrowRightLeft, Truck, AlertTriangle, ShieldCheck } from 'lucide-react';
import { formatCompactNumber } from '../../utils/formatting';

interface RegionalInventoryHealthDeckProps {
  totalValue: number;
  lowStockCount: number;
  outOfStockCount: number;
  optimalStockCount: number;
  totalSKUs: number;
  currencySymbol: string;
  onOpenTransfers: () => void;
  onOpenProcurement: () => void;
}

export const RegionalInventoryHealthDeck: React.FC<RegionalInventoryHealthDeckProps> = ({
  totalValue,
  lowStockCount,
  outOfStockCount,
  optimalStockCount,
  totalSKUs,
  currencySymbol,
  onOpenTransfers,
  onOpenProcurement
}) => {
  const safeTotal = Math.max(totalSKUs, 1);
  const optimalPercent = Math.round((optimalStockCount / safeTotal) * 100);
  const lowPercent = Math.round((lowStockCount / safeTotal) * 100);
  const outPercent = Math.round((outOfStockCount / safeTotal) * 100);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 1. Regional Inventory Asset Valuation (5 cols) */}
      <section className="ui-panel lg:col-span-5 flex min-w-0 flex-col justify-between p-4 sm:p-6">
        <div>
          <div className="flex items-center justify-between text-sm text-[var(--theme-text-secondary)]">
            <h2 className="font-semibold text-[var(--theme-text-primary)]">Inventory value</h2>
            <div className="text-[var(--theme-text-secondary)]">
              <Box size={18} aria-hidden="true" />
            </div>
          </div>
          <div className="mt-3 break-words text-2xl font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">
            {formatCompactNumber(totalValue, { currency: currencySymbol })}
          </div>
          <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">
            Across regional facilities · {totalSKUs} SKUs
          </p>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--theme-border)] pt-4">
          <button
            type="button"
            onClick={onOpenTransfers}
            className="ui-action ui-action--secondary flex-1 whitespace-normal"
          >
            <ArrowRightLeft size={16} aria-hidden="true" />
            <span>Balance stock</span>
          </button>
          <button
            type="button"
            onClick={onOpenProcurement}
            className="ui-action ui-action--primary flex-1 whitespace-normal"
          >
            <Truck size={16} aria-hidden="true" />
            <span>Review POs</span>
          </button>
        </div>
      </section>

      {/* 2. Stock Health Distribution (7 cols) */}
      <section className="ui-panel lg:col-span-7 flex min-w-0 flex-col justify-between p-4 sm:p-6">
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <h2 className="font-semibold text-[var(--theme-text-primary)]">Stock health</h2>
            <span className="tabular-nums text-[var(--theme-text-secondary)]">
              {optimalPercent}% in stock
            </span>
          </div>

          {/* Distribution Stacked Bar */}
          <div role="img" aria-label={`${optimalStockCount} optimal, ${lowStockCount} low stock, ${outOfStockCount} out of stock`} className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--theme-bg-subtle)]">
            <div
              style={{ width: `${optimalPercent}%` }}
              className="h-full bg-[var(--theme-status-success-text)]"
              title={`Optimal: ${optimalStockCount} SKUs`}
            />
            <div
              style={{ width: `${lowPercent}%` }}
              className="h-full bg-[var(--theme-status-warning-text)]"
              title={`Low Stock: ${lowStockCount} SKUs`}
            />
            <div
              style={{ width: `${outPercent}%` }}
              className="h-full bg-[var(--theme-status-danger-text)]"
              title={`Out of Stock: ${outOfStockCount} SKUs`}
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-[var(--theme-status-success-text)]">
                <ShieldCheck size={12} />
                <span>Optimal</span>
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--theme-text-primary)]">
                {optimalStockCount}
              </div>
              <span className="text-xs text-[var(--theme-text-secondary)]">Sufficient buffer</span>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-[var(--theme-status-warning-text)]">
                <AlertTriangle size={12} />
                <span>Low Stock</span>
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--theme-text-primary)]">
                {lowStockCount}
              </div>
              <span className="text-xs text-[var(--theme-text-secondary)]">Below threshold</span>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-[var(--theme-status-danger-text)]">
                <Box size={12} />
                <span>Out of Stock</span>
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--theme-text-primary)]">
                {outOfStockCount}
              </div>
              <span className="text-xs text-[var(--theme-text-secondary)]">No stock</span>
            </div>
          </div>
        </div>

      </section>
    </div>
  );
};
