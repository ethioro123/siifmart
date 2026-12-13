import { describe, it, expect } from 'vitest';
import { canSwitchRegion, getUserRegion } from '../../utils/permissions';
import type { Site, Employee } from '../../types';

describe('Regional Authority & Lens Scoping', () => {
    describe('canSwitchRegion', () => {
        it('permits National HQ executive roles to switch regional lenses', () => {
            expect(canSwitchRegion({ role: 'group_ceo' })).toBe(true);
            expect(canSwitchRegion({ role: 'group_ceo' })).toBe(true);
            expect(canSwitchRegion({ role: 'country_managing_director' })).toBe(true);
            expect(canSwitchRegion({ role: 'country_operations_director' })).toBe(true);
            expect(canSwitchRegion({ role: 'country_finance_director' })).toBe(true);
            expect(canSwitchRegion({ role: 'auditor' })).toBe(true);
        });

        it('denies decentralized regional staff, title-only spoofing, and branch floor staff from switching regional lenses', () => {
            expect(canSwitchRegion({ title: 'Chief Executive Officer' })).toBe(false);
            expect(canSwitchRegion({ role: 'regional_operations_manager' })).toBe(false);
            expect(canSwitchRegion({ role: 'regional_procurement_manager' })).toBe(false);
            expect(canSwitchRegion({ role: 'regional_finance_manager' })).toBe(false);
            expect(canSwitchRegion({ role: 'regional_hr_manager' })).toBe(false);
            expect(canSwitchRegion({ role: 'store_manager' })).toBe(false);
            expect(canSwitchRegion({ role: 'cashier' })).toBe(false);
            expect(canSwitchRegion({ role: 'picker' })).toBe(false);
            expect(canSwitchRegion(null)).toBe(false);
        });
    });

    describe('getUserRegion', () => {
        const mockSites: Partial<Site>[] = [
            { id: 'site-nrb-hub', code: 'NRB-01', regionCode: 'ke_nairobi', country: 'KE' },
            { id: 'site-msa-hub', code: 'MSA-01', regionCode: 'ke_mombasa', country: 'KE' },
            { id: 'site-add-hub', code: 'ADD-01', regionCode: 'et_addis', country: 'ET' }
        ];

        const mockEmployees: Partial<Employee>[] = [
            { id: 'emp-1', name: 'Amina', role: 'regional_operations_manager', regionCode: 'ke_mombasa', siteId: 'site-msa-hub' },
            { id: 'emp-2', name: 'Dawit', role: 'regional_procurement_manager', region_code: 'et_addis', siteId: 'site-add-hub' },
            { id: 'emp-3', name: 'John', role: 'cashier', siteId: 'site-nrb-hub' }
        ];

        it('resolves region directly from employee profile', () => {
            const userAmina = { id: 'emp-1', role: 'regional_operations_manager' };
            const region = getUserRegion(userAmina, mockSites as Site[], mockEmployees as Employee[]);
            expect(region).toBe('ke_mombasa');
        });

        it('resolves region from snake_case region_code employee profile', () => {
            const userDawit = { id: 'emp-2', role: 'regional_procurement_manager' };
            const region = getUserRegion(userDawit, mockSites as Site[], mockEmployees as Employee[]);
            expect(region).toBe('et_addis');
        });

        it('resolves region fallback from assigned site', () => {
            const userJohn = { id: 'emp-3', role: 'cashier', siteId: 'site-nrb-hub' };
            const region = getUserRegion(userJohn, mockSites as Site[], mockEmployees as Employee[]);
            expect(region).toBe('ke_nairobi');
        });

        it('returns null for unassigned or global users', () => {
            const userHQ = { id: 'ceo-user', role: 'group_ceo' };
            const region = getUserRegion(userHQ, mockSites as Site[], mockEmployees as Employee[]);
            expect(region).toBeNull();
        });
    });
});
