import { describe, expect, it } from 'vitest';
import { canSwitchCountry } from '../../utils/userCountry';
import { canApprove, getRequiredApprovers, hasPermission } from '../../services/permissions.service';
import { getPoApprovalPolicy } from '../../utils/poApprovalPolicy';
import type { PurchaseOrder, Region, Site } from '../../types';

const po = { id: 'po', siteId: 'wh', regionCode: 'ADD', country_code: 'ET', status: 'Draft', totalAmount: 100, createdBy: 'Buyer', currency: 'ETB' } as PurchaseOrder;
const context = { role: 'country_managing_director', actorName: 'Director', actorCountryCode: 'ET', sites: [{ id: 'wh', country: 'ET', region_code: 'ADD' }] as Site[], regions: [{ code: 'ADD', status: 'active', autonomous_po_limit: 1000 }] as Region[] };
describe('Country MD access boundaries', () => {
    it.each(['country_managing_director', 'country_operations_director', 'cashier', undefined])('rejects CEO-like titles on %s', role => {
        expect(canSwitchCountry({ role, title: 'Group CEO / Chief Executive Officer' })).toBe(false);
    });
    it('requires the canonical CEO role', () => {
        expect(canSwitchCountry({ role: 'group_ceo', title: 'Director' })).toBe(true);
        expect(canSwitchCountry({ role: 'super_admin' })).toBe(false);
    });
    it('aligns Country MD permission and amount eligibility', () => {
        expect(hasPermission('country_managing_director', 'procurement.approve_po')).toBe(true);
        expect(canApprove('country_managing_director', 'purchase_order', 100_000_000)).toBe(true);
        for (const amount of [100_000_001, -1, NaN, Infinity]) expect(canApprove('country_managing_director', 'purchase_order', amount)).toBe(false);
        expect(canApprove('country_managing_director', 'purchase_order')).toBe(false);
        expect(getRequiredApprovers('purchase_order', 100_000_000)).toContain('country_managing_director');
        expect(getRequiredApprovers('purchase_order', 100_000_001)).not.toContain('country_managing_director');
    });
    it('requires independent finance clearance above the regional threshold', () => {
        expect(getPoApprovalPolicy({ ...context, po }).canApprove).toBe(true);
        const escalated = { ...po, totalAmount: 1001 };
        expect(getPoApprovalPolicy({ ...context, po: escalated }).canApprove).toBe(false);
        expect(getPoApprovalPolicy({ ...context, po: { ...escalated, financeClearedAt: '2026-11-10', financeClearedAmount: 1001, financeClearedCurrency: 'ETB' } }).canApprove).toBe(true);
    });
    it('denies self-approval, other countries and group-tier final sign-off', () => {
        expect(getPoApprovalPolicy({ ...context, po: { ...po, createdBy: 'Director' } }).canApprove).toBe(false);
        expect(getPoApprovalPolicy({ ...context, po: { ...po, country_code: 'KE' } }).canApprove).toBe(false);
        expect(getPoApprovalPolicy({ ...context, po: { ...po, totalAmount: 100_000_001 } }).canApprove).toBe(false);
    });
});
