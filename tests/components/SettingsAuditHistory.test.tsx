// @vitest-environment jsdom
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AuditSettings from '../../components/settings/AuditSettings';

const getHistoryPage = vi.hoisted(() => vi.fn());
vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({ settings: { country: 'KE' }, effectiveCountry: 'KE', activeSite: { id: 'site-1' } }),
}));
vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({ user: { id: 'auditor-1', role: 'regional_compliance_manager' }, showToast: vi.fn() }),
}));
vi.mock('../../services/system-logs.service', () => ({ systemLogsService: { getHistoryPage } }));
afterEach(cleanup);

it('loads saved audit events on entry and advances to the next server page', async () => {
    getHistoryPage.mockImplementation(async ({ page }) => ({
        rows: [{ id: `log-${page}`, created_at: '2026-12-23T12:00:00Z',
            action: `EVENT_${page}`, module: 'System', user_name: 'Operator' }],
        total: 26,
    }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><AuditSettings /></QueryClientProvider>);
    expect(await screen.findByText('EVENT_1')).toBeTruthy();
    expect(getHistoryPage).toHaveBeenCalledWith(expect.objectContaining({
        country: 'KE', siteId: 'site-1', page: 1, pageSize: 25,
    }), expect.anything());
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(await screen.findByText('EVENT_2')).toBeTruthy();
    await waitFor(() => expect(getHistoryPage).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }), expect.anything()));
    client.clear();
});
