import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useStore } from '../contexts/CentralStore';
import {
    securityPolicyService,
    notificationConfigService,
    webhookSubscriptionsService,
    type CountrySecurityPolicy,
    type CountryNotificationConfig,
    type WebhookEventType,
} from '../services/live-settings.service';

export function useSecurityPolicySettings(country: string) {
    const { user, showToast } = useStore();
    const queryClient = useQueryClient();
    const canEdit = [
        'group_ceo',
        'country_managing_director',
        'country_technology_director',
        'country_compliance_manager',
    ].includes(user?.role || '');

    const queryKey = ['country-security-policy', country] as const;

    const query = useQuery({
        queryKey,
        queryFn: () => securityPolicyService.getByCountry(country),
        enabled: Boolean(user?.id && country),
        staleTime: 60_000,
    });

    const saveMutation = useMutation({
        mutationFn: (policy: Omit<CountrySecurityPolicy, 'country_code'>) => {
            if (!canEdit) throw new Error('Unauthorized: Security policy updates require executive, technology, or compliance leadership.');
            return securityPolicyService.save(country, policy, user?.name || 'Admin');
        },
        onSuccess: (saved) => {
            queryClient.setQueryData(queryKey, saved);
            showToast(`Security policy saved for ${saved.country_code}.`, 'success');
        },
        onError: (err: Error) => {
            showToast(err.message || 'Failed to save security policy.', 'error');
        },
    });

    return { query, saveMutation, canEdit };
}

export function useNotificationConfigSettings(country: string) {
    const { user, showToast } = useStore();
    const queryClient = useQueryClient();
    const canEdit = [
        'group_ceo',
        'country_managing_director',
        'country_operations_director',
        'country_technology_director',
    ].includes(user?.role || '');

    const queryKey = ['country-notification-config', country] as const;

    const query = useQuery({
        queryKey,
        queryFn: () => notificationConfigService.getByCountry(country),
        enabled: Boolean(user?.id && country),
        staleTime: 60_000,
    });

    const saveMutation = useMutation({
        mutationFn: (config: Omit<CountryNotificationConfig, 'country_code' | 'updated_at' | 'updated_by'>) => {
            if (!canEdit) throw new Error('Unauthorized: Notification settings require Group CEO or Country Director access.');
            return notificationConfigService.save(country, config, user?.name || 'Admin');
        },
        onSuccess: (saved) => {
            queryClient.setQueryData(queryKey, saved);
            showToast(`Notification settings saved for ${saved.country_code}.`, 'success');
        },
        onError: (err: Error) => {
            showToast(err.message || 'Failed to save notification settings.', 'error');
        },
    });

    return { query, saveMutation, canEdit };
}

export function useWebhookSubscriptions(country: string) {
    const { user, showToast } = useStore();
    const queryClient = useQueryClient();
    const canRead = [
        'group_ceo',
        'country_managing_director',
        'country_technology_director',
        'regional_it_manager',
        'it_support',
    ].includes(user?.role || '');
    const canManage = [
        'group_ceo',
        'country_managing_director',
        'country_technology_director',
    ].includes(user?.role || '');

    const queryKey = ['country-webhook-subscriptions', country] as const;

    const query = useQuery({
        queryKey,
        queryFn: () => webhookSubscriptionsService.listByCountry(country),
        enabled: Boolean(user?.id && country && canRead),
        staleTime: 30_000,
    });

    const createMutation = useMutation({
        mutationFn: (input: { event_type: WebhookEventType; endpoint_url: string; description?: string }) => {
            if (!canManage) throw new Error('Unauthorized: Creating webhooks requires Group CEO, MD, or Technology Director access.');
            return webhookSubscriptionsService.create({
                country_code: country,
                ...input,
                created_by: user?.name || 'Admin',
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey });
            showToast('Webhook subscription saved.', 'success');
        },
        onError: (err: Error) => {
            showToast(err.message || 'Failed to save webhook subscription.', 'error');
        },
    });

    const toggleMutation = useMutation({
        mutationFn: (input: { id: string; is_active: boolean }) => {
            if (!canManage) throw new Error('Unauthorized: Updating webhooks requires Group CEO, MD, or Technology Director access.');
            return webhookSubscriptionsService.toggleActive(input.id, country, input.is_active);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey });
        },
        onError: (err: Error) => {
            showToast(err.message || 'Failed to update webhook status.', 'error');
        },
    });

    const removeMutation = useMutation({
        mutationFn: (id: string) => {
            if (!canManage) throw new Error('Unauthorized: Deleting webhooks requires Group CEO, MD, or Technology Director access.');
            return webhookSubscriptionsService.remove(id, country);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey });
            showToast('Webhook subscription removed.', 'success');
        },
        onError: (err: Error) => {
            showToast(err.message || 'Failed to remove webhook subscription.', 'error');
        },
    });

    return { query, createMutation, toggleMutation, removeMutation, canRead, canManage };
}
