import { useQuery } from '@tanstack/react-query';
import { stockMovementsService } from '../services/supabase.service';

export interface WarehouseAnalytics {
  flow_data: Array<{ date: string; name: string; inbound: number; outbound: number }>;
  fast_movers: Array<{ name: string; moved: number }>;
  job_stats: {
    active: number;
    completed: number;
    pending_picks: number;
    critical_picks: number;
    avg_cycle_time: string;
  };
  queue_breakdown: Record<string, number>;
  zone_data: Array<{ id: string; name: string; capacity: number | null; occupied: number | null; type?: string; temperature?: string | null }>;
  inbound_pos: number;
  active_alerts: number;
}

export function useWarehouseDashboardMetrics(siteId: string | undefined, country: string, startDate?: Date, endDate?: Date) {
  const dateKey = (date?: Date) => date ? [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-') : undefined;
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  return useQuery({
    queryKey: ['warehouse-dashboard', country, siteId, start, end],
    enabled: Boolean(siteId),
    staleTime: 60_000,
    queryFn: async () => {
      const result = await stockMovementsService.getAnalytics(siteId, start, end, country);
      if (!result || typeof result !== 'object' || !result.job_stats) throw new Error('Warehouse metrics unavailable');
      return result as WarehouseAnalytics;
    },
  });
}
