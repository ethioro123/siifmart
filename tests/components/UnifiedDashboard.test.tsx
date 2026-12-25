// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../../pages/Dashboard';
import type { useDashboardData } from '../../hooks/useDashboardData';
import type { UserRole } from '../../types';
const state=vi.hoisted(()=>({data:{} as ReturnType<typeof useDashboardData>}));
vi.mock('../../hooks/useDashboardData',()=>({useDashboardData:()=>state.data}));
vi.mock('../../hooks/useApprovalInbox',()=>({useApprovalInbox:()=>({enabled:true,data:{total:2,unavailable:0},isError:false,refetch:vi.fn()})}));
vi.mock('../../components/dashboard/shared/ExistingDashboardContent',()=>({ExistingDashboardContent:()=> <section aria-label="Original dashboard content">Original metrics, charts and controls</section>}));
vi.mock('../../components/dashboard/shared/ChartExplorer',()=>({ChartExplorer:({title}:{title:string})=><section aria-label={title}><h2>{title}</h2></section>}));
vi.mock('../../components/dashboard/shared/DashboardLocations',()=>({DashboardLocations:()=>null}));
vi.mock('../../components/regional-ops/CountryBudgetReviews',()=>({CountryBudgetReviews:()=>null}));
vi.mock('../../components/employees/CountryPayrollReviewQueue',()=>({CountryPayrollReviewQueue:()=>null}));
afterEach(cleanup);
function open(role:UserRole,path='/dashboard?view=global&siteId=foreign'){
 const countryWide=role==='group_ceo'||role.startsWith('country_');
 const row={site_id:'own',today_sales_total:100,monthly_sales_total:400,staff_count:2,pending_receives:3,low_stock_count:1,optimal_stock_count:4,out_of_stock_count:0,pending_picks:2,in_progress_packs:1,pending_po_count:1,escalated_po_count:0,variance_shift_count:0};
 state.data={user:{id:'actor',role},country:'ET',countryWide,territorial:countryWide||role.startsWith('regional_'),complete:true,error:false,scopeLabel:countryWide?'All regions':'Assigned workplace',rows:[row],refresh:vi.fn(),group:{enabled:role==='group_ceo',countries:[{country:{code:'ET',name:'Ethiopia',currencyCode:'ETB'},query:{isSuccess:true,data:{regions:[{}],rows:[row]}}}]},territory:{regions:[{code:'ADD',name:'Addis',country:'ET'}],regionalSummaries:[{region:{name:'Addis'},rows:[row]}],sites:[{id:'own',name:'Assigned facility'}]},workplace:{allowed:!countryWide,assigned:'own',site:{id:'own',name:'Assigned facility',type:'Warehouse'}}} as unknown as ReturnType<typeof useDashboardData>;
 render(<MemoryRouter initialEntries={[path]}><Dashboard/></MemoryRouter>);
}
it.each(['group_ceo','country_managing_director','regional_operations_manager','warehouse_manager'] as UserRole[])('renders one Dashboard for %s without nested dashboard selectors',role=>{
 open(role);expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1);expect(screen.getByRole('heading',{level:1}).textContent).toBe('Dashboard');
 expect(screen.queryByRole('navigation',{name:'Dashboard views'})).toBeNull();expect(screen.queryByRole('tablist')).toBeNull();
 expect(screen.getByRole('region',{name:'Original dashboard content'})).toBeTruthy();
 expect(screen.getByRole('region',{name:'Operating picture'})).toBeTruthy();
 expect(screen.queryByRole('heading',{name:/Global Dashboard|Country Dashboard|Regional Dashboard|Site Dashboard/})).toBeNull();
});
it('does not sum currencies and does not offer cross-level dashboard links',()=>{
 open('group_ceo');expect(screen.getByRole('region',{name:'Country operating figures'})).toBeTruthy();
 for(const link of screen.getAllByRole('link'))expect(link.getAttribute('href')).not.toMatch(/group-command|country-command|regional-ops|site-command|view=/);
});
it('shows leadership-only notice instead of infinite loading for floor staff',()=>{
 state.data={user:{id:'cashier-1',role:'cashier'},country:'ET',countryWide:false,territorial:false,complete:false,error:false,scopeLabel:'Bole Store',rows:[],refresh:vi.fn(),group:{enabled:false,countries:[]},territory:{regions:[],regionalSummaries:[],sites:[]},workplace:{allowed:false,assigned:'own',region:'ADD',site:{id:'own',name:'Bole Store',type:'Store'}}} as unknown as ReturnType<typeof useDashboardData>;
 render(<MemoryRouter initialEntries={['/dashboard']}><Dashboard/></MemoryRouter>);
 expect(screen.queryByText(/Loading authorised operating figures/)).toBeNull();
 expect(screen.getByText(/available to facility and regional leadership/i)).toBeTruthy();
});
