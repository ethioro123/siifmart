import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { salesService } from '../services/sales.service';
import { stockMovementsService } from '../services/stock-movements.service';
import type { SaleRecord, StockMovement } from '../types';
import { logger } from '../utils/logger';

export interface SalesHistoryDateRange {
    start: string;
    end: string;
}

export interface SalesHistoryQueryParams {
    activeCountry: string;
    targetSiteIds: string[];
    effectiveSiteId?: string;
    hasValidScope: boolean;
    page: number;
    pageSize: number;
    searchTerm: string;
    statusFilter: string;
    methodFilter: string;
    dateRange: SalesHistoryDateRange;
    allSales: SaleRecord[];
}

export interface SalesHistoryQueryResult {
    data: SaleRecord[];
    count: number;
    isOfflineFallback: boolean;
}

export const SALES_HISTORY_KEYS = {
    all: ['sales-history'] as const,
    list: (params: Record<string, unknown>) => ['sales-history', 'list', params] as const,
    detail: (saleId: string | null) => ['sales-history', 'detail', saleId] as const,
    audit: (saleId: string | null, siteId?: string) => ['sales-history', 'audit', saleId, siteId] as const,
};

function parseDateBoundary(value: string, endOfDay: boolean): number | null {
    if (!value) return null;
    const raw = value.includes('T')
        ? value
        : `${value}T${endOfDay ? '23:59:59.999Z' : '00:00:00.000Z'}`;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
}

function buildOfflineFallback(
    allSales: SaleRecord[],
    targetSiteIds: string[],
    filters: {
        search: string;
        status: string;
        method: string;
        dateRange: SalesHistoryDateRange;
        page: number;
        pageSize: number;
    }
): SalesHistoryQueryResult {
    let filtered = (allSales || []).filter((s) => targetSiteIds.includes(s.siteId));

    if (filters.status !== 'All') {
        filtered = filtered.filter((s) => s.status === filters.status);
    }
    if (filters.method !== 'All') {
        filtered = filtered.filter((s) => s.method === filters.method);
    }
    const lowerSearch = filters.search.trim().toLowerCase();
    if (lowerSearch) {
        filtered = filtered.filter((s) =>
            (s.receiptNumber && s.receiptNumber.toLowerCase().includes(lowerSearch)) ||
            (s.offlineReceiptNumber && s.offlineReceiptNumber.toLowerCase().includes(lowerSearch)) ||
            (s.id && s.id.toLowerCase().includes(lowerSearch)) ||
            (s.cashierName && s.cashierName.toLowerCase().includes(lowerSearch)) ||
            (s.customerName && s.customerName.toLowerCase().includes(lowerSearch))
        );
    }

    const startMs = parseDateBoundary(filters.dateRange.start, false);
    const endMs = parseDateBoundary(filters.dateRange.end, true);
    if (startMs !== null || endMs !== null) {
        filtered = filtered.filter((s) => {
            const saleMs = Date.parse(s.date);
            if (!Number.isFinite(saleMs)) return false;
            if (startMs !== null && saleMs < startMs) return false;
            if (endMs !== null && saleMs > endMs) return false;
            return true;
        });
    }

    filtered.sort((a, b) => {
        const aTime = Date.parse(a.date);
        const bTime = Date.parse(b.date);
        return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    });

    const offset = (filters.page - 1) * filters.pageSize;
    return {
        data: filtered.slice(offset, offset + filters.pageSize),
        count: filtered.length,
        isOfflineFallback: true,
    };
}

export function useSalesHistoryQuery({
    activeCountry,
    targetSiteIds,
    effectiveSiteId,
    hasValidScope,
    page,
    pageSize,
    searchTerm,
    statusFilter,
    methodFilter,
    dateRange,
    allSales,
}: SalesHistoryQueryParams) {
    const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);

    useEffect(() => {
        if (!searchTerm.trim()) {
            setDebouncedSearch('');
            return;
        }
        const timer = window.setTimeout(() => {
            setDebouncedSearch(searchTerm);
        }, 350);
        return () => window.clearTimeout(timer);
    }, [searchTerm]);

    const sortedSiteKey = useMemo(
        () => [...targetSiteIds].sort().join(','),
        [targetSiteIds]
    );

    const queryKey = SALES_HISTORY_KEYS.list({
        activeCountry,
        sortedSiteKey,
        effectiveSiteId: effectiveSiteId || 'ALL',
        page,
        pageSize,
        search: debouncedSearch,
        statusFilter,
        methodFilter,
        start: dateRange.start,
        end: dateRange.end,
    });

    return useQuery<SalesHistoryQueryResult>({
        queryKey,
        enabled: hasValidScope && targetSiteIds.length > 0,
        placeholderData: keepPreviousData,
        staleTime: 15_000,
        queryFn: async () => {
            const fallback = () => buildOfflineFallback(allSales, targetSiteIds, {
                search: debouncedSearch,
                status: statusFilter,
                method: methodFilter,
                dateRange,
                page,
                pageSize,
            });

            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                return fallback();
            }

            try {
                const offset = (page - 1) * pageSize;
                const { data, count } = await salesService.getAll(
                    effectiveSiteId,
                    pageSize,
                    offset,
                    {
                        search: debouncedSearch,
                        status: statusFilter,
                        method: methodFilter,
                        startDate: dateRange.start,
                        endDate: dateRange.end,
                        siteIds: targetSiteIds,
                        countryCode: activeCountry,
                    }
                );
                return { data, count, isOfflineFallback: false };
            } catch (err) {
                logger.warn('useSalesHistoryQuery', 'Network fetch failed, falling back to local sales cache', {
                    error: err instanceof Error ? err.message : String(err),
                });
                return fallback();
            }
        },
    });
}

export function useSaleDetailQuery(saleId: string | null) {
    return useQuery<SaleRecord>({
        queryKey: SALES_HISTORY_KEYS.detail(saleId),
        enabled: Boolean(saleId),
        staleTime: 60_000,
        retry: 1,
        queryFn: () => salesService.getById(saleId as string),
    });
}

export function useSaleAuditMovementsQuery(
    sale: SaleRecord | null,
    enabled: boolean,
    fallbackMovements: StockMovement[]
) {
    const saleId = sale?.id ?? null;
    const siteId = sale?.siteId;
    const receiptNumber = sale?.receiptNumber;

    return useQuery<StockMovement[]>({
        queryKey: SALES_HISTORY_KEYS.audit(saleId, siteId),
        enabled: Boolean(saleId) && enabled,
        staleTime: 60_000,
        retry: 1,
        queryFn: async () => {
            const matchFallback = () => (fallbackMovements || [])
                .filter((m) => m.reason?.includes(saleId as string) || (receiptNumber ? m.reason?.includes(receiptNumber) : false))
                .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

            if (typeof navigator !== 'undefined' && !navigator.onLine) {
                return matchFallback();
            }

            try {
                return await stockMovementsService.getBySaleReference(saleId as string, receiptNumber, siteId, 50);
            } catch (err) {
                logger.warn('useSaleAuditMovementsQuery', 'Failed to fetch sale stock movements, using cached movements', {
                    saleId,
                    error: err instanceof Error ? err.message : String(err),
                });
                return matchFallback();
            }
        },
    });
}
