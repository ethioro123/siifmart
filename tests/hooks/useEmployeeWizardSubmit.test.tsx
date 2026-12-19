// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useEmployeeWizard } from '../../hooks/useEmployeeWizard';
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
    });
});
