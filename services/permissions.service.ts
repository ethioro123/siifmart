/**
 * Enterprise-Grade Permissions & Access Control Service
 * Implements granular action-level permissions, separation of duties, and approval workflows
 */

import type { UserRole } from './auth.service';
import { ACTION_PERMISSIONS } from './permissions.matrix';
import { COUNTRY_PO_LIMIT_DEFAULT, REGIONAL_PO_LIMIT_DEFAULT } from '../utils/poApprovalPolicy';
import { checkDynamicRolePermission } from './zeroTrustPolicies.service';

// ============================================================================
// ACTION-LEVEL PERMISSIONS
// ============================================================================

export type Permission =
    // Dashboard
    | 'dashboard.view' | 'admin.view'
    // POS
    | 'pos.view' | 'pos.create_sale' | 'pos.refund' | 'pos.hold_order' | 'pos.void_sale'
    // Inventory
    | 'inventory.view' | 'inventory.create' | 'inventory.edit' | 'inventory.delete'
    | 'inventory.adjust' | 'inventory.count' | 'inventory.transfer'
    // Warehouse
    | 'warehouse.view' | 'warehouse.view_tasks' | 'warehouse.receive' | 'warehouse.pick' | 'warehouse.pack'
    | 'warehouse.dispatch' | 'warehouse.putaway' | 'warehouse.count'
    // Procurement
    | 'procurement.view' | 'procurement.create_po' | 'procurement.edit_po'
    | 'procurement.approve_po' | 'procurement.delete_po' | 'procurement.receive'
    // Finance
    | 'finance.view' | 'finance.view_reports' | 'finance.create_expense'
    | 'finance.approve_expense' | 'finance.edit_expense' | 'finance.delete_expense'
    | 'finance.void_expense' | 'finance.reconcile_drawer' | 'finance.manage_ap'
    | 'finance.manage_gl' | 'finance.manage_budget'
    | 'finance.manage_payroll' | 'finance.view_payroll'
    // Sales
    | 'sales.view' | 'sales.view_reports' | 'sales.create' | 'sales.refund'
    // Customers
    | 'customers.view' | 'customers.create' | 'customers.edit' | 'customers.delete'
    | 'customers.view_history' | 'customers.manage_loyalty'
    // Employees
    | 'employees.view' | 'employees.create' | 'employees.edit' | 'employees.delete'
    | 'employees.approve' | 'employees.view_salary' | 'employees.edit_salary'
    | 'employees.propose_salary' | 'employees.approve_salary'
    | 'employees.manage_attendance'
    // Pricing
    | 'pricing.view' | 'pricing.edit' | 'pricing.create_promo' | 'pricing.approve_promo'
    // Settings
    | 'settings.view' | 'settings.edit' | 'settings.manage_sites' | 'settings.manage_roles'
    | 'settings.view_logs' | 'settings.manage_integrations';

// Re-export the matrix so existing consumers don't break
export { ACTION_PERMISSIONS };

// ============================================================================
// SEPARATION OF DUTIES (SoD)
// ============================================================================

/**
 * Conflicting duties that should not be assigned to the same user
 */
export const CONFLICTING_DUTIES: Record<Permission, Permission[]> = {
    // Financial Controls
    'finance.create_expense': ['finance.approve_expense'],
    'finance.approve_expense': ['finance.create_expense'],
    'procurement.create_po': ['procurement.approve_po'],
    'procurement.approve_po': ['procurement.create_po'],
    // Inventory Controls
    'warehouse.receive': ['warehouse.count', 'inventory.count'],
    'warehouse.count': ['warehouse.receive'],
    'inventory.count': ['warehouse.receive'],
    // Warehouse Controls (Segregation of duties between picking and packing is enforced at transaction runtime
    // via 4-eyes attestation guards e.g. guard_pack_completion_attestation, allowing agile floor cross-training)
    'warehouse.pick': [],
    'warehouse.pack': [],
    // HR & Salary Controls (Dual-Control 4-Eyes Governance)
    'employees.create': ['employees.approve'],
    'employees.approve': ['employees.create'],
    'employees.propose_salary': ['employees.approve_salary'],
    'employees.approve_salary': ['employees.propose_salary'],
    // Payroll Controls
    'employees.edit_salary': ['finance.approve_expense'],
    'finance.manage_payroll': ['finance.approve_expense'],
    // Sales Controls
    'pos.create_sale': ['pos.void_sale'],
    'pos.void_sale': ['pos.create_sale'],
    // Default: No conflicts
    'dashboard.view': [], 'admin.view': [],
    'pos.view': [], 'pos.refund': [], 'pos.hold_order': [],
    'inventory.view': [], 'inventory.create': [], 'inventory.edit': [],
    'inventory.delete': [], 'inventory.adjust': [], 'inventory.transfer': [],
    'warehouse.view': [], 'warehouse.view_tasks': [],
    'warehouse.dispatch': [], 'warehouse.putaway': [],
    'procurement.view': [], 'procurement.edit_po': [],
    'procurement.delete_po': [], 'procurement.receive': [],
    'finance.view': [], 'finance.view_reports': [],
    'finance.edit_expense': [], 'finance.delete_expense': [], 'finance.view_payroll': [],
    'finance.void_expense': [], 'finance.reconcile_drawer': [], 'finance.manage_ap': [],
    'finance.manage_gl': [], 'finance.manage_budget': [],
    'sales.view': [], 'sales.view_reports': [], 'sales.create': [], 'sales.refund': [],
    'customers.view': [], 'customers.create': [], 'customers.edit': [],
    'customers.delete': [], 'customers.view_history': [], 'customers.manage_loyalty': [],
    'employees.view': [], 'employees.edit': [], 'employees.delete': [],
    'employees.view_salary': [], 'employees.manage_attendance': [],
    'pricing.view': [], 'pricing.edit': [],
    'pricing.create_promo': [], 'pricing.approve_promo': [],
    'settings.view': [], 'settings.edit': [], 'settings.manage_sites': [],
    'settings.manage_roles': [], 'settings.view_logs': [], 'settings.manage_integrations': []
};

// ============================================================================
// APPROVAL WORKFLOWS
// ============================================================================

export interface ApprovalLevel {
    roles: UserRole[];
    threshold?: number;
}

export interface ApprovalWorkflow {
    name: string;
    levels: ApprovalLevel[];
}

export const APPROVAL_WORKFLOWS: Record<string, ApprovalWorkflow> = {
    purchase_order: {
        name: 'Purchase Order Approval',
        levels: [
            { roles: ['regional_procurement_manager', 'regional_operations_manager', 'country_commercial_director', 'country_operations_director', 'country_managing_director', 'group_cfo', 'group_ceo'], threshold: REGIONAL_PO_LIMIT_DEFAULT },
            { roles: ['country_commercial_director', 'country_operations_director', 'country_managing_director', 'group_cfo', 'group_ceo'], threshold: COUNTRY_PO_LIMIT_DEFAULT },
            { roles: ['group_cfo', 'group_ceo'], threshold: Infinity }
        ]
    },
    expense: {
        name: 'Expense Approval',
        levels: [
            { roles: ['store_manager', 'warehouse_manager', 'regional_operations_manager', 'country_operations_director', 'regional_finance_manager', 'country_finance_director'], threshold: 1000 },
            { roles: ['country_finance_director', 'regional_finance_manager', 'country_managing_director', 'group_ceo'], threshold: 5000 },
            { roles: ['country_finance_director', 'country_managing_director', 'group_ceo'], threshold: Infinity }
        ]
    },
    employee_hire: {
        name: 'Employee Hiring Approval',
        levels: [{ roles: ['country_hr_director', 'hr_generalist', 'regional_hr_manager', 'country_operations_director', 'regional_operations_manager', 'country_managing_director', 'group_ceo'] }]
    },
    inventory_adjustment: {
        name: 'Inventory Adjustment Approval',
        levels: [
            { roles: ['warehouse_manager', 'inventory_manager', 'country_operations_director', 'country_supply_chain_director', 'country_managing_director', 'group_ceo'], threshold: 100 },
            { roles: ['warehouse_manager', 'inventory_manager', 'regional_operations_manager', 'country_operations_director', 'country_supply_chain_director', 'country_managing_director', 'group_ceo'], threshold: Infinity }
        ]
    },
    price_change: {
        name: 'Price Change Approval',
        levels: [
            { roles: ['store_manager', 'regional_merchandising_manager', 'regional_operations_manager', 'country_commercial_director', 'country_managing_director', 'group_ceo'], threshold: 10 },
            { roles: ['regional_merchandising_manager', 'regional_operations_manager', 'country_commercial_director', 'country_finance_director', 'country_managing_director', 'group_ceo'], threshold: Infinity }
        ]
    },
    refund: {
        name: 'Refund Approval',
        levels: [
            { roles: ['store_manager', 'cs_manager', 'assistant_store_manager', 'shift_supervisor'], threshold: 500 },
            { roles: ['store_manager', 'cs_manager', 'regional_operations_manager', 'country_operations_director', 'country_finance_director', 'country_managing_director', 'group_ceo'], threshold: Infinity }
        ]
    }
};

// ============================================================================
// PERMISSION CHECK FUNCTIONS
// ============================================================================

export function hasPermission(userRole: UserRole, permission: Permission): boolean {
    const dynamicCheck = checkDynamicRolePermission(userRole as string, permission as string);
    if (dynamicCheck !== undefined) {
        return dynamicCheck;
    }

    const normalizedRole = ((userRole as string) || '').toLowerCase().trim().replace(/[\s-]/g, '_') as UserRole;
    const rolePermissions = ACTION_PERMISSIONS[normalizedRole] || ACTION_PERMISSIONS[userRole];
    if (!rolePermissions) {
        console.warn(`User role "${userRole}" not found in permissions matrix.`);
        return false;
    }
    return rolePermissions.includes(permission);
}

export function hasAllPermissions(userRole: UserRole, permissions: Permission[]): boolean {
    return permissions.every(permission => hasPermission(userRole, permission));
}

export function hasAnyPermission(userRole: UserRole, permissions: Permission[]): boolean {
    return permissions.some(permission => hasPermission(userRole, permission));
}

export function getRolePermissions(userRole: UserRole): Permission[] {
    const normalizedRole = ((userRole as string) || '').toLowerCase().trim().replace(/[\s-]/g, '_') as UserRole;
    return ACTION_PERMISSIONS[normalizedRole] || ACTION_PERMISSIONS[userRole] || [];
}

export function checkSoDViolations(userRole: UserRole): Permission[] {
    const userPermissions = getRolePermissions(userRole);
    const violations: Permission[] = [];
    for (const permission of userPermissions) {
        const conflicts = CONFLICTING_DUTIES[permission] || [];
        const hasConflict = conflicts.some(conflict => userPermissions.includes(conflict));
        if (hasConflict) violations.push(permission);
    }
    return violations;
}

export function getRequiredApprovers(workflowName: string, amount?: number): UserRole[] {
    const workflow = APPROVAL_WORKFLOWS[workflowName];
    if (!workflow) return [];
    if (amount === undefined) return workflow.levels[0].roles;
    for (const level of workflow.levels) {
        if (workflowName === 'purchase_order' ? amount <= (level.threshold ?? Infinity) : amount < (level.threshold || Infinity)) return level.roles;
    }
    return workflow.levels[workflow.levels.length - 1].roles;
}

export function canApprove(
    userRole: UserRole,
    workflowName: string,
    amount?: number,
    customThreshold?: number
): boolean {
    const norm = ((userRole as string) || '').toLowerCase().trim().replace(/[\s-]/g, '_');
    if (workflowName === 'purchase_order') {
        // Role/amount eligibility only. Per-order finance, identity and scope checks
        // remain in getPoApprovalPolicy and the authenticated approval RPC.
        if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) return false;
        if (norm === 'group_ceo') return true;
        if (['country_commercial_director', 'country_managing_director'].includes(norm)) {
            return amount !== undefined && amount <= COUNTRY_PO_LIMIT_DEFAULT;
        }
        return norm === 'regional_procurement_manager' && amount !== undefined &&
            customThreshold !== undefined && Number.isFinite(customThreshold) &&
            amount <= customThreshold;
    }
    // Global CEO and Country Managing Director can sign off any workflow within policy
    if (norm === 'group_ceo' || norm === 'country_managing_director') {
        return true;
    }

    // Dynamic budget threshold support: if caller provides custom threshold from region/site budget settings,
    // and amount is within that threshold, regional approver can approve directly
    if (customThreshold !== undefined && amount !== undefined && amount <= customThreshold) {
        if (['regional_operations_manager', 'regional_procurement_manager', 'regional_finance_manager'].includes(userRole)) {
            return true;
        }
    }
    const requiredApprovers = getRequiredApprovers(workflowName, amount);
    return requiredApprovers.some(r => ((r as string) || '').toLowerCase().trim().replace(/[\s-]/g, '_') === norm);
}

export function getPermissionDescription(permission: Permission): string {
    const descriptions: Record<Permission, string> = {
        'dashboard.view': 'View dashboard', 'admin.view': 'View Central Operations',
        'pos.view': 'View POS', 'pos.create_sale': 'Create sales',
        'pos.refund': 'Process refunds', 'pos.hold_order': 'Hold orders', 'pos.void_sale': 'Void sales',
        'inventory.view': 'View inventory', 'inventory.create': 'Create inventory items',
        'inventory.edit': 'Edit inventory', 'inventory.delete': 'Delete inventory',
        'inventory.adjust': 'Adjust inventory levels', 'inventory.count': 'Perform inventory counts',
        'inventory.transfer': 'Transfer inventory',
        'warehouse.view': 'View warehouse', 'warehouse.view_tasks': 'View task details (read-only)',
        'warehouse.receive': 'Receive goods', 'warehouse.pick': 'Pick orders',
        'warehouse.pack': 'Pack orders', 'warehouse.dispatch': 'Dispatch shipments',
        'warehouse.putaway': 'Putaway inventory', 'warehouse.count': 'Perform warehouse counts',
        'procurement.view': 'View procurement', 'procurement.create_po': 'Create purchase orders',
        'procurement.edit_po': 'Edit purchase orders', 'procurement.approve_po': 'Approve purchase orders',
        'procurement.delete_po': 'Delete purchase orders', 'procurement.receive': 'Receive purchases',
        'finance.view': 'View finance', 'finance.view_reports': 'View financial reports',
        'finance.create_expense': 'Create expenses', 'finance.approve_expense': 'Approve expenses',
        'finance.edit_expense': 'Edit expenses', 'finance.delete_expense': 'Delete expenses',
        'finance.void_expense': 'Void expenses with mandatory reason',
        'finance.reconcile_drawer': 'Reconcile drawer shifts with supervisor co-attribution',
        'finance.manage_ap': 'Manage Accounts Payable & 3-way match',
        'finance.manage_gl': 'Manage General Ledger & Period Close',
        'finance.manage_budget': 'Manage departmental budgets & reconciliation',
        'finance.manage_payroll': 'Manage payroll', 'finance.view_payroll': 'View payroll',
        'sales.view': 'View sales', 'sales.view_reports': 'View sales reports',
        'sales.create': 'Create sales', 'sales.refund': 'Process refunds',
        'customers.view': 'View customers', 'customers.create': 'Create customers',
        'customers.edit': 'Edit customers', 'customers.delete': 'Delete customers',
        'customers.view_history': 'View customer history', 'customers.manage_loyalty': 'Manage loyalty program',
        'employees.view': 'View employees', 'employees.create': 'Create employees',
        'employees.edit': 'Edit employees', 'employees.delete': 'Delete employees',
        'employees.approve': 'Approve employee changes', 'employees.view_salary': 'View salaries',
        'employees.edit_salary': 'Edit salaries', 'employees.propose_salary': 'Propose salary adjustment',
        'employees.approve_salary': 'Approve salary adjustment', 'employees.manage_attendance': 'Manage attendance',
        'pricing.view': 'View pricing', 'pricing.edit': 'Edit prices',
        'pricing.create_promo': 'Create promotions', 'pricing.approve_promo': 'Approve promotions',
        'settings.view': 'View settings', 'settings.edit': 'Edit settings',
        'settings.manage_sites': 'Manage sites', 'settings.manage_roles': 'Manage roles',
        'settings.view_logs': 'View audit logs', 'settings.manage_integrations': 'Manage integrations'
    };
    return descriptions[permission] || permission;
}
