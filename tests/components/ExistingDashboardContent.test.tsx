// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ExistingDashboardContent } from '../../components/dashboard/shared/ExistingDashboardContent';
import type { useDashboardData } from '../../hooks/useDashboardData';
import type { UserRole } from '../../types';
vi.mock('../../contexts/DataContext',()=>({useData:()=>({activeSite:{id:'own',type:state.type}})}));
const state=vi.hoisted(()=>({type:'Warehouse'}));
vi.mock('../../pages/CentralOperations',()=>({default:({embedded}:{embedded:boolean})=><section>Executive metrics and charts · {String(embedded)}</section>}));
vi.mock('../../pages/RegionalOperations',()=>({RegionalOperationsInline:()=><section>Regional metrics and controls</section>}));
vi.mock('../../pages/POSCommand',()=>({default:({embedded}:{embedded:boolean})=><section>Store reconciliation and charts · {String(embedded)}</section>}));
vi.mock('../../pages/WMSDashboard',()=>({default:({embedded}:{embedded:boolean})=><section>Warehouse flow and roster · {String(embedded)}</section>}));
afterEach(cleanup);
it.each([
 ['group_ceo',true,true,'Administration','Executive metrics and charts · true'],
 ['country_managing_director',true,true,'Administration','Executive metrics and charts · true'],
 ['regional_operations_manager',false,true,'Administration','Regional metrics and controls'],
 ['store_manager',false,false,'Store','Store reconciliation and charts · true'],
 ['warehouse_manager',false,false,'Warehouse','Warehouse flow and roster · true']
] as const)('preserves existing content for %s on the unified page',async(role,countryWide,territorial,type,label)=>{
 state.type=type;const data={user:{role:role as UserRole},countryWide,territorial,complete:true,workplace:{allowed:!territorial,site:{id:'own'}}} as unknown as ReturnType<typeof useDashboardData>;
 render(<ExistingDashboardContent data={data}/>);expect(await screen.findByText(label)).toBeTruthy();
 expect(screen.queryByRole('heading',{level:1})).toBeNull();
});

it('does not mount original store actions for a different operational site',()=>{
 state.type='Store';
 const data={user:{role:'store_manager'},countryWide:false,territorial:false,complete:true,workplace:{allowed:true,site:{id:'different'}}} as unknown as ReturnType<typeof useDashboardData>;
 const {container}=render(<ExistingDashboardContent data={data}/>);
 expect(container.textContent).toBe('');
});
