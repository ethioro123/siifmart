import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { readHRPolicy, saveHRPolicy } from '../services/hrPolicySettings';
import { useStore } from '../contexts/CentralStore';
import type { HRCountryPolicy } from '../types/hr-advanced';

export function useHRPolicySettings(country: string) {
    const { user, showToast } = useStore();
    const client = useQueryClient();
    const queryKey = ['hr-country-policy', country, user?.id];
    const query = useQuery({
        queryKey, queryFn: () => readHRPolicy(country), enabled: Boolean(user?.id && country),
        retry: false, refetchOnWindowFocus: false,
    });
    const save = useMutation({
        mutationFn: (policy: HRCountryPolicy) => saveHRPolicy(country, policy, user?.name || 'HR Admin'),
        onSuccess: saved => {
            client.setQueryData(['hr-country-policy', saved.country_code, user?.id], saved);
            showToast('Workforce policy saved for ' + saved.country_code, 'success');
        },
        onError: error => showToast(error.message, 'error'),
    });
    return { query, save };
}
