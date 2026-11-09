// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SiteCommand from '../../pages/SiteCommand';
const state=vi.hoisted(()=>({store:true}));
vi.mock('../../hooks/useSiteCommand',()=>({useSiteCommand:()=>({user:{role:state.store?'store_manager':'warehouse_manager'},site:{id:'own',name:'Assigned facility',country:'ET',type:state.store?'Store':'Warehouse',code:'ADD-01'},allowed:true,assigned:'own',region:'ADD',query:{isSuccess:true,data:{site_id:'own',today_sales_total:100,staff_count:2,pending_receives:3,low_stock_count:4},refetch:vi.fn()}})}));
afterEach(cleanup);
it.each([true,false])('renders one assigned site and its appropriate operations (%s)',store=>{state.store=store;render(<MemoryRouter><SiteCommand/></MemoryRouter>);expect(screen.getByRole('heading',{level:1}).textContent).toContain('Site Command');expect(screen.getByText('Today sales (ETB)')).toBeTruthy();expect(screen.getByRole('link',{name:store?'POS Command':'Warehouse dashboard'}).getAttribute('href')).toBe(store?'/pos-dashboard':'/wms-dashboard');expect(screen.queryByRole('link',{name:store?'Warehouse dashboard':'POS Command'})).toBeNull();});
