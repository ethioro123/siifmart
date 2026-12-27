import { usesFacilityReceivingManifest } from '../utils/purchaseOrderReceiving';
import { useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useData } from '../contexts/DataContext';
import { useStore } from '../contexts/CentralStore';
import { purchaseOrdersService } from '../services/purchase-orders.service';
import { receivingWorkbenchService } from '../services/receiving-workbench.service';
import type { PurchaseOrder } from '../types';

/** Load authoritative PO items only when a worker opens a manifest for receiving. */
export function useReceivingManifestDetails(summaries: PurchaseOrder[]) {
    const { effectiveCountry, activeSite } = useData();
    const { user } = useStore();
    const client = useQueryClient();
    const [scanned, setScanned] = useState<PurchaseOrder[]>([]);
    const [requested, setRequested] = useState<string[]>([]);
    const scopeSite = user?.role === 'group_ceo' ? activeSite?.id : user?.siteId;
    const inScope = (po: PurchaseOrder) => Boolean(user?.id && scopeSite && effectiveCountry) &&
        po.siteId === scopeSite && (po.countryCode || po.country_code) === effectiveCountry;
    const catalog = [...summaries, ...scanned.filter(po => !summaries.some(summary => summary.id === po.id) && inScope(po))];
    const eligible = catalog.filter(po => requested.includes(po.id) && inScope(po));
    const manifestQuery = (po: Pick<PurchaseOrder, 'id' | 'updated_at' | 'status'>) => ({
        queryKey: ['receiving_manifest', effectiveCountry, scopeSite, user?.id, po.id, po.updated_at, po.status],
        queryFn: async () => {
            const detail = usesFacilityReceivingManifest(user?.role) && scopeSite && effectiveCountry
                ? await purchaseOrdersService.getById(po.id, { siteId: scopeSite, country: effectiveCountry })
                : await purchaseOrdersService.getById(po.id);
            if (!detail || detail.siteId !== scopeSite || (detail.countryCode || detail.country_code) !== effectiveCountry) throw new Error('Receiving manifest unavailable in this facility.');
            if (!detail.lineItems?.length) throw new Error('This purchase order has no receiving items.');
            return detail;
        },
        refetchOnMount: false,
        staleTime: 0
    });
    const details = useQueries({ queries: eligible.map(manifestQuery) });
    const byId = new Map(eligible.map((po, index) => [po.id, details[index]]));
    return {
        orders: catalog.map(po => byId.get(po.id)?.data || po),
        fetchManifest: async (po: PurchaseOrder) => {
            if (!inScope(po) || !catalog.some(summary => summary.id === po.id && inScope(summary))) {
                throw new Error('Receiving manifest unavailable in this facility.');
            }
            const detail = await client.fetchQuery(manifestQuery(po));
            setRequested(previous => previous.includes(po.id) ? previous : [...previous, po.id]);
            return detail;
        },
        lookupOrder: async (reference: string) => {
            if (!user?.id || !scopeSite || !effectiveCountry) return [];
            const matches = await receivingWorkbenchService.findOrder(scopeSite, effectiveCountry, reference);
            const scoped = matches.filter(match => match.site_id === scopeSite && match.country_code === effectiveCountry);
            const details = await Promise.all(scoped.map(match => client.fetchQuery(manifestQuery(match))));
            if (details.length) setScanned(details);
            return details;
        },
        loadManifest: (id: string) => {
            const existing = byId.get(id);
            if (existing) void existing.refetch();
            else setRequested(previous => [...previous, id]);
        },
        isLoadingManifest: (id: string) => Boolean(byId.get(id)?.isFetching),
        manifestError: (id: string) => byId.get(id)?.isError ? 'Could not load receiving items. Try again.' : undefined
    };
}
