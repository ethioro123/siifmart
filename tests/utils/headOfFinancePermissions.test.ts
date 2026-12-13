import { describe, it, expect } from 'vitest';
import { authService } from '../../services/auth.service';
import { canAccessModule, hasPermission } from '../../utils/permissions';
import { APPROVAL_WORKFLOWS } from '../../services/permissions.service';
import { REGIONAL_PO_LIMIT_DEFAULT, COUNTRY_PO_LIMIT_DEFAULT, getPoApprovalPolicy } from '../../utils/poApprovalPolicy';
import type { PurchaseOrder } from '../../types';

describe('Head of Finance Role & Fiscal Governance Engine (SOP-MGT-022)', () => {
    describe('Module Access Controls', () => {
        it('allows head_of_finance to access core financial and governance modules', () => {
            expect(canAccessModule('country_finance_director', 'finance')).toBe(true);
            expect(canAccessModule('country_finance_director', 'pricing')).toBe(true);
            expect(canAccessModule('country_finance_director', 'sales')).toBe(true);
        });

        it('strictly blocks head_of_finance from cross-department operations (procurement, warehouse, pos, inventory)', () => {
            expect(canAccessModule('country_finance_director', 'procurement')).toBe(false);
            expect(canAccessModule('country_finance_director', 'pos')).toBe(false);
            expect(canAccessModule('country_finance_director', 'inventory')).toBe(false);
            expect(canAccessModule('country_finance_director', 'warehouse')).toBe(false);
            expect(canAccessModule('country_finance_director', 'settings')).toBe(true); // Authorized for Financial & Tax Policy settings
        });
    });

    describe('Action-Level Granular Permissions (services/permissions.matrix.ts)', () => {
        it('grants pricing governance and margin protection permissions', () => {
            expect(authService.checkPermission('country_finance_director', 'pricing.view')).toBe(true);
            expect(authService.checkPermission('country_finance_director', 'pricing.edit')).toBe(true);
            expect(authService.checkPermission('country_finance_director', 'pricing.approve_promo')).toBe(true);
            expect(hasPermission('country_finance_director', 'ACCESS_PRICING')).toBe(true);
            expect(hasPermission('country_finance_director', 'EDIT_PRICE')).toBe(true);
            expect(hasPermission('country_finance_director', 'APPROVE_PRICE_CHANGE')).toBe(true);
        });

        it('blocks inventory stock view while granting cost price viewing for valuation', () => {
            expect(authService.checkPermission('country_finance_director', 'inventory.view')).toBe(false);
            expect(hasPermission('country_finance_director', 'VIEW_COST_PRICE')).toBe(true);
        });

        it('blocks till execution and POS store access under departmental isolation', () => {
            expect(authService.checkPermission('country_finance_director', 'pos.view')).toBe(false);

            // Prohibited till operations (Zero Live Till Operation)
            expect(authService.checkPermission('country_finance_director', 'pos.create_sale')).toBe(false);
            expect(authService.checkPermission('country_finance_director', 'pos.void_sale')).toBe(false);
            expect(authService.checkPermission('country_finance_director', 'pos.refund')).toBe(false);
            expect(hasPermission('country_finance_director', 'PROCESS_SALE')).toBe(false);
            expect(hasPermission('country_finance_director', 'VOID_SALE')).toBe(false);
            expect(hasPermission('country_finance_director', 'REFUND_SALE')).toBe(false);
        });

        it('grants auditor pos monitoring for daily shift review', () => {
            expect(authService.checkPermission('auditor', 'pos.view')).toBe(true);
            expect(hasPermission('auditor', 'VIEW_POS_DASHBOARD')).toBe(true);
            expect(authService.checkPermission('auditor', 'pos.create_sale')).toBe(false);
        });
    });

    describe('Approval Workflow Thresholds (SOP-MGT-022)', () => {
        it('requires head_of_finance clearance on purchase order approval workflows above regional threshold', () => {
            const poWorkflow = APPROVAL_WORKFLOWS.purchase_order;
            const tier1 = poWorkflow.levels.find(l => l.threshold === REGIONAL_PO_LIMIT_DEFAULT);
            const tier2 = poWorkflow.levels.find(l => l.threshold === COUNTRY_PO_LIMIT_DEFAULT);
            const tier3 = poWorkflow.levels.find(l => l.threshold === Infinity);

            expect(tier1?.roles).toContain('group_cfo');
            expect(tier2?.roles).toContain('group_cfo');
            expect(tier3?.roles).toContain('group_cfo');

            const policy = getPoApprovalPolicy({
                po: {
                    id: 'po-fin-1',
                    siteId: 'site-1',
                    totalAmount: REGIONAL_PO_LIMIT_DEFAULT + 1,
                    status: 'Pending'
                } as PurchaseOrder,
                role: 'country_finance_director',
                actorName: 'Finance Director',
                actorCountryCode: 'ET',
                regions: [],
                sites: []
            });
            expect(policy.needsFinanceClearance).toBe(true);
            expect(policy.canClearFinance).toBe(true);
        });

        it('includes head_of_finance in expense approval workflows above 1,000 threshold', () => {
            const expenseWorkflow = APPROVAL_WORKFLOWS.expense;
            const midTier = expenseWorkflow.levels.find(l => l.threshold === 5000);
            expect(midTier?.roles).toContain('country_finance_director');

            const highTier = expenseWorkflow.levels.find(l => l.threshold === Infinity);
            expect(highTier?.roles).toContain('country_finance_director');
        });
    });

    describe('Accountant & Auditor Financial Access Coverage', () => {
        it('allows accountant to access finance and sales modules while strictly blocking procurement', () => {
            expect(canAccessModule('accountant', 'finance')).toBe(true);
            expect(canAccessModule('accountant', 'procurement')).toBe(false);
            expect(canAccessModule('accountant', 'sales')).toBe(true);
            expect(hasPermission('accountant', 'ACCESS_FINANCE')).toBe(true);
        });

        it('allows auditor to access settings for audit log inspection and compliance review', () => {
            expect(canAccessModule('auditor', 'settings')).toBe(true);
            expect(hasPermission('auditor', 'ACCESS_SETTINGS')).toBe(true);
            expect(authService.checkPermission('auditor', 'settings.view')).toBe(true);
        });
    });

    describe('Sovereign Bank & Tax Filing File Generation', () => {
        it('rejects unverified Ethiopian payment instructions and retains the tax filing export', async () => {
            const { exportSovereignBankFile, exportSovereignTaxFiling } = await import('../../hooks/financialsHelpers');
            expect(() => exportSovereignBankFile('ET', 'ETB', [], () => 0)).toThrow('verified recipient details');

            const taxFile = exportSovereignTaxFiling('ET', 'ETB', {
                authority: 'Ministry of Revenues (ERCA)',
                taxName: 'ERCA Form 21',
                rate: 15
            }, {
                totalRevenue: 100000,
                totalRefunds: 2000,
                totalOpEx: 30000,
                estimatedTaxLiability: 14700,
                inputTaxCredit: 4500,
                netTaxPayable: 10200
            });
            expect(taxFile).toContain('et_erca_form_21');
        });

        it('rejects unverified Kenyan payment instructions and retains the tax filing export', async () => {
            const { exportSovereignBankFile, exportSovereignTaxFiling } = await import('../../hooks/financialsHelpers');
            expect(() => exportSovereignBankFile('KE', 'KSh', [], () => 0)).toThrow('verified recipient details');

            const taxFile = exportSovereignTaxFiling('KE', 'KSh', {
                authority: 'Kenya Revenue Authority (KRA)',
                taxName: 'KRA VAT 3',
                rate: 16
            }, {
                totalRevenue: 250000,
                totalRefunds: 5000,
                totalOpEx: 70000,
                estimatedTaxLiability: 39200,
                inputTaxCredit: 11200,
                netTaxPayable: 28000
            });
            expect(taxFile).toContain('ke_kra_vat_3');
        });
    });
});
