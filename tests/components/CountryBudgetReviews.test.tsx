// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CountryBudgetReviews } from '../../components/regional-ops/CountryBudgetReviews';
import type { Region } from '../../types';
const mock=vi.hoisted(()=>({role:'country_managing_director',budget:vi.fn()}));
vi.mock('../../contexts/CentralStore',()=>({useStore:()=>({user:{id:'director',role:mock.role}})}));
vi.mock('../../services/regions.service',()=>({regionsService:{getRegionBudgetStatus:mock.budget}}));
const clients:QueryClient[]=[];
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());});beforeEach(()=>{vi.clearAllMocks();mock.role='country_managing_director';mock.budget.mockResolvedValue({currency:'ETB',currentMonthSpend:100,monthlyBudget:1000,autonomousPoLimit:500,isOverBudget:false,isNearCap:false});});
function open(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);render(<MemoryRouter><QueryClientProvider client={client}><CountryBudgetReviews regions={[{code:'ADD',name:'Addis',country:'ET'}] as Region[]} country="ET"/></QueryClientProvider></MemoryRouter>);}
it('shows server budget evidence with an explicit regional control link',async()=>{open();expect(await screen.findByText('Within configured limits')).toBeTruthy();expect(mock.budget).toHaveBeenCalledWith('ADD');expect(screen.getByRole('link',{name:'Open regional controls'}).getAttribute('href')).toBe('/regional-ops?desk=operations&regionCode=ADD');});
it('does not query financial budgets for country HR',()=>{mock.role='country_hr_director';open();expect(mock.budget).not.toHaveBeenCalled();expect(screen.queryByText('Regional procurement budgets')).toBeNull();});
