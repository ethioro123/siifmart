// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import NotificationSettings from '../../components/settings/NotificationSettings';
import IntegrationsSettings from '../../components/settings/IntegrationsSettings';
import { MobileGatewaysSettingsCard } from '../../components/settings/MobileGatewaysSettingsCard';

const state = vi.hoisted(() => ({ country: 'ET', site: 'one', toast: vi.fn() }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({
    effectiveCountry: state.country, activeSite: { id: state.site }, settings: { country: state.country },
}) }));
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: { id: 'manager' }, showToast: state.toast }) }));
vi.mock('../../contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
beforeEach(() => { localStorage.clear(); state.country = 'ET'; state.site = 'one'; state.toast.mockReset(); });
afterEach(cleanup);

it('opens actual payment settings and shows the integration guide', () => {
    const onPayments = vi.fn();
    render(<IntegrationsSettings onPayments={onPayments} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Payment settings' })[0]);
    expect(onPayments).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('View Documentation'));
    expect(screen.getByText('Integration setup')).toBeTruthy();
});
it('submits only local gateway fields and keeps edits after a failed save', async () => {
    const save = vi.fn().mockRejectedValue(new Error('declined'));
    render(<MobileGatewaysSettingsCard settings={{ telebirrEnabled: true }} onSave={save} isSaving={false} />);
    const toggle = screen.getByRole('switch', { name: 'Telebirr' });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Save Gateways' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({
        telebirrEnabled: false, telebirrMerchantId: '', cbeBirrEnabled: true, cbeBirrMerchantCode: '',
    }));
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(state.toast).not.toHaveBeenCalled();
});
it('retains preview switches on this device and isolates each site and country', () => {
    const sms = () => screen.getByRole('switch', { name: 'Toggle SMS preview' });
    render(<NotificationSettings />);
    fireEvent.click(sms());
    cleanup();
    render(<NotificationSettings />);
    expect(sms().getAttribute('aria-checked')).toBe('true');
    cleanup();
    state.site = 'two';
    render(<NotificationSettings />);
    expect(sms().getAttribute('aria-checked')).toBe('false');
    cleanup();
    state.country = 'KE';
    state.site = 'one';
    render(<NotificationSettings />);
    expect(sms().getAttribute('aria-checked')).toBe('false');
});
