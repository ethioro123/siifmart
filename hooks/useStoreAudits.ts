import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { storeAuditsService } from '../services/store-audits.service';
import type { Country } from '../utils/localization';
import type { StoreOperationsAudit } from '../components/dashboard/types';

export function useStoreAudits(country: Country, limit = 25) {
    return useQuery({
        queryKey: ['storeAudits', country, limit],
        queryFn: () => storeAuditsService.fetchAudits(country, limit),
        enabled: Boolean(country),
        staleTime: 60_000,
    });
}

export function useCreateStoreAudit(country: Country) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (auditData: Omit<StoreOperationsAudit, 'id' | 'created_at'>) =>
            storeAuditsService.createAudit(auditData),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['storeAudits', country] });
        },
    });
}
