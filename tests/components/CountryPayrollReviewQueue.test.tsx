// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CountryPayrollReviewQueue } from '../../components/employees/CountryPayrollReviewQueue';
const mock=vi.hoisted(()=>({ role:'country_managing_director', list:vi.fn(), command:vi.fn() }));
vi.mock('../../contexts/CentralStore',()=>({useStore:()=>({user:{id:'reviewer',role:mock.role}})}));
vi.mock('../../services/payroll-runs.service',()=>({payrollRunsService:{reviewQueue:mock.list}}));
vi.mock('../../hooks/usePayrollCommands',()=>({usePayrollCommands:()=>({mutateAsync:mock.command,isPending:false})}));
const clients:QueryClient[]=[];
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());});
beforeEach(()=>{vi.clearAllMocks();mock.role='country_managing_director';mock.list.mockResolvedValue([{id:'run-ada',siteId:'ada',countryCode:'ET',period:'November 2026',status:'pending_hr',employeeCount:3,currency:'ETB',totalGrossSalaries:100,totalBonuses:0,totalDeductions:0,totalNetPayout:100,initiatedBy:'Preparer'}]);mock.command.mockResolvedValue({id:'run-ada'});});
function open(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);render(<QueryClientProvider client={client}><CountryPayrollReviewQueue country="ET" sites={[{id:'ada',name:'Adama warehouse'}]}/></QueryClientProvider>);}
it('loads across the country and certifies the explicitly selected run with review evidence',async()=>{
 open();fireEvent.click(await screen.findByRole('button',{name:'Review payroll'}));
 expect(mock.list).toHaveBeenCalledWith('ET',0);
 const button=screen.getByRole('button',{name:'Certify as HR'});expect((button as HTMLButtonElement).disabled).toBe(true);
 fireEvent.change(screen.getByLabelText(/Review evidence/),{target:{value:'Roster and attendance reviewed'}});fireEvent.click(button);
 await waitFor(()=>expect(mock.command).toHaveBeenCalledWith({action:'hr',id:'run-ada',notes:'Roster and attendance reviewed'}));
 expect(await screen.findByText('Payroll review saved.')).toBeTruthy();
});
it('does not expose payroll data to a technology director',()=>{mock.role='country_technology_director';open();expect(mock.list).not.toHaveBeenCalled();expect(screen.queryByText('Country payroll reviews')).toBeNull();});
it('retains separate signatories and never offers finance sign-off to the HR signatory',async()=>{
 mock.list.mockResolvedValue([{id:'run-ada',siteId:'ada',countryCode:'ET',period:'November 2026',status:'pending_finance',employeeCount:3,currency:'ETB',totalGrossSalaries:100,totalBonuses:0,totalDeductions:0,totalNetPayout:100,hrApprovedById:'reviewer'}]);
 open();fireEvent.click(await screen.findByRole('button',{name:'Review payroll'}));expect(screen.queryByRole('button',{name:'Sign as Finance'})).toBeNull();
});
it('keeps a rejected decision visible and never claims it was saved',async()=>{
 mock.command.mockRejectedValue(new Error('Independent reviewer required'));
 open();fireEvent.click(await screen.findByRole('button',{name:'Review payroll'}));
 fireEvent.change(screen.getByLabelText(/Review evidence/),{target:{value:'Roster and attendance reviewed'}});
 fireEvent.click(screen.getByRole('button',{name:'Certify as HR'}));
 expect(await screen.findByText('Independent reviewer required')).toBeTruthy();expect(screen.queryByText('Payroll review saved.')).toBeNull();
});
