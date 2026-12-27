import { useMutation, useQueryClient } from '@tanstack/react-query';
import { submitStoreExpenseRequest } from '../services/store-expenses.service';
import { APPROVAL_INBOX_KEY } from '../utils/unifiedApprovalInbox';

export function useStoreExpenseRequest() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: submitStoreExpenseRequest,
        onSuccess: (_, request) => {
            void queryClient.invalidateQueries({ queryKey: ['storeOperatingResults', request.country, request.siteId] });
            void queryClient.invalidateQueries({
                predicate: ({ queryKey }) => queryKey[0] === APPROVAL_INBOX_KEY && queryKey[3] === request.country,
            });
        },
    });
}
