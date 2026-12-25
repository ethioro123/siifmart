import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inventoryRequestsService } from '../services/inventory-requests.service';
import { PRODUCT_APPROVAL_INBOX_KEY } from '../utils/approvalInbox';
import { logger } from '../utils/logger';

export interface UseMerchandisingReviewsParams {
    country: string;
    regionCode?: string;
    activeSiteId?: string;
    userId?: string;
    statusFilter: 'pending' | 'completed' | 'all';
    page: number;
    focusedRequest?: string;
    focusedRevision?: string;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
}

export type ReviewDecisionAction = 'approve' | 'finance' | 'reject';

export function useMerchandisingReviews({
    country,
    regionCode,
    activeSiteId,
    userId,
    statusFilter,
    page,
    focusedRequest,
    focusedRevision,
    addNotification,
}: UseMerchandisingReviewsParams) {
    const queryClient = useQueryClient();

    const queryKey = [
        'merchandising_reviews',
        country,
        regionCode,
        activeSiteId,
        userId,
        statusFilter,
        page,
        focusedRequest,
        focusedRevision,
    ];

    const reviewsQuery = useQuery({
        queryKey,
        queryFn: () =>
            inventoryRequestsService.getMerchandisingRequests(country, {
                page,
                limit: 25,
                status: focusedRequest || focusedRevision ? 'all' : statusFilter,
                requestId: focusedRevision ? undefined : focusedRequest,
                layoutRevisionId: focusedRevision,
            }),
    });

    const decision = useMutation({
        mutationFn: async ({
            id,
            action,
            reason,
        }: {
            id: string;
            action: ReviewDecisionAction;
            reason?: string;
        }) => {
            if (action === 'approve') {
                return { action, ...(await inventoryRequestsService.approveProductEdit(id)) };
            }
            if (action === 'finance') {
                await inventoryRequestsService.signoffMerchandisingPrice(id);
                return { action, applied: false, approvalCount: 0, workflow: undefined };
            }
            if (action === 'reject') {
                if (!reason?.trim()) throw new Error('A rejection reason is required');
                await inventoryRequestsService.rejectProductEdit(id, reason.trim());
                return { action, applied: false, approvalCount: 0, workflow: undefined };
            }
            throw new Error(`Unsupported action: ${action}`);
        },
        onSuccess: (result) => {
            queryClient.invalidateQueries({ queryKey: [PRODUCT_APPROVAL_INBOX_KEY] });
            queryClient.invalidateQueries({ queryKey: ['merchandising_reviews'] });
            queryClient.invalidateQueries({ queryKey: ['inventory_requests'] });
            queryClient.invalidateQueries({ queryKey: ['products'] });
            queryClient.invalidateQueries({ queryKey: ['price_manager_catalog'] });

            if (result.action === 'reject') {
                addNotification('success', 'Proposal has been rejected.');
            } else if (result.action === 'finance') {
                addNotification('success', 'Finance signoff recorded.');
            } else if (result.applied) {
                addNotification(
                    'success',
                    result.workflow === 'price'
                        ? 'Price change approved and applied.'
                        : 'Three approvals received. Product edit applied.'
                );
            } else {
                addNotification('success', `Regional approval recorded (${result.approvalCount}/3).`);
            }
        },
        onError: (error) => {
            logger.error('MerchandisingReviewsTab', 'Decision failed', error as Error);
            addNotification('alert', `Decision failed: ${(error as Error).message}`);
        },
    });

    return {
        reviewsQuery,
        decision,
    };
}
