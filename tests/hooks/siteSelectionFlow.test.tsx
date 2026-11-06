// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCountryScoping } from '../../contexts/hooks/useCountryScoping';
import { useInitialSiteSelection } from '../../contexts/hooks/useInitialSiteSelection';
import type { Site, User } from '../../types';
vi.mock('../../services/regions.service', () => ({ regionsService: { getRegions: vi.fn().mockResolvedValue([
    { code: 'ADD', country: 'ET', admin_hub_site_id: 'add-hub' }, { code: 'ADA', country: 'ET', admin_hub_site_id: 'ada-hub' }, { code: 'EMPTY', country: 'ET' }
]) } }));
afterEach(cleanup);
const sites = [
    { id: 'hq', code: 'ET-HQ', name: 'Country HQ', type: 'Administration', country: 'ET' },
    { id: 'add-hub', code: 'ADD', name: 'Addis hub', type: 'Administration', country: 'ET', region_code: 'ADD' },
    { id: 'add-store', code: 'ADD-ST-01', name: 'Addis store', type: 'Store', country: 'ET', region_code: 'ADD' },
    { id: 'ada-hub', code: 'ADA', name: 'Adama hub', type: 'Administration', country: 'ET', region_code: 'ADA' },
    { id: 'ada-store', code: 'ADA-ST-01', name: 'Adama store', type: 'Store', country: 'ET', region_code: 'ADA' },
    { id: 'ke', code: 'NRB', name: 'Kenya site', type: 'Warehouse', country: 'KE', region_code: 'NRB' }
] as Site[];
function setup(user: User) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return renderHook(() => {
        const [id, setId] = useState(user.siteId || 'hq');
        useInitialSiteSelection(user, sites, id, setId, 'ET');
        const scope = useCountryScoping({ user, country: 'ET', sites, activeSiteId: id, setActiveSiteId: setId, allOrders: [], allSales: [], employees: [], movements: [], shifts: [], expenses: [], allProducts: [], suppliers: [] });
        return { ...scope, id };
    }, { wrapper });
}
it('preserves a country director site selection and aligns the regional lens', async () => {
    const { result } = setup({ id: 'director', role: 'country_operations_director', siteId: 'hq' } as User);
    await waitFor(() => expect(result.current.regions.length).toBe(3));
    act(() => result.current.setActiveSite('ada-store'));
    expect(result.current.id).toBe('ada-store');
    expect(result.current.activeRegionCode).toBe('ADA');
    act(() => result.current.setActiveSite('add-store'));
    expect(result.current.id).toBe('add-store');
    expect(result.current.activeRegionCode).toBe('ADD');
    act(() => result.current.setActiveSite('ke'));
    expect(result.current.id).toBe('add-store');
});
it('moves between region hubs using the full country directory and returns to HQ', async () => {
    const { result } = setup({ id: 'director', role: 'country_finance_director', siteId: 'hq' } as User);
    await waitFor(() => expect(result.current.regions.length).toBe(3));
    act(() => result.current.setActiveRegionCode('ADD'));
    expect(result.current.id).toBe('add-hub');
    expect(result.current.scopedSites.map(site => site.id)).not.toContain('ada-hub');
    act(() => result.current.setActiveRegionCode('ADA'));
    expect(result.current.id).toBe('ada-hub');
    act(() => result.current.setActiveRegionCode('EMPTY'));
    expect(result.current.activeRegionCode).toBe('ADA');
    act(() => result.current.setActiveRegionCode(null));
    expect(result.current.id).toBe('hq');
    expect(result.current.activeRegionCode).toBeNull();
});
it('preserves regional manager selections inside the region and refuses scope expansion', () => {
    const { result } = setup({ id: 'manager', role: 'regional_operations_manager', siteId: 'add-hub', region_code: 'ADD' } as User);
    act(() => result.current.setActiveSite('add-store'));
    expect(result.current.id).toBe('add-store');
    act(() => result.current.setActiveSite('ada-store'));
    act(() => result.current.setActiveRegionCode('ADA'));
    expect(result.current.id).toBe('add-store');
    expect(result.current.activeRegionCode).toBe('ADD');
});
