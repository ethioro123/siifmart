import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Product } from '../types';
import { productsService } from '../services/products.service';

export function useNetworkSearch(searchTerm: string, siteIds: string[], country: string) {
    const [debounced, setDebounced] = useState(searchTerm.trim());

    useEffect(() => {
        const trimmed = searchTerm.trim();
        if (trimmed.length < 2) {
            setDebounced('');
            return;
        }
        const timer = setTimeout(() => setDebounced(trimmed), 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    const sortedSiteIds = useMemo(() => [...siteIds].sort(), [siteIds]);

    return useQuery({
        queryKey: ['network-inventory', 'search', country, sortedSiteIds, debounced],
        queryFn: async (): Promise<Product[]> => {
            const res = await productsService.getAll(
                undefined,
                25,
                0,
                { search: debounced, siteIds: sortedSiteIds },
                undefined,
                false
            );
            return res.data || [];
        },
        enabled: debounced.length >= 2 && sortedSiteIds.length > 0,
        staleTime: 30_000,
    });
}

export function useNetworkSiteProducts(siteId: string, country: string, enabled: boolean) {
    return useQuery({
        queryKey: ['network-inventory', 'site-products', country, siteId],
        queryFn: async (): Promise<Product[]> => {
            const res = await productsService.getAll(siteId, 25, 0, undefined, undefined, false);
            return res.data || [];
        },
        enabled: enabled && Boolean(siteId),
        staleTime: 60_000,
    });
}

export function useNetworkProductDistribution(
    product: Product | null,
    siteIds: string[],
    country: string,
    enabled: boolean
) {
    const sortedSiteIds = useMemo(() => [...siteIds].sort(), [siteIds]);
    const lookupKey = (product?.sku || '').trim() || (product?.name || '').trim();

    return useQuery({
        queryKey: ['network-inventory', 'distribution', country, lookupKey, sortedSiteIds],
        queryFn: () =>
            productsService.getNetworkDistribution(
                { sku: product?.sku, name: product?.name },
                sortedSiteIds
            ),
        enabled: enabled && Boolean(product && lookupKey) && sortedSiteIds.length > 0,
        staleTime: 60_000,
    });
}
