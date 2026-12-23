import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { readHRPolicy, saveHRPolicy } from '../services/hrPolicySettings';
import { useStore } from '../contexts/CentralStore';
import type { HRCountryPolicy } from '../types/hr-advanced';

export function workforcePolicyAccess(role: string | undefined) {
    const canEdit = role === 'group_ceo' || role === 'country_managing_director' || role === 'country_hr_director';
    return { canRead: canEdit || role === 'regional_hr_manager', canEdit };
}

export function useHRPolicySettings(country: string) {
    const { user, showToast } = useStore();
    const { canRead, canEdit } = workforcePolicyAccess(user?.role);
    const client = useQueryClient();
    const queryKey = ['hr-country-policy', country, user?.id];
    const query = useQuery({
        queryKey, queryFn: () => readHRPolicy(country), enabled: Boolean(user?.id && country && canRead),
        retry: false, refetchOnWindowFocus: false,
    });
    const save = useMutation({
        mutationFn: (policy: HRCountryPolicy) => {
            if (!canEdit || !user?.id) throw new Error('This account has read-only workforce policy access.');
            return saveHRPolicy(country, policy, user.name);
        },
        onSuccess: saved => {
            void client.invalidateQueries({ queryKey: ['leave-allowances', user?.id, saved.country_code] });
            void client.invalidateQueries({ queryKey: ['hr-access-review-threshold', user?.id, saved.country_code] });
            client.setQueryData(['hr-country-policy', saved.country_code, user?.id], saved);
            showToast('Workforce policy saved for ' + saved.country_code, 'success');
        },
        onError: error => showToast(error.message, 'error'),
    });
    return { query, save, canRead, canEdit };
}
