import { describe, expect, it } from 'vitest';
import { canManageEmployeeAccess, hasEmployeeAccessScope, newEmployeePassword, type AccessEmployee } from '../../supabase/functions/employee-access/policy';
import { canResetEmployeePassword } from '../../supabase/functions/admin-reset-password/policy';
import { CORPORATE_HQ_DIRECTORATE_ROLES, REGIONAL_WORKFORCE_ROLES } from '../../utils/roleSegregation';
const actor: AccessEmployee = { id: 'manager', role: 'store_manager', status: 'Active', site_id: 'store', email: 'manager@example.invalid', name: 'Manager' };
const target: AccessEmployee = { id: 'cashier', role: 'cashier', status: 'Active', site_id: 'store', email: 'cashier@example.invalid', name: 'Cashier' };
describe('trusted employee access policy', () => {
    it('permits managers to hand over approved subordinate access', () => {
        expect(canManageEmployeeAccess(actor, target)).toBe(true);
        expect(canManageEmployeeAccess({ ...actor, role: 'hr_generalist' }, target)).toBe(true);
    });
    it.each([
        [{ ...actor, status: 'Suspended' }, target], [actor, { ...target, status: 'Pending Approval' }],
        [actor, { ...target, id: actor.id }], [actor, { ...target, role: actor.role }],
        [{ ...actor, role: 'cashier' }, { ...target, role: 'picker' }],
        [actor, { ...target, role: 'unknown_role' }], [actor, { ...target, badges: ['No App Account'] }]
    ])('denies self, peer, inactive, unauthorized or opted-out targets', (source, employee) => {
        expect(canManageEmployeeAccess(source, employee)).toBe(false);
    });
    it('aligns L1–L10 handover and password-reset authority across newly added roles', () => {
        const make = (id: string, role: string): AccessEmployee => ({
            id, role, status: 'Active', site_id: 'site-1', email: `${id}@example.invalid`, name: id
        });
        expect(canManageEmployeeAccess(make('ceo', 'group_ceo'), make('cmd', 'country_managing_director'))).toBe(true);
        expect(canManageEmployeeAccess(make('cmo', 'group_cmo'), make('merch', 'regional_merchandising_manager'))).toBe(true);
        expect(canManageEmployeeAccess(make('rit', 'regional_it_manager'), make('sup', 'it_support'))).toBe(true);
        expect(canManageEmployeeAccess(make('rcomp', 'regional_compliance_manager'), make('aud', 'auditor'))).toBe(true);
        expect(canManageEmployeeAccess(make('inb', 'inbound_operations_supervisor'), make('rcv', 'receiver'))).toBe(true);
        expect(canManageEmployeeAccess(make('out', 'outbound_operations_supervisor'), make('pck', 'picker'))).toBe(true);
        expect(canManageEmployeeAccess(make('cmd', 'country_managing_director'), make('ceo', 'group_ceo'))).toBe(false);

        expect(canResetEmployeePassword(make('ceo', 'group_ceo'), make('cmd', 'country_managing_director'))).toBe(true);
        expect(canResetEmployeePassword(make('rom', 'regional_operations_manager'), make('sm', 'store_manager'))).toBe(true);
        expect(canResetEmployeePassword(make('chro', 'group_chro'), make('rhr', 'regional_hr_manager'))).toBe(true);
        expect(canResetEmployeePassword(make('hr', 'hr_generalist'), make('csh', 'cashier'))).toBe(true);
        expect(canResetEmployeePassword(make('rit', 'regional_it_manager'), make('sup', 'it_support'))).toBe(false);
        expect(canResetEmployeePassword(make('sm', 'store_manager'), make('csh', 'cashier'))).toBe(false);
        expect(canResetEmployeePassword(make('wm', 'warehouse_manager'), make('pck', 'picker'))).toBe(false);
        expect(canResetEmployeePassword(make('cmd', 'country_managing_director'), make('ceo', 'group_ceo'))).toBe(false);
        expect(canResetEmployeePassword(make('csh', 'cashier'), make('pck', 'picker'))).toBe(false);
        expect(CORPORATE_HQ_DIRECTORATE_ROLES).toContain('group_cmo');
        expect(REGIONAL_WORKFORCE_ROLES).toContain('regional_it_manager');
        expect(REGIONAL_WORKFORCE_ROLES).toContain('regional_compliance_manager');
    });
    it('denies foreign country/site scope even when role authority is valid', () => {
        expect(hasEmployeeAccessScope('store_manager', 'KE', 'KE', 'KE', true)).toBe(true);
        expect(hasEmployeeAccessScope('store_manager', 'KE', 'ET', 'KE', true)).toBe(false);
        expect(hasEmployeeAccessScope('store_manager', 'KE', 'KE', 'KE', false)).toBe(false);
        expect(hasEmployeeAccessScope('group_ceo', 'KE', 'ET', 'ET', true)).toBe(false);
        expect(hasEmployeeAccessScope('group_ceo', 'KE', 'ET', 'KE', true)).toBe(true);
    });
    it('generates unpredictable credentials that satisfy high complexity', () => {
        const first = newEmployeePassword(), second = newEmployeePassword();
        expect(first).not.toBe(second); expect(first).toHaveLength(12);
        expect(first).toMatch(/[A-Z]/); expect(first).toMatch(/[a-z]/); expect(first).toMatch(/[0-9]/); expect(first).toMatch(/[^a-z0-9]/i);
    });
});
