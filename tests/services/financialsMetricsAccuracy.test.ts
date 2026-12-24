import { describe, it, expect, vi, beforeEach } from 'vitest';

const fromMock = vi.fn();

vi.mock('../../lib/supabase', () => ({
    supabase: {
        from: (...args: unknown[]) => fromMock(...args),
        rpc: vi.fn(),
    },
}));

vi.mock('../../services/system-logs.service', () => ({
    systemLogsService: { create: vi.fn() },
}));

vi.mock('../../utils/logger', () => ({
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { calculateInvoiceApAging } from '../../utils/accountsPayable';
import { calculateEmployeeBonus, getQuarterInfo } from '../../hooks/financialsHelpers';
import { pettyCashService } from '../../services/petty-cash.service';
import type { Employee, VendorInvoice } from '../../types';

describe('Financials metric calculations accuracy', () => {
    beforeEach(() => {
        fromMock.mockReset();
    });

    it('buckets unpaid vendor invoices by due date and excludes Paid/Voided', () => {
        const dayMs = 24 * 3600 * 1000;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const isoOffset = (days: number) => new Date(today.getTime() + days * dayMs).toISOString().split('T')[0];

        const makeInv = (overrides: Partial<VendorInvoice>): VendorInvoice => ({
            id: 'inv-1',
            invoiceNumber: 'INV-1',
            vendorId: 'v-1',
            vendorName: 'Vendor',
            poId: 'po-1',
            siteId: 's-1',
            countryCode: 'ET',
            invoiceDate: isoOffset(-40),
            dueDate: isoOffset(0),
            subtotal: 100,
            taxAmount: 0,
            totalAmount: 100,
            amountPaid: 0,
            currency: 'ETB',
            matchStatus: 'Matched',
            status: 'Approved',
            createdById: 'u-1',
            ...overrides,
        } as VendorInvoice);

        const aging = calculateInvoiceApAging([
            makeInv({ id: 'a', dueDate: isoOffset(5), totalAmount: 1000, amountPaid: 200 }), // remaining 800 -> current
            makeInv({ id: 'b', dueDate: isoOffset(-15), totalAmount: 500, amountPaid: 0 }), // 15d overdue -> days1to30
            makeInv({ id: 'c', dueDate: isoOffset(-45), totalAmount: 300, amountPaid: 0 }), // 45d overdue -> days31to60
            makeInv({ id: 'd', dueDate: isoOffset(-75), totalAmount: 200, amountPaid: 0 }), // 75d overdue -> days60Plus
            makeInv({ id: 'e', dueDate: isoOffset(-90), totalAmount: 9999, status: 'Paid' }),
            makeInv({ id: 'f', dueDate: isoOffset(-90), totalAmount: 8888, status: 'Voided' }),
        ]);

        expect(aging).toEqual({
            current: 800,
            days1to30: 500,
            days31to60: 300,
            days60Plus: 200,
            totalOutstanding: 1800,
        });
    });

    it('preserves exact 0 petty cash balance and 0 authorized float', async () => {
        fromMock.mockReturnValue({
            select: () => ({
                eq: () => ({
                    eq: () => ({
                        single: async () => ({
                            data: {
                                id: 'pc-1',
                                site_id: 'site-1',
                                site_name: 'Store 1',
                                country_code: 'ET',
                                currency: 'ETB',
                                authorized_float: 0,
                                current_balance: 0,
                                custodian_id: 'emp-1',
                                custodian_name: 'Manager',
                            },
                            error: null,
                        }),
                    }),
                }),
            }),
        });

        const acc = await pettyCashService.getAccount('site-1', 'ET');
        expect(acc?.authorizedFloat).toBe(0);
        expect(acc?.currentBalance).toBe(0);
    });

    it('returns 0 bonus for Terminated employees and uses live estimatedBonus pool', () => {
        const sites = [{ id: 'site-1', name: 'Addis Store' }];
        const settings = { posRoleDistribution: [{ role: 'store_manager', percentage: 35 }] };
        const getStorePoints = () => ({ monthlyPoints: 0, estimatedBonus: 1000 });

        const terminated = { id: 'e1', siteId: 'site-1', role: 'store_manager', status: 'Terminated' } as Employee;
        const active = { id: 'e2', siteId: 'site-1', role: 'store_manager', status: 'Active' } as Employee;

        expect(calculateEmployeeBonus(terminated, sites, getStorePoints, settings)).toBe(0);
        expect(calculateEmployeeBonus(active, sites, getStorePoints, settings)).toBe(350);
    });

    it('sets getQuarterInfo end to 23:59:59.999 of the final quarter day', () => {
        const { start, end } = getQuarterInfo(new Date(2026, 10, 15));
        expect(start.getHours()).toBe(0);
        expect(end.getHours()).toBe(23);
        expect(end.getMinutes()).toBe(59);
        expect(end.getSeconds()).toBe(59);
        expect(end.getMilliseconds()).toBe(999);
    });

    it('converts weekly revenue averages to monthly run-rate accurately', () => {
        const avgWeeklyRevenue = 1200;
        const avgMonthlyRevenue = avgWeeklyRevenue * (52 / 12);
        expect(Math.round(avgMonthlyRevenue)).toBe(5200);
        expect(Math.round(avgMonthlyRevenue * 1.05)).toBe(5460);
    });
});
