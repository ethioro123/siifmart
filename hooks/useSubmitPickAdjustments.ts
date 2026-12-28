import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PRODUCT_APPROVAL_INBOX_KEY } from '../utils/approvalInbox';
import { pickAdjustmentsService } from '../services/pick-adjustments.service';

export function useSubmitPickAdjustments() {
    const client = useQueryClient();
    return useMutation({
        mutationFn: pickAdjustmentsService.submit,
        onSuccess: () => {
            void client.invalidateQueries({ queryKey: ['inventory_requests'] });
            void client.invalidateQueries({ queryKey: [PRODUCT_APPROVAL_INBOX_KEY] });
        }
    });
}
