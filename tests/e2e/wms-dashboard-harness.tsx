import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../../contexts/LanguageContext';
import WarehouseCommandDeck from '../../components/wms-dashboard/WarehouseCommandDeck';
import DashboardFlowDynamics from '../../components/wms-dashboard/DashboardFlowDynamics';
import NetworkLoadCard from '../../components/wms-dashboard/NetworkLoadCard';
import OperationalThroughputCard from '../../components/wms-dashboard/OperationalThroughputCard';
import DashboardStreamMonitor from '../../components/wms-dashboard/DashboardStreamMonitor';
import ZoneOccupancyCard from '../../components/wms-dashboard/ZoneOccupancyCard';
import DashboardLeaderboard from '../../components/wms-dashboard/DashboardLeaderboard';
import type { WarehouseAnalytics } from '../../hooks/useWarehouseDashboardMetrics';
import type { Site, StockMovement, WorkerPoints } from '../../types';
import '../../index.css';

const params = new URLSearchParams(location.search);
const language = params.get('lang');
if (language === 'am' || language === 'or' || language === 'en') localStorage.setItem('siifmart_language', language);
document.documentElement.dataset.theme = params.get('theme') === 'light' ? 'light' : 'dark';
const empty = params.get('state') === 'empty';
const site = { id: 'site-1', name: 'Adama Regional Warehouse and Distribution Center', country: 'ET', type: 'Warehouse' } as Site;
const metrics: WarehouseAnalytics = {
  inbound_pos: 7, active_alerts: 2,
  job_stats: { active: 14, completed: 39, pending_picks: 5, critical_picks: 2, avg_cycle_time: '12m' },
  flow_data: empty ? [] : [
    { date: '2026-10-25', name: 'Sun', inbound: 6, outbound: 3 },
    { date: '2026-10-26', name: 'Mon', inbound: 4, outbound: 7 },
    { date: '2026-10-27', name: 'Tue', inbound: 9, outbound: 5 },
    { date: '2026-10-28', name: 'Wed', inbound: 3, outbound: 8 },
  ],
  queue_breakdown: { RECEIVE: 2, PUTAWAY: 3, PICK: 5, PACK: 2, COUNT: 1, REPLENISH: 1 },
  zone_data: empty ? [] : [
    { id: 'zone-1', name: 'Cold chain and refrigerated products zone', capacity: 100, occupied: 72, temperature: '4°C' },
    { id: 'zone-2', name: 'Bulk storage with extended location name', capacity: 0, occupied: 0 },
  ],
  fast_movers: empty ? [] : [{ name: 'Extra Long Baby Formula Product Name for Mobile Layout Verification', moved: 120 }],
};
const movements: StockMovement[] = empty ? [] : [{
  id: 'movement-1', siteId: site.id, productId: 'product-1', productName: 'Extra Long Baby Formula Product Name for Mobile Layout Verification',
  type: 'IN', quantity: 20, date: '2026-10-28', performedBy: 'Frehiwot Tamiru', reason: 'Receiving',
}];
const points = empty ? [] : [{ id: 'points-1', employeeId: 'employee-1', employeeName: 'Frehiwot Tamiru with a long display name', weeklyPoints: 120 }] as WorkerPoints[];

createRoot(document.getElementById('root')!).render(<MemoryRouter><LanguageProvider>
  <main className="w-full min-w-0 p-4 sm:p-6 space-y-5 text-[var(--theme-text-primary)]" data-wms-harness>
    <WarehouseCommandDeck metrics={metrics} />
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 min-w-0">
      <DashboardFlowDynamics data={metrics.flow_data} />
      <NetworkLoadCard activeJobs={metrics.job_stats.active} completedJobs={metrics.job_stats.completed} onQuickAction={() => undefined} />
    </div>
    <OperationalThroughputCard queueBreakdown={metrics.queue_breakdown} onSelectQueue={() => undefined} />
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 min-w-0">
      <DashboardStreamMonitor movements={movements} handleViewAllLogs={() => undefined} />
      <ZoneOccupancyCard warehouseMetrics={metrics} fastMovers={metrics.fast_movers} />
    </div>
    <DashboardLeaderboard siteLeaderboard={points} activeSite={site} pointsAvailable />
  </main>
</LanguageProvider></MemoryRouter>);
