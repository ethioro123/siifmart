// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useWarehouseDashboardMetrics } from '../../hooks/useWarehouseDashboardMetrics';

const mock = vi.hoisted(() => ({ getAnalytics: vi.fn() }));
vi.mock('../../services/supabase.service', () => ({ stockMovementsService: { getAnalytics: mock.getAnalytics } }));
const clients: QueryClient[] = [];
beforeEach(() => { vi.clearAllMocks(); mock.getAnalytics.mockResolvedValue({ job_stats: { active: 2 }, flow_data: [] }); });
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); });
function open(site?: string, country = 'ET') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return renderHook(() => useWarehouseDashboardMetrics(site, country, new Date(2026, 9, 1), new Date(2026, 9, 31)), {
    wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

it('requests only the selected warehouse, country, and both local calendar bounds', async () => {
  const { result } = open('warehouse-1', 'ET');
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(mock.getAnalytics).toHaveBeenCalledWith('warehouse-1', '2026-10-01', '2026-10-31', 'ET');
});

it('does not query without a warehouse', () => {
  const { result } = open();
  expect(result.current.fetchStatus).toBe('idle');
  expect(mock.getAnalytics).not.toHaveBeenCalled();
});

it('treats an unconfirmed analytics response as unavailable', async () => {
  mock.getAnalytics.mockResolvedValue(null);
  const { result } = open('warehouse-1');
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
});
