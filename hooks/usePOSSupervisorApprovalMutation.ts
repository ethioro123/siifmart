import { useCallback } from 'react';
import { posOverridesService } from '../services/pos-overrides.service';
import { openAuthorizedDrawer } from '../services/pos-drawer.service';

export function usePOSSupervisorApprovalMutation() {
    return useCallback(async (params: Parameters<typeof posOverridesService.authorize>[0]) => {
        const id = await posOverridesService.authorize(params);
        if (params.type === 'cart_void') {
            await posOverridesService.consumeVoid(id);
            return true;
        }
        return openAuthorizedDrawer(id, params.type).catch(() => false);
    }, []);
}
