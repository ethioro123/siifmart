import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    getMasterProducts,
    approveMasterProduct,
    rejectMasterProduct,
    mergeMasterProduct,
    getMergeCandidates,
} from '../services/products/product-master.service';

export type CatalogGovernanceTab = 'pending' | 'approved' | 'merges';

interface UseCatalogGovernanceOptions {
    activeCountry: string;
    activeSubTab: CatalogGovernanceTab;
    actorName: string;
    onApproved?: () => void;
    onRejected?: () => void;
    onMerged?: () => void;
    onError?: (action: 'approve' | 'reject' | 'merge', error: Error) => void;
}

export function useCatalogGovernance({
    activeCountry,
    activeSubTab,
    actorName,
    onApproved,
    onRejected,
    onMerged,
    onError,
}: UseCatalogGovernanceOptions) {
    const queryClient = useQueryClient();

    const pendingQuery = useQuery({
        queryKey: ['masterCatalog', activeCountry, 'PENDING'],
        queryFn: () => getMasterProducts(activeCountry, 'PENDING', 50),
        staleTime: 30_000,
    });

    const approvedQuery = useQuery({
        queryKey: ['masterCatalog', activeCountry, 'APPROVED'],
        queryFn: () => getMasterProducts(activeCountry, 'APPROVED', 100),
        enabled: activeSubTab === 'approved',
        staleTime: 60_000,
    });

    const mergesQuery = useQuery({
        queryKey: ['masterCatalog', activeCountry, 'merges'],
        queryFn: () => getMergeCandidates(activeCountry),
        enabled: activeSubTab === 'merges',
        staleTime: 60_000,
    });

    const approveMutation = useMutation({
        mutationFn: ({ id }: { id: string }) => approveMasterProduct(id, actorName),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['masterCatalog', activeCountry] });
            void queryClient.invalidateQueries({ queryKey: ['products'] });
            onApproved?.();
        },
        onError: (err: Error) => onError?.('approve', err),
    });

    const rejectMutation = useMutation({
        mutationFn: ({ id, reason }: { id: string; reason: string }) =>
            rejectMasterProduct(id, actorName, reason),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['masterCatalog', activeCountry] });
            onRejected?.();
        },
        onError: (err: Error) => onError?.('reject', err),
    });

    const mergeMutation = useMutation({
        mutationFn: ({ surviving, deprecated }: { surviving: string; deprecated: string }) =>
            mergeMasterProduct(activeCountry, surviving, deprecated),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['masterCatalog', activeCountry] });
            void queryClient.invalidateQueries({ queryKey: ['products'] });
            onMerged?.();
        },
        onError: (err: Error) => onError?.('merge', err),
    });

    return {
        pendingProducts: pendingQuery.data ?? [],
        loadingPending: pendingQuery.isLoading,
        refetchPending: pendingQuery.refetch,
        approvedProducts: approvedQuery.data ?? [],
        loadingApproved: approvedQuery.isLoading,
        refetchApproved: approvedQuery.refetch,
        mergeCandidates: mergesQuery.data ?? [],
        loadingMerges: mergesQuery.isLoading,
        refetchMerges: mergesQuery.refetch,
        approveMutation,
        rejectMutation,
        mergeMutation,
    };
}
