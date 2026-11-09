// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGroupCommand } from '../../hooks/useGroupCommand';
const mock = vi.hoisted(() => ({ role: 'group_ceo', regions: vi.fn(), summary: vi.fn() }));
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: { id: 'actor', role: mock.role } }) }));
vi.mock('../../utils/localization', () => ({ getRegisteredCountries: () => [{ code:'ET',currencyCode:'ETB' },{ code:'KE',currencyCode:'KES' }] }));
vi.mock('../../services/regions.service', () => ({ regionsService: { getRegions: mock.regions } }));
vi.mock('../../services/territory-overview.service', () => ({ territoryOverviewService: { summary: mock.summary } }));
const clients: QueryClient[]=[];
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); });
beforeEach(() => { vi.clearAllMocks(); mock.role='group_ceo'; mock.regions.mockImplementation(async country => [{ code:country+'1',country }]); mock.summary.mockImplementation(async (_region,country) => [{ today_sales_total:country==='ET'?100:200 }]); });
function open() { const client=new QueryClient({ defaultOptions:{queries:{retry:false}} });clients.push(client);return renderHook(useGroupCommand,{wrapper:({children}:{children:React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>}); }
it('keeps each country query and monetary total separate', async () => {
 const {result}=open(); await waitFor(()=>expect(result.current.countries.every(row=>row.query.isSuccess)).toBe(true));
 expect(mock.summary).toHaveBeenCalledWith('ET1','ET');expect(mock.summary).toHaveBeenCalledWith('KE1','KE');
 expect(result.current.countries[0].query.data?.rows[0].today_sales_total).toBe(100);
 expect(result.current.countries[1].query.data?.rows[0].today_sales_total).toBe(200);
});
it('does not report a partial country total when a region fails', async () => {
 mock.regions.mockResolvedValue([{code:'ADD',country:'ET'},{code:'ADA',country:'ET'}]);
 mock.summary.mockImplementation(async region=>{if(region==='ADA')throw new Error('Unavailable');return [];});
 const {result}=open();await waitFor(()=>expect(result.current.countries[0].query.isError).toBe(true));expect(result.current.countries[0].query.data).toBeUndefined();
});
it('does not query group data for country leadership', async () => {
 mock.role='country_managing_director';const {result}=open();expect(result.current.enabled).toBe(false);expect(mock.regions).not.toHaveBeenCalled();expect(mock.summary).not.toHaveBeenCalled();
});
