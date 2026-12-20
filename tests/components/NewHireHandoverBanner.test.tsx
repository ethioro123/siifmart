// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NewHireHandoverBanner } from '../../components/employees/NewHireHandoverBanner';
import type { Employee } from '../../types';

vi.mock('../../services/employee-access.service', () => ({
    employeeAccessService: { prepare: vi.fn(), complete: vi.fn() }
}));

vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({ user: { id: 'ceo-1', role: 'group_ceo', name: 'Shukri Kamal' } })
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        employees: [],
        effectiveCountry: 'ET',
        activeSite: { id: 'hq-site', name: 'Central Operations', code: 'ET-HQ', country: 'ET' },
        sites: [
            { id: 'hq-site', name: 'Central Operations', code: 'ET-HQ', country: 'ET' },
            { id: 'ada-site', name: 'Adama Regional Administration', code: 'ADA', country: 'ET' }
        ],
        addNotification: vi.fn()
    })
}));

const abdalla: Employee = {
    id: 'emp-abdalla',
    code: 'ET-SIIF0040',
    name: 'Abdalla Mohammed',
    role: 'country_managing_director',
    status: 'Active',
    siteId: 'ada-site',
    email: 'et-siif0040@siifmart.com',
    phone: '+251910468383',
    department: 'Management',
    joinDate: '2026-12-19',
    performanceScore: 100,
    attendanceRate: 100,
    avatar: '',
    badges: ['New Recruit']
};

afterEach(cleanup);

describe('NewHireHandoverBanner country scope', () => {
    it('shows pending handovers across the active country on Employees even when activeSite differs', () => {
        const client = new QueryClient();
        render(
            <QueryClientProvider client={client}>
                <NewHireHandoverBanner scope="country" employeesOverride={[abdalla]} />
            </QueryClientProvider>
        );

        expect(screen.getByText('Staff access handover pending')).toBeTruthy();
        expect(screen.getByText('Abdalla Mohammed')).toBeTruthy();
        expect(screen.getByText(/Adama Regional Administration/)).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /Handover Credentials/i }));
        expect(screen.getByRole('button', { name: 'Prepare login access' })).toBeTruthy();
        expect(screen.getByText(/et-siif0040@siifmart\.com/)).toBeTruthy();
    });

    it('hides cross-site hires when using default site scope', () => {
        const client = new QueryClient();
        const { container } = render(
            <QueryClientProvider client={client}>
                <NewHireHandoverBanner employeesOverride={[abdalla]} />
            </QueryClientProvider>
        );
        expect(container.firstChild).toBeNull();
    });

    it('never prompts a manager to hand over their own login credentials', () => {
        const selfCeo: Employee = { ...abdalla, id: 'ceo-1', code: 'ET-SIIF0001', name: 'Shukri Kamal', role: 'group_ceo', siteId: 'hq-site' };
        const client = new QueryClient();
        const { container } = render(
            <QueryClientProvider client={client}>
                <NewHireHandoverBanner scope="country" employeesOverride={[selfCeo]} />
            </QueryClientProvider>
        );
        expect(container.firstChild).toBeNull();
    });

    it('keeps an unresolved handover visible after the new-hire period expires', () => {
        const unresolvedEmployee: Employee = {
            ...abdalla,
            id: 'emp-unresolved',
            name: 'Hana Tesfaye',
            joinDate: '2025-01-01',
            badges: []
        };
        const client = new QueryClient();
        render(
            <QueryClientProvider client={client}>
                <NewHireHandoverBanner scope="country" employeesOverride={[unresolvedEmployee]} />
            </QueryClientProvider>
        );

        expect(screen.getByText('Staff access handover pending')).toBeTruthy();
        expect(screen.getByText('Hana Tesfaye')).toBeTruthy();
    });
});
