import { describe, it, expect } from 'vitest';
import { authService } from '../../services/auth.service';
import { canAccessModule, hasPermission } from '../../utils/permissions';
import { APPROVAL_WORKFLOWS } from '../../services/permissions.service';
import { REGIONAL_PO_LIMIT_DEFAULT, COUNTRY_PO_LIMIT_DEFAULT } from '../../utils/poApprovalPolicy';
import { canEmployRole, canViewCostPrice } from '../../utils/roles';
import { canWorkerPerformJob } from '../../utils/fulfillmentRoles';

describe('Head of Procurement Role & Sourcing Governance Engine (SOP-MGT-024)', () => {
    describe('Module Access Controls', () => {
        it('allows head_of_procurement to access procurement, pricing, and inventory modules', () => {
            expect(canAccessModule('country_commercial_director', 'procurement')).toBe(true);
            expect(canAccessModule('country_commercial_director', 'pricing')).toBe(true);
            expect(canAccessModule('country_commercial_director', 'inventory')).toBe(true);
        });

        it('blocks head_of_procurement from cashier POS and system settings modules', () => {
            expect(canAccessModule('country_commercial_director', 'pos')).toBe(false);
            expect(canAccessModule('country_commercial_director', 'settings')).toBe(false);
        });
    });

    describe('Segregation of Duties & Receiving Prohibitions (Zero Self-Receiving)', () => {
        it('strictly blocks head_of_procurement from physical dock and PO receiving', () => {
            expect(authService.checkPermission('country_commercial_director', 'procurement.receive')).toBe(false);
            expect(authService.checkPermission('country_commercial_director', 'warehouse.receive')).toBe(false);
            expect(hasPermission('country_commercial_director', 'RECEIVE_PO')).toBe(false);
        });

        it('strictly blocks sourcing buyer from physical dock and PO receiving', () => {
            expect(authService.checkPermission('buyer', 'procurement.receive')).toBe(false);
            expect(hasPermission('buyer', 'RECEIVE_PO')).toBe(false);
        });
    });

    describe('Authorized Sourcing & PO Governance Powers', () => {
        it('grants full PO lifecycle management permissions', () => {
            expect(authService.checkPermission('country_commercial_director', 'procurement.view')).toBe(true);
            expect(authService.checkPermission('country_commercial_director', 'procurement.create_po')).toBe(true);
            expect(authService.checkPermission('country_commercial_director', 'procurement.edit_po')).toBe(true);
            expect(authService.checkPermission('country_commercial_director', 'procurement.approve_po')).toBe(true);
            expect(authService.checkPermission('country_commercial_director', 'procurement.delete_po')).toBe(true);

            expect(hasPermission('country_commercial_director', 'ACCESS_PROCUREMENT')).toBe(true);
            expect(hasPermission('country_commercial_director', 'CREATE_PO')).toBe(true);
            expect(hasPermission('country_commercial_director', 'APPROVE_PO')).toBe(true);
            expect(hasPermission('country_commercial_director', 'DELETE_PO')).toBe(true);
            expect(hasPermission('country_commercial_director', 'MANAGE_SUPPLIERS')).toBe(true);
        });

        it('grants cost price transparency and pricing view for margin protection', () => {
            expect(canViewCostPrice('country_commercial_director')).toBe(true);
            expect(authService.checkPermission('country_commercial_director', 'pricing.view')).toBe(true);
            expect(hasPermission('country_commercial_director', 'ACCESS_PRICING')).toBe(true);
            expect(hasPermission('country_commercial_director', 'VIEW_COST_PRICE')).toBe(true);

            // Prohibits unilateral retail shelf price alterations (Finance & Merchandising remit)
            expect(authService.checkPermission('country_commercial_director', 'pricing.edit')).toBe(false);
            expect(authService.checkPermission('country_commercial_director', 'pricing.approve_promo')).toBe(false);
            expect(hasPermission('country_commercial_director', 'EDIT_PRICE')).toBe(false);
            expect(hasPermission('country_commercial_director', 'APPROVE_PRICE_CHANGE')).toBe(false);
        });

        it('blocks live cashier till operations (Zero Live Till Operation)', () => {
            expect(authService.checkPermission('country_commercial_director', 'pos.create_sale')).toBe(false);
            expect(authService.checkPermission('country_commercial_director', 'pos.void_sale')).toBe(false);
            expect(authService.checkPermission('country_commercial_director', 'pos.refund')).toBe(false);
            expect(hasPermission('country_commercial_director', 'PROCESS_SALE')).toBe(false);
        });
    });

    describe('Supervisory Sourcing Hiring Authority (canEmployRole)', () => {
        it('authorizes head_of_procurement to hire Buyers, Demand Planners, Vendor Relations Managers, Customs Specialists, and Inbound QC Inspectors', () => {
            expect(canEmployRole('country_commercial_director', 'buyer')).toBe(true);
            expect(canEmployRole('country_commercial_director', 'demand_planner')).toBe(true);
            expect(canEmployRole('country_commercial_director', 'vendor_relations_manager')).toBe(true);
            expect(canEmployRole('country_commercial_director', 'customs_import_specialist')).toBe(true);
            expect(canEmployRole('country_commercial_director', 'inbound_qc_inspector')).toBe(true);
        });

        it('blocks head_of_procurement from hiring superiors or peers', () => {
            expect(canEmployRole('country_commercial_director', 'group_ceo')).toBe(false);
            expect(canEmployRole('country_commercial_director', 'regional_operations_manager')).toBe(false);
            expect(canEmployRole('country_commercial_director', 'country_operations_director')).toBe(false);
            expect(canEmployRole('country_commercial_director', 'country_finance_director')).toBe(false);
            expect(canEmployRole('country_commercial_director', 'country_commercial_director')).toBe(false);
        });
    });

    describe('Procurement & Sourcing Team Roles (vendor_relations_manager, customs_import_specialist, inbound_qc_inspector)', () => {
        describe('Vendor Relations Manager', () => {
            it('grants procurement, pricing, and supplier management permissions', () => {
                expect(canAccessModule('vendor_relations_manager', 'procurement')).toBe(true);
                expect(canAccessModule('vendor_relations_manager', 'pricing')).toBe(true);
                expect(canAccessModule('vendor_relations_manager', 'inventory')).toBe(true);
                expect(hasPermission('vendor_relations_manager', 'MANAGE_SUPPLIERS')).toBe(true);
                expect(canViewCostPrice('vendor_relations_manager')).toBe(true);
            });

            it('strictly enforces Segregation of Duties and Zero Self-Receiving', () => {
                expect(authService.checkPermission('vendor_relations_manager', 'procurement.receive')).toBe(false);
                expect(authService.checkPermission('vendor_relations_manager', 'warehouse.receive')).toBe(false);
                expect(hasPermission('vendor_relations_manager', 'RECEIVE_PO')).toBe(false);
                expect(hasPermission('vendor_relations_manager', 'PROCESS_SALE')).toBe(false);
                expect(hasPermission('vendor_relations_manager', 'EDIT_PRICE')).toBe(false);
            });
        });

        describe('Customs & Import Specialist', () => {
            it('grants procurement and inventory access for cross-border freight and LC tracking', () => {
                expect(canAccessModule('customs_import_specialist', 'procurement')).toBe(true);
                expect(canAccessModule('customs_import_specialist', 'inventory')).toBe(true);
            });

            it('strictly blocks dock receiving, POS sales, and pricing alterations', () => {
                expect(authService.checkPermission('customs_import_specialist', 'procurement.receive')).toBe(false);
                expect(authService.checkPermission('customs_import_specialist', 'warehouse.receive')).toBe(false);
                expect(hasPermission('customs_import_specialist', 'RECEIVE_PO')).toBe(false);
                expect(hasPermission('customs_import_specialist', 'PROCESS_SALE')).toBe(false);
                expect(hasPermission('customs_import_specialist', 'EDIT_PRICE')).toBe(false);
            });
        });

        describe('Inbound QC Inspector', () => {
            it('grants dock inspection, warehouse tasks, and procurement visibility', () => {
                expect(canAccessModule('inbound_qc_inspector', 'warehouse')).toBe(true);
                expect(canAccessModule('inbound_qc_inspector', 'procurement')).toBe(true);
                expect(canAccessModule('inbound_qc_inspector', 'inventory')).toBe(true);
                expect(authService.checkPermission('inbound_qc_inspector', 'warehouse.receive')).toBe(true);
            });

            it('strictly enforces Delivery Lockdown (Rule 15): allows floor jobs, locks out delivery', () => {
                expect(canWorkerPerformJob('inbound_qc_inspector', 'RECEIVE')).toBe(true);
                expect(canWorkerPerformJob('inbound_qc_inspector', 'COUNT')).toBe(true);
                expect(canWorkerPerformJob('inbound_qc_inspector', 'DELIVERY')).toBe(false);
                expect(canWorkerPerformJob('inbound_qc_inspector', 'DRIVER')).toBe(false);
            });
        });
    });

    describe('Approval Workflow Thresholds (SOP-MGT-024)', () => {
        it('includes head_of_procurement as primary authority for regional and country purchase orders', () => {
            const poWorkflow = APPROVAL_WORKFLOWS.purchase_order;
            const tier1 = poWorkflow.levels.find(l => l.threshold === REGIONAL_PO_LIMIT_DEFAULT);
            expect(tier1?.roles).toContain('country_commercial_director');

            const tier2 = poWorkflow.levels.find(l => l.threshold === COUNTRY_PO_LIMIT_DEFAULT);
            expect(tier2?.roles).toContain('country_commercial_director');

            const tier3 = poWorkflow.levels.find(l => l.threshold === Infinity);
            expect(tier3?.roles).toContain('group_cfo');
            expect(tier3?.roles).toContain('group_ceo');
            expect(tier3?.roles).not.toContain('country_commercial_director');
        });
    });

    describe('Administration (admin) Procurement Governance Access', () => {
        it('allows admin role to access procurement module and manage full PO lifecycle', () => {
            expect(canAccessModule('country_managing_director', 'procurement')).toBe(true);
            expect(authService.checkPermission('country_managing_director', 'procurement.view')).toBe(true);
            expect(authService.checkPermission('country_managing_director', 'procurement.create_po')).toBe(true);
            expect(authService.checkPermission('country_managing_director', 'procurement.edit_po')).toBe(true);
            expect(authService.checkPermission('country_managing_director', 'procurement.approve_po')).toBe(true);
            expect(authService.checkPermission('country_managing_director', 'procurement.delete_po')).toBe(true);

            expect(hasPermission('country_managing_director', 'ACCESS_PROCUREMENT')).toBe(true);
            expect(hasPermission('country_managing_director', 'CREATE_PO')).toBe(true);
            expect(hasPermission('country_managing_director', 'APPROVE_PO')).toBe(true);
            expect(hasPermission('country_managing_director', 'DELETE_PO')).toBe(true);
            expect(hasPermission('country_managing_director', 'MANAGE_SUPPLIERS')).toBe(true);
        });

        it('strictly prohibits admin from dock receiving (Segregation of Duties)', () => {
            expect(authService.checkPermission('country_managing_director', 'procurement.receive')).toBe(false);
            expect(hasPermission('country_managing_director', 'RECEIVE_PO')).toBe(false);
        });
    });
});

