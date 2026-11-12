import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Box, ShoppingCart, Truck, Users } from 'lucide-react';

type RegionalDesk = 'transfers' | 'procurement' | 'workforce';

interface RegionalOperationalDigestProps {
  lowStockCount: number;
  outOfStockCount: number;
  pendingInboundShipments: number;
  pendingPicks: number;
  inProgressPacks: number;
  activeStaffCount: number;
  onSelectTab: (tab: RegionalDesk) => void;
}

export const RegionalOperationalDigest: React.FC<RegionalOperationalDigestProps> = ({
  lowStockCount, outOfStockCount, pendingInboundShipments, pendingPicks,
  inProgressPacks, activeStaffCount, onSelectTab
}) => {
  const navigate = useNavigate();
  const items = [
    {
      label: 'Stock alerts', value: lowStockCount + outOfStockCount,
      detail: `${outOfStockCount} out of stock`, icon: Box,
      action: 'Review transfers', open: () => onSelectTab('transfers')
    },
    {
      label: 'Inbound shipments', value: pendingInboundShipments,
      detail: 'Pending receiving', icon: Truck,
      action: 'Review procurement', open: () => onSelectTab('procurement')
    },
    {
      label: 'Warehouse work', value: pendingPicks + inProgressPacks,
      detail: `${pendingPicks} picks · ${inProgressPacks} packs`, icon: ShoppingCart,
      action: 'Open fulfilment', open: () => navigate('/fulfillment')
    },
    {
      label: 'Facility staff', value: activeStaffCount,
      detail: 'In the regional summary', icon: Users,
      action: 'Review workforce', open: () => onSelectTab('workforce')
    }
  ];

  return <section className="ui-panel min-w-0 p-4 sm:p-6" aria-labelledby="regional-operations-heading">
    <h2 id="regional-operations-heading" className="text-lg font-semibold">Operational overview</h2>
    <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">Current regional summary and pending work.</p>
    <div className="mt-4 grid gap-x-6 sm:grid-cols-2">
      {items.map(({ label, value, detail, icon: Icon, action, open }) => <div key={label} className="flex min-w-0 items-center gap-3 border-t border-[var(--theme-border)] py-4">
        <Icon size={20} aria-hidden="true" className="shrink-0 text-[var(--theme-text-secondary)]" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-[var(--theme-text-secondary)]">{label}</p>
          <p className="text-xl font-semibold tabular-nums">{value}</p>
          <p className="text-sm text-[var(--theme-text-secondary)]">{detail}</p>
        </div>
        <button type="button" onClick={open} className="ui-action ui-action--ghost max-w-[45%] shrink-0 text-left">
          <span className="min-w-0 break-words">{action}</span><ArrowRight size={16} aria-hidden="true" className="shrink-0" />
        </button>
      </div>)}
    </div>
  </section>;
};
