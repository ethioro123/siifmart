// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GroupCommand from '../../pages/GroupCommand';
const state=vi.hoisted(()=>({enabled:true}));
vi.mock('../../hooks/useGroupCommand',()=>({useGroupCommand:()=>({enabled:state.enabled,refresh:vi.fn(),countries:[
 {country:{code:'ET',name:'Ethiopia',currencyCode:'ETB'},query:{isSuccess:true,data:{regions:[{}],rows:[{today_sales_total:100,monthly_sales_total:500,escalated_po_count:1,pending_receives:2,low_stock_count:3}]}}},
 {country:{code:'KE',name:'Kenya',currencyCode:'KES'},query:{isSuccess:true,data:{regions:[{}],rows:[{today_sales_total:200,monthly_sales_total:700,escalated_po_count:2,pending_receives:4,low_stock_count:5}]}}}
]})}));
afterEach(()=>{cleanup();state.enabled=true;});
it('shows country currencies separately and offers only selected-country navigation',()=>{
 render(<MemoryRouter><GroupCommand/></MemoryRouter>);
 expect(screen.getByRole('heading',{name:'Group Command'})).toBeTruthy();expect(screen.getByText('Today sales (ETB)')).toBeTruthy();expect(screen.getByText('Today sales (KES)')).toBeTruthy();
 expect(screen.queryByText('300')).toBeNull();expect(screen.getByRole('link',{name:'Open selected country’s Country Command'}).getAttribute('href')).toBe('/country-command');
 expect(screen.queryByRole('combobox')).toBeNull();
});
it('does not render the country portfolio for another role',()=>{state.enabled=false;render(<MemoryRouter><GroupCommand/></MemoryRouter>);expect(screen.getByRole('alert').textContent).toContain('Group CEO');expect(screen.queryByText('Today sales (ETB)')).toBeNull();});
