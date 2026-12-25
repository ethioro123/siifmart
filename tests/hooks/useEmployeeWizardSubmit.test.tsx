// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen, within } from '@testing-library/react';
import { useEmployeeWizard } from '../../hooks/useEmployeeWizard';
import StepIdentity from '../../components/employees/wizard/StepIdentity';
import { SYSTEM_ROLES, canEmployRole, getRoleHierarchy } from '../../utils/roles';
import { ROLE_SEGREGATION_RULES, getRecommendedDepartment } from '../../utils/roleSegregation';
import type { Site } from '../../types';

const mocks = vi.hoisted(() => ({
    getNextCode: vi.fn(async () => 'ET-SIIF0041'),
    logCreate: vi.fn(() => new Promise(() => {})), // Intentionally never resolves (simulates hung GPS/log)
    evaluateQuota: vi.fn(async () => null),
    persistDocs: vi.fn()
}));

vi.mock('../../services/employees.service', () => ({
    employeesService: {
        getNextCode: mocks.getNextCode
    }
}));

vi.mock('../../services/system-logs.service', () => ({
    systemLogsService: {
        create: mocks.logCreate
    }
}));

vi.mock('../../services/headcountQuota.service', () => ({
    headcountQuotaService: {
        evaluateFrontlineOnboarding: mocks.evaluateQuota
    }
}));

vi.mock('../../utils/employeeOnboardingGovernance', async () => {
    const actual = await vi.importActual<typeof import('../../utils/employeeOnboardingGovernance')>(
        '../../utils/employeeOnboardingGovernance'
    );
    return {
        ...actual,
        persistCandidateDocuments: mocks.persistDocs
    };
});

const hqSite: Site = {
    id: 'hq-site-1',
    name: 'Central Operations',
    code: 'ET-HQ',
    type: 'Administration',
    status: 'Active',
    country: 'ET',
    address: 'Addis Ababa',
    manager: 'Shukri Kamal'
};

describe('useEmployeeWizard Step 5 submission resilience', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.setItem('siifmart_login_location', 'GPS: 9.6197, 41.7902');
        localStorage.clear();
    });

    afterEach(() => {
        sessionStorage.clear();
        localStorage.clear();
    });

    it('scopes store hiring to the assigned store when another site is active', async () => {
        const assignedStore: Site = { ...hqSite, id: 'assigned', code: 'ET-STR-01', type: 'Store' };
        const otherStore: Site = { ...assignedStore, id: 'other', code: 'ET-STR-02' };
        const addEmployee = vi.fn();
        const { result } = renderHook(() => useEmployeeWizard({
            user: { id: 'manager', role: 'store_manager', siteId: assignedStore.id },
            employees: [],
            sites: [otherStore, assignedStore],
            activeSite: otherStore,
            addEmployee,
            addNotification: vi.fn()
        }));

        act(() => result.current.handleOpenWizard());
        expect(result.current.hiringSites).toEqual([assignedStore]);
        expect(result.current.newEmpData.siteId).toBe(assignedStore.id);
        expect(result.current.getCreatableRoles()).toContain('cashier');
        expect(result.current.getCreatableRoles()).not.toContain('store_manager');
        render(<StepIdentity newEmpData={result.current.newEmpData} setNewEmpData={vi.fn()}
            handlePhotoClick={vi.fn()} sites={result.current.hiringSites} />);
        expect(screen.queryByRole('combobox')).toBeNull();
        expect(screen.getByText(/ET-STR-01/)).toBeDefined();
        expect(screen.queryByText(/ET-STR-02/)).toBeNull();

        act(() => result.current.setNewEmpData(prev => ({
            ...prev, firstName: 'Test', lastName: 'Candidate', role: 'cashier', siteId: otherStore.id
        })));
        await act(async () => {
            expect(await result.current.handleFinalSubmit()).toContain('Invalid workplace location');
        });
        expect(addEmployee).not.toHaveBeenCalled();
    });

    it.each([
        ['warehouse_manager', ['warehouse'], false],
        ['regional_operations_manager', ['office', 'warehouse', 'store'], true],
        ['country_operations_director', ['office', 'warehouse', 'store', 'elsewhere'], true],
        ['area_operations_manager', [], false],
    ] as const)('limits workplace options for %s', (role, allowed, hasPicker) => {
        const office: Site = { ...hqSite, id: 'office', code: 'ADA', regionCode: 'ADA' };
        const warehouse: Site = { ...office, id: 'warehouse', code: 'ADA-WH-01', type: 'Warehouse' };
        const store: Site = { ...office, id: 'store', code: 'ADA-STR-01', type: 'Store' };
        const elsewhere: Site = { ...store, id: 'elsewhere', code: 'HAR-STR-01', regionCode: 'HAR' };
        const foreign: Site = { ...store, id: 'foreign', code: 'KE-STR-01', country: 'KE' };
        const { result } = renderHook(() => useEmployeeWizard({
            user: { role, siteId: role === 'warehouse_manager' ? warehouse.id : office.id },
            employees: [],
            sites: [office, warehouse, store, elsewhere, foreign],
            activeSite: elsewhere,
            addEmployee: vi.fn(),
            addNotification: vi.fn(),
        }));
        act(() => result.current.handleOpenWizard());

        expect(result.current.hiringSites.map(site => site.id)).toEqual(allowed);
        expect(result.current.isAddModalOpen).toBe(allowed.length > 0);
        if (allowed.length === 0) return;

        render(<StepIdentity newEmpData={result.current.newEmpData} setNewEmpData={vi.fn()}
            handlePhotoClick={vi.fn()} sites={result.current.hiringSites} />);
        const picker = screen.queryByRole('combobox', { name: 'Assign Workplace Facility ID' });
        expect(Boolean(picker)).toBe(hasPicker);
        if (picker) {
            expect(within(picker).getAllByRole<HTMLOptionElement>('option').map(option => option.value))
                .toEqual(['', ...allowed]);
        }
    });

    it('finishes and closes immediately after DB save even if audit log / GPS hangs', async () => {
        const addEmployee = vi.fn(async () => undefined);
        const addNotification = vi.fn();

        const { result } = renderHook(() =>
            useEmployeeWizard({
                user: { id: 'ceo-1', role: 'group_ceo', name: 'Shukri Kamal' },
                employees: [],
                sites: [hqSite],
                activeSite: hqSite,
                addEmployee,
                addNotification
            })
        );

        act(() => {
            result.current.handleOpenWizard();
            result.current.setNewEmpData(prev => ({
                ...prev,
                firstName: 'Hana',
                lastName: 'Bekele',
                role: 'country_managing_director',
                siteId: hqSite.id,
                phone: '+251911223344'
            }));
            result.current.setAddStep(5);
        });

        let submitErr: string | null = 'not-called';
        await act(async () => {
            submitErr = await result.current.handleFinalSubmit();
        });

        expect(submitErr).toBeNull();
        expect(addEmployee).toHaveBeenCalledTimes(1);
        expect(result.current.isAddModalOpen).toBe(false);
        expect(result.current.addStep).toBe(1);
        expect(result.current.isSubmitting).toBe(false);
        expect(mocks.logCreate).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'EMPLOYEE_ONBOARDED',
                gps_location: 'GPS: 9.6197, 41.7902'
            })
        );
    });

    it('prevents duplicate submissions while a save is in flight and resets state on error', async () => {
        let rejectSave!: (err: Error) => void;
        const addEmployee = vi.fn(
            () => new Promise<void>((_, reject) => { rejectSave = reject; })
        );
        const addNotification = vi.fn();

        const { result } = renderHook(() =>
            useEmployeeWizard({
                user: { id: 'ceo-1', role: 'group_ceo', name: 'Shukri Kamal' },
                employees: [],
                sites: [hqSite],
                activeSite: hqSite,
                addEmployee,
                addNotification
            })
        );

        act(() => {
            result.current.handleOpenWizard();
            result.current.setNewEmpData(prev => ({
                ...prev,
                firstName: 'Dawit',
                lastName: 'Tadesse',
                role: 'country_managing_director',
                siteId: hqSite.id
            }));
            result.current.setAddStep(5);
        });

        let firstPromise!: Promise<string | null>;
        let secondResult: string | null = null;
        await act(async () => {
            firstPromise = result.current.handleFinalSubmit();
            secondResult = await result.current.handleFinalSubmit();
        });

        expect(secondResult).toBe('Submission already in progress.');
        expect(mocks.getNextCode).toHaveBeenCalledTimes(1);

        await act(async () => {
            rejectSave(new Error('Network error'));
            const firstResult = await firstPromise;
            expect(firstResult).toBe('Network error');
        });

        expect(result.current.isSubmitting).toBe(false);
        expect(result.current.isAddModalOpen).toBe(true);
    });

    it('auto-selects HQ site when onboarding corporate HQ directorate roles while viewing a regional site', () => {
        const regionalSite: Site = {
            id: 'ada-site-1',
            name: 'Adama Regional Administration',
            code: 'ADA',
            type: 'Administration',
            status: 'Active',
            country: 'ET',
            regionCode: 'ADA',
            address: 'Adama',
            manager: 'Regional Lead'
        };
        const { result } = renderHook(() =>
            useEmployeeWizard({
                user: { id: 'ceo-1', role: 'group_ceo', name: 'Shukri Kamal' },
                employees: [],
                sites: [regionalSite, hqSite],
                activeSite: regionalSite,
                addEmployee: vi.fn(async () => undefined),
                addNotification: vi.fn()
            })
        );

        act(() => {
            result.current.handleOpenWizard();
            result.current.handleRoleChange('country_managing_director');
        });
        expect(result.current.newEmpData.siteId).toBe(hqSite.id);

        act(() => {
            result.current.handleRoleChange('group_cmo');
        });
        expect(result.current.newEmpData.siteId).toBe(hqSite.id);
        expect(result.current.newEmpData.department).toBe('Merchandising');
    });

    it('covers all 97 SYSTEM_ROLES in segregation rules and aligns getCreatableRoles with canEmployRole', () => {
        const coveredRoles = new Set(ROLE_SEGREGATION_RULES.map(r => r.role));
        for (const role of SYSTEM_ROLES) {
            expect(coveredRoles.has(role.id), `Missing segregation rule for ${role.id}`).toBe(true);
            expect(getRoleHierarchy(role.id), `Missing rank for ${role.id}`).toBeGreaterThan(0);
        }

        const actors = [
            'group_ceo', 'country_managing_director', 'regional_operations_manager',
            'store_manager', 'assistant_store_manager', 'warehouse_manager',
            'dispatch_supervisor', 'inventory_manager', 'cashier'
        ] as const;

        for (const actorRole of actors) {
            const { result } = renderHook(() =>
                useEmployeeWizard({
                    user: { id: 'actor-1', role: actorRole, name: actorRole },
                    employees: [],
                    sites: [hqSite],
                    activeSite: hqSite,
                    addEmployee: vi.fn(async () => undefined),
                    addNotification: vi.fn()
                })
            );
            const expected = SYSTEM_ROLES.map(r => r.id).filter(id => canEmployRole(actorRole, id));
            expect(result.current.getCreatableRoles()).toEqual(expected);
        }
    });

    it('validates last name on Step 1, blocks HQ roles on regional admin sites, trims names, and clears invalid reporting lines', async () => {
        const regionalSite: Site = {
            id: 'ada-site-1',
            name: 'Adama Regional Administration',
            code: 'ADA',
            type: 'Administration',
            status: 'Active',
            country: 'ET',
            regionCode: 'ADA',
            address: 'Adama',
            manager: 'Regional Lead'
        };
        const storeMgr = {
            id: 'mgr-sm', code: 'ET-SIIF0010', name: 'Store Mgr', role: 'store_manager' as const,
            status: 'Active' as const, siteId: hqSite.id, email: 'sm@siifmart.com', phone: '1',
            department: 'Retail Operations', joinDate: '2026-01-01', performanceScore: 100, attendanceRate: 100, avatar: ''
        };
        const addEmployee = vi.fn(async () => undefined);
        const addNotification = vi.fn();

        const { result } = renderHook(() =>
            useEmployeeWizard({
                user: { id: 'ceo-1', role: 'group_ceo', name: 'Shukri Kamal' },
                employees: [storeMgr],
                sites: [hqSite, regionalSite],
                activeSite: hqSite,
                addEmployee,
                addNotification
            })
        );

        act(() => {
            result.current.handleOpenWizard();
        });
        expect(result.current.newEmpData.department).toBe(getRecommendedDepartment(result.current.newEmpData.role));

        // Step 1 requires both First and Last Name
        act(() => {
            result.current.setNewEmpData(prev => ({ ...prev, firstName: '  Abebe  ', lastName: '  ' }));
        });
        act(() => {
            result.current.handleWizardNext();
        });
        expect(result.current.addStep).toBe(1);
        expect(addNotification).toHaveBeenCalledWith('alert', 'First and Last Name are required.');

        // Advance to Step 2 with valid names
        act(() => {
            result.current.setNewEmpData(prev => ({ ...prev, lastName: '  Girma  ', reportsToEmployeeId: storeMgr.id }));
        });
        act(() => {
            result.current.handleWizardNext();
        });
        expect(result.current.addStep).toBe(2);

        // Switching to a higher-ranked role clears the lower-ranked reporting manager
        act(() => {
            result.current.handleRoleChange('country_managing_director');
        });
        expect(result.current.newEmpData.reportsToEmployeeId).toBeUndefined();

        // Manually forcing a regional admin site for an HQ directorate role is rejected on Step 2
        act(() => {
            result.current.setNewEmpData(prev => ({ ...prev, siteId: regionalSite.id }));
        });
        act(() => {
            result.current.handleWizardNext();
        });
        expect(result.current.addStep).toBe(2);

        // Assigning back to HQ site succeeds and trims full name on save
        act(() => {
            result.current.setNewEmpData(prev => ({ ...prev, siteId: hqSite.id }));
        });
        act(() => {
            result.current.handleWizardNext();
        });
        expect(result.current.addStep).toBe(3);

        await act(async () => {
            const err = await result.current.handleFinalSubmit();
            expect(err).toBeNull();
        });
        expect(addEmployee).toHaveBeenCalledWith(expect.objectContaining({ name: 'Abebe Girma' }));
    });
});
