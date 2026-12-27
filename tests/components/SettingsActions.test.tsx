// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import NotificationSettings from '../../components/settings/NotificationSettings';
import IntegrationsSettings from '../../components/settings/IntegrationsSettings';
import { MobileGatewaysSettingsCard } from '../../components/settings/MobileGatewaysSettingsCard';

const state = vi.hoisted(() => ({
    country: 'ET',
    site: 'one',
    toast: vi.fn(),
    saveNotif: vi.fn(),
}));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({
    effectiveCountry: state.country, activeSite: { id: state.site }, settings: { country: state.country },
}) }));
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: { id: 'manager', role: 'group_ceo', name: 'CEO' }, showToast: state.toast }) }));
vi.mock('../../contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
const notifData = vi.hoisted(() => ({
    ET: {
        country_code: 'ET',
        email_enabled: true,
        sms_enabled: false,
        smtp_host: 'smtp.postmarkapp.com',
        smtp_port: 587,
        smtp_security: 'TLS Encrypted',
        smtp_from_email: 'notifications@siifmart.com',
        sms_provider: 'Ethio Telecom Enterprise SMS',
        sms_sender_id: 'SIIFMART (+251 911 000 000)',
        templates: [
            { id: 'order_conf', name: 'Order Confirmation', subject: 'Order confirmed', body: 'Hello {{customer_name}}', channel: 'email' as const },
        ],
    },
    KE: {
        country_code: 'KE',
        email_enabled: true,
        sms_enabled: false,
        smtp_host: 'smtp.postmarkapp.com',
        smtp_port: 587,
        smtp_security: 'TLS Encrypted',
        smtp_from_email: 'notifications@siifmart.com',
        sms_provider: "Safaricom SMS / Africa's Talking",
        sms_sender_id: 'SIIFMART (+254 700 000 000)',
        templates: [
            { id: 'order_conf', name: 'Order Confirmation', subject: 'Order confirmed', body: 'Hello {{customer_name}}', channel: 'email' as const },
        ],
    },
}));
const stableRefetch = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useLiveSettings', () => ({
    useNotificationConfigSettings: (country: string) => ({
        canEdit: true,
        query: {
            isPending: false,
            isError: false,
            refetch: stableRefetch,
            data: country === 'KE' ? notifData.KE : notifData.ET,
        },
        saveMutation: {
            isPending: false,
            mutate: state.saveNotif,
        },
    }),
    useWebhookSubscriptions: () => ({
        canRead: true,
        canManage: true,
        query: { isPending: false, isError: false, data: [], refetch: stableRefetch },
        createMutation: { isPending: false, mutate: vi.fn() },
        toggleMutation: { isPending: false, mutate: vi.fn() },
        removeMutation: { isPending: false, mutate: vi.fn() },
    }),
}));

beforeEach(() => {
    localStorage.clear();
    state.country = 'ET';
    state.site = 'one';
    state.toast.mockReset();
    state.saveNotif.mockReset();
});
afterEach(cleanup);

const wrap = (ui: React.ReactElement) =>
    render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

it('opens actual payment settings and shows the integration guide', () => {
    const onPayments = vi.fn();
    wrap(<IntegrationsSettings onPayments={onPayments} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Payment settings' })[0]);
    expect(onPayments).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('View Documentation'));
    expect(screen.getByText('Integration setup')).toBeTruthy();
});
it('submits only local gateway fields and keeps edits after a failed save', async () => {
    const save = vi.fn().mockRejectedValue(new Error('declined'));
    wrap(<MobileGatewaysSettingsCard settings={{ telebirrEnabled: true }} onSave={save} isSaving={false} />);
    const toggle = screen.getByRole('switch', { name: 'Telebirr' });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Save Gateways' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({
        telebirrEnabled: false, telebirrMerchantId: '', cbeBirrEnabled: true, cbeBirrMerchantCode: '',
    }));
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(state.toast).not.toHaveBeenCalled();
});
it('persists notification channel changes via the live Supabase mutation hook', () => {
    wrap(<NotificationSettings />);
    const sms = screen.getByRole('switch', { name: 'Toggle SMS channel' });
    fireEvent.click(sms);
    expect(state.saveNotif).toHaveBeenCalledWith(expect.objectContaining({
        sms_enabled: true,
        sms_provider: 'Ethio Telecom Enterprise SMS',
    }));
});
