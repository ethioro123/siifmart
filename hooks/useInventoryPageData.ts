import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Country } from '../utils/localization';
import type { PendingInventoryChange, StockMovement } from '../types';
import { productsService, inventoryRequestsService, stockMovementsService } from '../services/supabase.service';

export interface InventoryServerMetrics {
    total_count?: number;
    total_value_cost?: number;
    total_value_retail?: number;
    low_stock_count?: number;
    out_of_stock_count?: number;
    active_alerts?: number;
    stock_turnover_rate?: number | null;
    dead_stock_value?: number | null;
    category_stats?: Array<{ name: string; value: number }>;
    abc_stats?: Array<{ name: string; value: number }>;
}

export function useInventoryMetrics(siteId: string | undefined, country: Country, enabled: boolean) {
    return useQuery({
        queryKey: ['inventory', 'metrics', country, siteId || 'all'],
        queryFn: async (): Promise<InventoryServerMetrics | null> => {
            const metrics = await productsService.getMetrics(siteId, country);
            return (metrics as InventoryServerMetrics | null) ?? null;
        },
        enabled: enabled && Boolean(country),
        staleTime: 60_000,
    });
}

export function useInventoryRequests(
    siteId: string | undefined,
    country: Country,
    regionCode: string | undefined,
    enabled = true
) {
    return useQuery({
        queryKey: ['inventory', 'requests', country, siteId || 'all', regionCode || 'all'],
        queryFn: (): Promise<PendingInventoryChange[]> =>
            inventoryRequestsService.getAll(siteId, country, 50, regionCode),
        enabled: enabled && Boolean(country),
        staleTime: 30_000,
    });
}

interface UseInventoryMovementsParams {
    siteId?: string;
    siteIds?: string[];
    country: string;
    page: number;
    pageSize: number;
    search: string;
    type: string;
    sort: { key: string; direction: 'asc' | 'desc' };
}

export function useInventoryMovements({
    siteId,
    siteIds,
    country,
    page,
    pageSize,
    search,
    type,
    sort,
}: UseInventoryMovementsParams) {
    const [debouncedSearch, setDebouncedSearch] = useState(search);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search), 300);
        return () => clearTimeout(timer);
    }, [search]);

    const sortedSiteIds = useMemo(
        () => (siteIds ? [...siteIds].sort() : undefined),
        [siteIds]
    );

    const effectiveSiteIds = !siteId ? sortedSiteIds : undefined;

    return useQuery({
        queryKey: [
            'inventory',
            'movements',
            country,
            siteId || 'all',
            effectiveSiteIds,
            page,
            pageSize,
            debouncedSearch,
            type,
            sort.key,
            sort.direction,
        ],
        queryFn: async (): Promise<{ data: StockMovement[]; count: number }> => {
            const offset = (page - 1) * pageSize;
            const res = await stockMovementsService.getAll(
                siteId,
                undefined,
                pageSize,
                offset,
                { search: debouncedSearch, type, siteIds: effectiveSiteIds },
                sort
            );
            return { data: res.data as StockMovement[], count: res.count };
        },
        enabled: Boolean(country) && (Boolean(siteId) || !effectiveSiteIds || effectiveSiteIds.length > 0),
        staleTime: 30_000,
    });
}
