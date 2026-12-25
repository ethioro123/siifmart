// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Employee, Site } from '../../types';

const spy = vi.hoisted(() => ({
    selects: [] as Array<{ table: string; cols: string }>,
    orCalls: [] as Array<{ table: string; expr: string }>,
    limits: [] as Array<{ table: string; n: number }>,
    failEmployees: false,
}));

vi.mock('../../lib/supabase', () => {
    const makeBuilder = (table: string) => {
        const builder: Record<string, unknown> = {
            select: vi.fn((cols: string) => {
                spy.selects.push({ table, cols });
                return builder;
            }),
            eq: vi.fn(() => builder),
            in: vi.fn(() => builder),
            ilike: vi.fn(() => builder),
            or: vi.fn((expr: string) => {
                spy.orCalls.push({ table, expr });
                return builder;
            }),
            order: vi.fn(() => builder),
            limit: vi.fn((n: number) => {
                spy.limits.push({ table, n });
                return builder;
            }),
            range: vi.fn(() => builder),
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
            single: vi.fn(async () => ({
                data: table === 'leave_requests'
                    ? {
                        id: 'leave-1',
                        country_code: 'ET',
                        employee_id: 'emp-1',
                        employee_name: 'Sara',
                        leave_type: 'Annual',
                        start_date: '2026-12-27',
                        end_date: '2026-12-29',
                        days: 3,
                        reason: 'Family',
                        status: 'Pending',
                        requested_by: 'emp-1',
                        requested_at: '2026-12-26T00:00:00Z',
                    }
                    : null,
                error: null,
            })),
            update: vi.fn(() => builder),
            then: (resolve: (val: unknown) => void, reject?: (err: unknown) => void) => {
                if (spy.failEmployees && table === 'employee_directory') {
                    return Promise.reject(new Error('network down')).then(resolve, reject);
                }
                return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject);
            },
        };
        return builder;
    };

    return {
        supabase: {
            from: vi.fn((table: string) => makeBuilder(table)),
            auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'reviewer-1' } }, error: null })) },
        },
    };
});

vi.mock('../../services/system-logs.service', () => ({
    systemLogsService: { create: vi.fn().mockResolvedValue({ id: 'log-1' }) },
}));

vi.mock('../../utils/permissions', () => ({
    canViewAllSites: () => true,
    hasPermission: () => true,
}));

import { employeesService } from '../../services/employees.service';
import { headcountQuotaService } from '../../services/headcountQuota.service';
import { salaryRequestsService } from '../../services/salary-requests.service';
import { employeeDocumentsService } from '../../services/employee-documents.service';
import { leaveRequestsService } from '../../services/leave-requests.service';
import { useEmployeeData } from '../../hooks/useEmployeeData';

describe('Employees hardening', () => {
    beforeEach(() => {
        spy.selects = [];
        spy.orCalls = [];
        spy.limits = [];
        spy.failEmployees = false;
        localStorage.clear();
    });

    it('quotes special characters safely inside employeesService.getPaginated OR search', async () => {
        const term = 'Jane, O"Neil';
        await employeesService.getPaginated(undefined, 1, 25, term, {
            country: 'ET',
            countrySiteIds: ['et-site-1'],
        });

        const pattern = JSON.stringify(`%${term}%`);
        expect(spy.orCalls.some((c) => c.table === 'employee_directory' && c.expr.includes(`name.ilike.${pattern}`))).toBe(true);
    });

    it('uses explicit projections and bounded limits across HR services', async () => {
        await headcountQuotaService.getFacilityQuotas('et-site-1');
        await headcountQuotaService.getRegionalDelegationRule('ADD', 'ET');
        await headcountQuotaService.getQuotaRequests('ET', 'ADD', 'PENDING');
        await salaryRequestsService.getAll('et-site-1', 'ET', 25, 0, 'pending');
        await employeeDocumentsService.fetchDocuments('emp-1', 'ET');
        await leaveRequestsService.reviewLeave(
            'leave-1',
            { id: 'reviewer-1', name: 'HR Manager', role: 'country_hr_director' },
            'Approved'
        );

        expect(spy.selects.length).toBeGreaterThanOrEqual(6);
        for (const call of spy.selects) {
            expect(call.cols).not.toContain('*');
            expect(call.cols.trim().length).toBeGreaterThan(0);
        }
        expect(spy.limits).toContainEqual({ table: 'facility_headcount_quotas', n: 100 });
        expect(spy.limits).toContainEqual({ table: 'headcount_quota_requests', n: 100 });
        expect(spy.limits).toContainEqual({ table: 'salary_requests', n: 25 });
        expect(spy.limits).toContainEqual({ table: 'employee_documents', n: 50 });
    });

    it('never persists candidate or requisition PII in localStorage and purges legacy keys', async () => {
        localStorage.setItem('siifmart_job_reqs_backup', JSON.stringify([{ id: 'old-req' }]));
        localStorage.setItem('siifmart_candidates_backup', JSON.stringify([{ id: 'old-cand', email: 'leak@test.com' }]));

        vi.resetModules();
        const storage = await import('../../services/recruitment-storage');

        expect(localStorage.getItem('siifmart_job_reqs_backup')).toBeNull();
        expect(localStorage.getItem('siifmart_candidates_backup')).toBeNull();

        storage.saveLocalCands([
            {
                id: 'cand-1',
                country_code: 'ET',
                name: 'Candidate A',
                email: 'a@test.com',
                phone: '+251900000000',
                stage: 'applied',
                interview_score: 0,
                technical_score: 0,
                culture_fit_score: 0,
                created_at: '2026-12-26T00:00:00Z',
                updated_at: '2026-12-26T00:00:00Z',
            },
        ]);
        expect(storage.getLocalCands()).toHaveLength(1);
        expect(localStorage.getItem('siifmart_candidates_backup')).toBeNull();
    });

    it('isolates useEmployeeData fallback by country and disables isOnlyManagers when regionCode is set', async () => {
        spy.failEmployees = true;
        const countrySites: Site[] = [
            { id: 'et-site-1', code: 'ADD-STR-01', name: 'Bole', type: 'Store', country: 'ET', currency: 'ETB', address: 'Bole', status: 'Active', regionCode: 'ADD' },
        ];
        const fallbackEmployees: Employee[] = [
            { id: 'e1', code: 'ET-0001', name: 'Ethiopian Mgr', role: 'store_manager', email: 'et@test.com', phone: '1', status: 'Active', joinDate: '2026-01-01', department: 'Ops', siteId: 'et-site-1', country: 'ET', regionCode: 'ADD', avatar: '', performanceScore: 90, attendanceRate: 98, salary: 10000 },
            { id: 'e2', code: 'KE-0001', name: 'Kenyan Staff', role: 'cashier', email: 'ke@test.com', phone: '2', status: 'Active', joinDate: '2026-01-01', department: 'Ops', siteId: 'ke-site-1', country: 'KE', regionCode: 'ADD', avatar: '', performanceScore: 90, attendanceRate: 98, salary: 10000 },
        ];

        const { result } = renderHook(() =>
            useEmployeeData({
                user: { id: 'u-1', role: 'group_ceo', siteId: 'et-site-1' },
                activeSite: countrySites[0],
                filterSite: 'All',
                filterRole: 'All',
                filterStatus: 'All',
                filterDepartment: 'All',
                searchTerm: '',
                currentPage: 1,
                ITEMS_PER_PAGE: 25,
                country: 'ET',
                countrySites,
                fallbackEmployees,
                regionCode: 'ADD',
            })
        );

        expect(result.current.isOnlyManagers).toBe(false);

        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 350));
        });

        await waitFor(() => {
            expect(result.current.displayedEmployees.map((e) => e.id)).toEqual(['e1']);
        });
    });
});
