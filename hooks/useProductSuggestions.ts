import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { productSuggestionsService } from '../services/product-suggestions.service';
import { APPROVAL_INBOX_KEY } from '../utils/unifiedApprovalInbox';
import type { ProductSuggestionStatus } from '../types/productSuggestion';

export interface ProductSuggestionsQueryOptions {
  page?: number;
  pageSize?: number;
  enabled?: boolean;
}

export function useProductSuggestions(
  countryCode: string,
  cacheScope: string,
  options?: ProductSuggestionsQueryOptions
) {
  const queryClient = useQueryClient();
  const page = options?.page ?? 1;
  const pageSize = options?.pageSize ?? 25;
  const enabled = (options?.enabled ?? true) && Boolean(countryCode);
  const baseKey = ['product-suggestions', countryCode];
  const queryKey = [...baseKey, cacheScope, page, pageSize];

  const suggestions = useQuery({
    queryKey,
    queryFn: () => productSuggestionsService.list(countryCode, page, pageSize),
    enabled,
    staleTime: 30_000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: baseKey });
    queryClient.invalidateQueries({ queryKey: [APPROVAL_INBOX_KEY] });
  };

  const submit = useMutation({
    mutationFn: (input: Parameters<typeof productSuggestionsService.create>[0]) =>
      productSuggestionsService.create(input),
    onSuccess: refresh,
  });

  const review = useMutation({
    mutationFn: (input: { id: string; decision: ProductSuggestionStatus; note: string }) =>
      productSuggestionsService.review(input.id, input.decision, input.note),
    onSuccess: refresh,
  });

  return { suggestions, submit, review, refresh };
}
