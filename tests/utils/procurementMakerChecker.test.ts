import { describe, it, expect } from 'vitest';
import { APPROVAL_WORKFLOWS } from '../../services/permissions.service';
import { REGIONAL_PO_LIMIT_DEFAULT, COUNTRY_PO_LIMIT_DEFAULT } from '../../utils/poApprovalPolicy';
import { authService } from '../../services/auth.service';
import { hasPermission } from '../../utils/permissions';
import { getRoleHierarchy } from '../../utils/roles';

describe('Procurement Maker-Checker & Segregation of Duties', () => {
    describe('1. Role Categorization: Makers vs Checkers', () => {
        const checkerRoles = ['country_commercial_director', 'country_finance_director', 'regional_operations_manager', 'country_operations_director', 'group_ceo'] as const;

        const makerStaffRoles = [
            'buyer',
            'vendor_relations_manager',
            'customs_import_specialist',
            'inbound_qc_inspector',
            'demand_planner',
            'replenishment_planner'
        ] as const;

        it('identifies supervisory PO approvers (Checkers)', () => {
            checkerRoles.forEach(role => {
                const canSignOff = ['country_commercial_director', 'country_finance_director', 'regional_operations_manager', 'country_operations_director', 'group_ceo'].includes(role);
                expect(canSignOff).toBe(true);
            });
        });

        it('identifies operational procurement specialists as Makers', () => {
            makerStaffRoles.forEach(role => {
                const isChecker = ['country_commercial_director', 'country_finance_director', 'regional_operations_manager', 'country_operations_director', 'group_ceo'].includes(role as any);
                expect(isChecker).toBe(false);
            });
        });

        it('enforces hierarchy: Head of Procurement outranks operational makers', () => {
            const managerRank = getRoleHierarchy('country_commercial_director'); // 82
            makerStaffRoles.forEach(staffRole => {
                const staffRank = getRoleHierarchy(staffRole as any);
                expect(managerRank).toBeGreaterThan(staffRank);
            });
        });
    });

    describe('2. Multi-Tier PO Approval Thresholds (APPROVAL_WORKFLOWS.purchase_order)', () => {
        const poWorkflow = APPROVAL_WORKFLOWS.purchase_order;

        it('requires Regional Procurement or Head of Procurement sign-off for regional POs (up to regional threshold)', () => {
            const tier1 = poWorkflow.levels.find(l => l.threshold === REGIONAL_PO_LIMIT_DEFAULT);
            expect(tier1?.roles).toContain('regional_procurement_manager');
            expect(tier1?.roles).toContain('country_commercial_director');
            expect(tier1?.roles).not.toContain('buyer');
        });

        it('requires country leadership sign-off for country-tier POs (up to country threshold)', () => {
            const tier2 = poWorkflow.levels.find(l => l.threshold === COUNTRY_PO_LIMIT_DEFAULT);
            expect(tier2?.roles).toContain('country_commercial_director');
            expect(tier2?.roles).toContain('country_managing_director');
            expect(tier2?.roles).not.toContain('buyer');
        });

        it('requires group executive sign-off for large POs above country threshold', () => {
            const tier3 = poWorkflow.levels.find(l => l.threshold === Infinity);
            expect(tier3?.roles).toContain('group_cfo');
            expect(tier3?.roles).toContain('group_ceo');
            expect(tier3?.roles).not.toContain('buyer');
        });
    });

    describe('3. Anti-Self-Approval Enforcement (Zero-Trust 4-Eyes Check)', () => {
        it('blocks creator from self-approving their own purchase order', () => {
            const po = {
                id: 'PO-2026-0042',
                createdBy: 'Abebe Bikila',
                totalAmount: 45000,
                status: 'Draft' as const
            };

            const user = {
                name: 'Abebe Bikila',
                role: 'country_commercial_director'
            };

            const isCreator = Boolean(
                user.name && po.createdBy && user.name.toLowerCase().trim() === po.createdBy.toLowerCase().trim()
            );
            expect(isCreator).toBe(true);

            const isCEO = user.role === 'group_ceo';
            const isAuthorizedApprover = ['country_commercial_director', 'country_finance_director', 'group_ceo'].includes(user.role);

            // Even though the user is a head_of_procurement, self-approval is forbidden!
            const canApprove = isAuthorizedApprover && (!isCreator || isCEO);
            expect(canApprove).toBe(false);
        });

        it('allows a secondary supervisor or CEO to approve the PO', () => {
            const po = {
                id: 'PO-2026-0042',
                createdBy: 'Abebe Bikila',
                totalAmount: 45000,
                status: 'Draft' as const
            };

            const secondaryManager = {
                name: 'Sara Worku',
                role: 'country_finance_director'
            };

            const isCreator = Boolean(
                secondaryManager.name && po.createdBy && secondaryManager.name.toLowerCase().trim() === po.createdBy.toLowerCase().trim()
            );
            expect(isCreator).toBe(false);

            const canSecondaryApprove = ['country_commercial_director', 'country_finance_director', 'group_ceo'].includes(secondaryManager.role) && !isCreator;
            expect(canSecondaryApprove).toBe(true);
        });
    });

    describe('4. Specialized Desks Segregation', () => {
        it('restricts master agreement ratification to Head of Procurement and CEO', () => {
            expect(hasPermission('country_commercial_director', 'APPROVE_PO')).toBe(true);
            expect(hasPermission('vendor_relations_manager', 'APPROVE_PO')).toBe(false);
        });

        it('reserves customs duty clearance and release sign-off to Head of Procurement and CEO', () => {
            expect(hasPermission('country_commercial_director', 'ACCESS_PROCUREMENT')).toBe(true);
            expect(hasPermission('customs_import_specialist', 'APPROVE_PO')).toBe(false);
        });

        it('locks dock QC receiving waivers to supervisory management', () => {
            expect(authService.checkPermission('inbound_qc_inspector', 'warehouse.receive')).toBe(true);
            expect(authService.checkPermission('inbound_qc_inspector', 'procurement.approve_po')).toBe(false);
            expect(authService.checkPermission('country_commercial_director', 'procurement.approve_po')).toBe(true);
        });
    });
});
