// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSiteCommand } from '../../hooks/useSiteCommand';
import type { User, Site } from '../../types';
const mock=vi.hoisted(()=>({user:{id:'manager',role:'warehouse_manager',siteId:'own'} as User,sites:[] as Site[],summary:vi.fn()}));
vi.mock('../../contexts/CentralStore',()=>({useStore:()=>({user:mock.user})}));
vi.mock('../../contexts/DataContext',()=>({useData:()=>({countrySites:mock.sites,sites:mock.sites,employees:[],effectiveCountry:'ET',activeSite:{id:'other'}})}));
vi.mock('../../services/territory-overview.service',()=>({territoryOverviewService:{summary:mock.summary}}));
const clients:QueryClient[]=[];
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());});beforeEach(()=>{vi.clearAllMocks();mock.user={id:'manager',role:'warehouse_manager',siteId:'own'} as User;mock.sites=[{id:'own',country:'ET',type:'Warehouse',status:'Active',region_code:'ADD'},{id:'other',country:'ET',type:'Warehouse',status:'Active',region_code:'ADA'}] as Site[];mock.summary.mockResolvedValue([{site_id:'own',today_sales_total:10},{site_id:'other',today_sales_total:99}]);});
function open(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);return renderHook(useSiteCommand,{wrapper:({children}:{children:React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});}
it('uses only the assigned site despite a different active facility and broad result',async()=>{const {result}=open();await waitFor(()=>expect(result.current.query.isSuccess).toBe(true));expect(result.current.site?.id).toBe('own');expect(result.current.query.data?.today_sales_total).toBe(10);expect(mock.summary).toHaveBeenCalledWith('ADD','ET');});
it('does not fetch another country or an unassigned site',()=>{mock.user.siteId='foreign';mock.sites.push({id:'foreign',country:'KE',type:'Store',region_code:'NRB'} as Site);const {result}=open();expect(result.current.allowed).toBe(false);expect(mock.summary).not.toHaveBeenCalled();});
it('does not grant site management to a frontline picker',()=>{mock.user.role='picker';const {result}=open();expect(result.current.allowed).toBe(false);expect(mock.summary).not.toHaveBeenCalled();});
