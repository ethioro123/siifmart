import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { purchaseRequisitionsService } from '../services/purchase-requisitions.service';
import { APPROVAL_INBOX_KEY } from '../utils/unifiedApprovalInbox';
import type { PurchaseRequisitionItem } from '../types/purchaseRequisition';

export interface PurchaseRequisitionsQueryOptions {
  page?: number;
  pageSize?: number;
  enabled?: boolean;
}

export function usePurchaseRequisitions(
  countryCode: string,
  cacheScope: string,
  options?: PurchaseRequisitionsQueryOptions
) {
  const queryClient = useQueryClient();
  const page = options?.page ?? 1;
  const pageSize = options?.pageSize ?? 25;
  const enabled = (options?.enabled ?? true) && Boolean(countryCode);
  const baseKey = ['purchase-requisitions', countryCode];
  const queryKey = [...baseKey, cacheScope, page, pageSize];

  const requests = useQuery({
    queryKey,
    queryFn: () => purchaseRequisitionsService.list(countryCode, page, pageSize),
    enabled,
    staleTime: 30_000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: baseKey });
    queryClient.invalidateQueries({ queryKey: [APPROVAL_INBOX_KEY] });
  };

  const submit = useMutation({
    mutationFn: (input: Parameters<typeof purchaseRequisitionsService.create>[0]) =>
      purchaseRequisitionsService.create(input),
    onSuccess: refresh,
  });

  const review = useMutation({
    mutationFn: (input: { id: string; decision: 'Approved' | 'Rejected'; reason: string }) =>
      purchaseRequisitionsService.review(input.id, input.decision, input.reason),
    onSuccess: refresh,
  });

  return { requests, submit, review, refresh };
}

export function useDestinationCatalog(siteId?: string) {
  return useQuery({
    queryKey: ['purchase-request-catalog', siteId],
    queryFn: () => purchaseRequisitionsService.listDestinationCatalog(siteId!),
    enabled: Boolean(siteId),
    staleTime: 60_000,
  });
}

export type { PurchaseRequisitionItem };
