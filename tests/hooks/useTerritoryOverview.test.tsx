// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useTerritoryOverview } from '../../hooks/useTerritoryOverview';
import type { User, Site } from '../../types';
const { state, summary } = vi.hoisted(() => ({ state: { user: {} as User }, summary: vi.fn() }));
const sites = [
    { id: 'hq', country: 'ET' }, { id: 'add', country: 'ET', region_code: 'ADD' }, { id: 'ada', country: 'ET', region_code: 'ADA' }
] as Site[];
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: state.user }) }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({ effectiveCountry: 'ET', settings: {}, sites: [sites[1]], countrySites: sites, employees: [], activeSite: sites[1] }) }));
vi.mock('../../services/territory-overview.service', () => ({ territoryOverviewService: { sites: async () => sites, summary } }));
vi.mock('../../services/regions.service', () => ({ regionsService: { getRegions: async () => [{ code: 'ADD', country: 'ET' }, { code: 'ADA', country: 'ET' }, { code: 'NRB', country: 'KE' }] } }));
const clients: QueryClient[] = [];
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); });
beforeEach(() => { summary.mockReset(); summary.mockImplementation(async (region: string) => [{ site_id: region === 'ADD' ? 'add' : 'ada', today_sales_total: region === 'ADD' ? 10 : 20 }]); });
function open(path = '/regional-ops', mode?: 'country') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client);
    const wrapper = ({ children }: { children: React.ReactNode }) => <MemoryRouter initialEntries={[path]}><QueryClientProvider client={client}>{children}</QueryClientProvider></MemoryRouter>;
    return renderHook(() => useTerritoryOverview(mode), { wrapper });
}
it('loads all country regions despite the currently selected facility and regional lens', async () => {
    state.user = { id: 'director', role: 'country_finance_director', siteId: 'hq' } as User;
    const { result } = open();
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(result.current.regions.map(region => region.code)).toEqual(['ADD', 'ADA']);
    expect(result.current.rows.reduce((sum, row) => sum + row.today_sales_total, 0)).toBe(30);
    expect(summary).not.toHaveBeenCalledWith('NRB', expect.anything());
});
it('pins a regional manager to their own region despite a different URL lens', async () => {
    state.user = { id: 'manager', role: 'regional_operations_manager', siteId: 'add', region_code: 'ADD' } as User;
    const { result } = open('/regional-ops?regionCode=ADA');
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(result.current.regions.map(region => region.code)).toEqual(['ADD']);
    expect(result.current.sites.map(site => site.id)).toEqual(['add']);
});
it('rejects facility inspection outside the assigned region', async () => {
    state.user = { id: 'manager', role: 'regional_operations_manager', siteId: 'add', region_code: 'ADD' } as User;
    const { result } = open('/regional-ops?siteId=ada');
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.inspection).toBeUndefined();
});
it('does not present partial country totals as complete when one regional summary fails', async () => {
    state.user = { id: 'director', role: 'country_finance_director', siteId: 'hq' } as User;
    summary.mockImplementation(async (region: string) => { if (region === 'ADA') throw new Error('Summary unavailable'); return []; });
    const { result } = open();
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.complete).toBe(false);
});

it('Country Command always includes every own-country region despite stale URL and active-site lenses', async () => {
    state.user = { id: 'director', role: 'country_managing_director', siteId: 'hq' } as User;
    const { result } = open('/country-command?regionCode=ADD&siteId=ada', 'country');
    await waitFor(() => expect(result.current.complete).toBe(true));
    expect(result.current.regions.map(region => region.code)).toEqual(['ADD', 'ADA']);
    expect(result.current.requestedSite).toBeNull();
    expect(result.current.regionalSummaries).toHaveLength(2);
});
