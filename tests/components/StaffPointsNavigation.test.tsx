// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StaffProfileNavigation from '../../components/staff-profile/StaffProfileNavigation';
import { canViewStaffPoints } from '../../utils/staffPointsEligibility';
import type { Employee, Site, SiteType, SystemConfig } from '../../types';

afterEach(cleanup);

const employee = { status: 'Active' } as Employee;

function renderProfileNavigation(type: SiteType | undefined, settings = {} as SystemConfig, worker = employee) {
    const site = type ? { type, country: 'KE' } as Site : undefined;
    render(<StaffProfileNavigation idPrefix="profile-test" canViewDocuments activeProfileTab="overview" setActiveProfileTab={vi.fn()}
        canViewPayroll={false} canViewPoints={canViewStaffPoints(worker, site, settings)} />);
    return screen.queryAllByRole('tab', { name: 'Points' });
}

describe('staff profile Points tab', () => {
    it.each(['Store', 'Warehouse', 'Distribution Center'] satisfies SiteType[])('shows a single Points control for an enabled %s', type => {
        expect(renderProfileNavigation(type)).toHaveLength(1);
    });

    it.each(['Administration', 'Administrative', 'HQ', 'Headquarters', 'Central Operations', 'Dark Store', 'Online Store', undefined] satisfies Array<SiteType | undefined>)(
        'hides Points for %s and leaves Overview available',
        type => {
            expect(renderProfileNavigation(type)).toHaveLength(0);
            expect(screen.getAllByRole('tab', { name: 'Overview' })).toHaveLength(1);
        },
    );

    it.each([
        ['Store', 'posBonusEnabled'],
        ['Warehouse', 'bonusEnabled'],
        ['Distribution Center', 'dcPointsEnabled'],
    ] as const)('uses the %s switch for the assigned country', (type, flag) => {
        const settings = { countryConfigs: { KE: { [flag]: false }, ET: { [flag]: true } } } as unknown as SystemConfig;
        expect(renderProfileNavigation(type, settings)).toHaveLength(0);
    });

    it('hides Points for inactive workers at eligible workplaces', () => {
        expect(renderProfileNavigation('Warehouse', {} as SystemConfig, { ...employee, status: 'Terminated' })).toHaveLength(0);
    });
});
