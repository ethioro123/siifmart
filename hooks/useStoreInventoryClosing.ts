import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storeInventoryClosingService } from '../services/store-inventory-closing.service';
import type { ClosingCommand, ClosingScope } from '../types/store-inventory-closing';

export function useStoreInventoryClosing(scope: ClosingScope, viewerId: string, page: number, shortages: boolean) {
    const queryClient = useQueryClient();
    const key = ['store-inventory-closing', viewerId, scope.country, scope.siteId] as const;
    const closing = useQuery({
        queryKey: [...key, scope.date, page, shortages],
        queryFn: () => storeInventoryClosingService.read(scope, page, shortages),
        enabled: Boolean(viewerId && scope.date),
    });
    const command = useMutation({
        mutationFn: (action: ClosingCommand) => storeInventoryClosingService.write(scope, action),
        onSuccess: async (_, action) => {
            await queryClient.invalidateQueries({ queryKey: action.action === 'start' || action.action === 'cancel'
                ? key : [...key, scope.date] });
        },
    });
    return { closing, command };
}
