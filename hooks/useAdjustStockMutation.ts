import { useMutation, useQueryClient } from '@tanstack/react-query';
import { inventoryRequestsService } from '../services/supabase.service';
import { useData } from '../contexts/DataContext';
import { useStore } from '../contexts/CentralStore';
import { PendingInventoryChange } from '../types';
import { logger } from '../utils/logger';
import { PRODUCT_APPROVAL_INBOX_KEY } from '../utils/approvalInbox';

interface AdjustStockParams {
    productId: string;
    productName: string;
    productSku: string;
    siteId: string;
    countryCode?: string;
    quantity: number;
    type: 'IN' | 'OUT';
    reason: string;
    canApprove: boolean;
    expiryDate?: string;
    batchNumber?: string;
}

export function useAdjustStockMutation() {
    const queryClient = useQueryClient();
    const { addNotification } = useData();
    const { user } = useStore();

    return useMutation({
        mutationFn: async (params: AdjustStockParams) => {
            const { productId, productName, productSku, siteId, countryCode, quantity, type, reason } = params;

            // Zero-Trust 4-Eyes Dual Control: ALL manual stock adjustments must pass through
            // an independent supervisory approval in inventory_requests + apply_inventory_stock_request RPC.
            const request: Omit<PendingInventoryChange, 'id'> = {
                productId,
                productName,
                productSku,
                siteId,
                countryCode: countryCode || (user as any)?.country || 'ET',
                changeType: 'stock_adjustment',
                requestedBy: user?.name || 'Unknown',
                requestedAt: new Date().toISOString(),
                status: 'pending',
                adjustmentType: type,
                adjustmentQty: quantity,
                adjustmentReason: reason
            };
            await inventoryRequestsService.create(request);
            return { type: 'request' as const, productName };
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['inventory_requests'] });
            queryClient.invalidateQueries({ queryKey: [PRODUCT_APPROVAL_INBOX_KEY] });
            addNotification('info', 'Stock adjustment request submitted for approval');
        },
        onError: (error: any) => {
            logger.error('useAdjustStockMutation', 'Stock adjustment failed:', error);
            addNotification('alert', error.message || 'Failed to process adjustment');
        }
    });
}
