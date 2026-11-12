import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { RegionalOperationalDigest } from '../../components/regional-ops/RegionalOperationalDigest';
import { RegionalInventoryHealthDeck } from '../../components/regional-ops/RegionalInventoryHealthDeck';
import { RegionalVelocityDeck } from '../../components/regional-ops/RegionalVelocityDeck';
import '../../index.css';

document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') === 'light' ? 'light' : 'dark';

createRoot(document.getElementById('root')!).render(<MemoryRouter>
  <main data-regional-harness className="w-full min-w-0 space-y-5 p-4 text-[var(--theme-text-primary)] sm:p-6">
    <RegionalOperationalDigest lowStockCount={5} outOfStockCount={2} pendingInboundShipments={3}
      pendingPicks={8} inProgressPacks={4} activeStaffCount={67}
      onSelectTab={tab => { document.getElementById('selected-desk')!.textContent = tab; }} />
    <output id="selected-desk" aria-label="Selected desk" />
    <RegionalInventoryHealthDeck totalValue={1284000} lowStockCount={5} outOfStockCount={2}
      optimalStockCount={93} totalSKUs={100} currencySymbol="ETB"
      onOpenTransfers={() => undefined} onOpenProcurement={() => undefined} />
    <RegionalVelocityDeck currencySymbol="ETB" sitePerformance={[
      { id: 'one', name: 'Adama Central Supermarket and Regional Distribution Facility', type: 'Store', revenue: 82500, transactionCount: 81, staffCount: 23, lowStockCount: 3 },
      { id: 'two', name: 'Bishoftu East Supermarket', type: 'Store', revenue: 42000, transactionCount: 39, staffCount: 12, lowStockCount: 2 }
    ]} />
  </main>
</MemoryRouter>);
