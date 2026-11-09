import { afterEach, describe, it, expect, vi } from 'vitest';
import { native } from '../../utils/native';

import { getRoleDashboardRoute } from '../../utils/roleDashboard';

afterEach(() => vi.restoreAllMocks());

describe('getRoleDashboardRoute Sovereign Navigation', () => {
  it('routes country commercial leadership to the territory overview', () => {
    // When active site is Administration HQ
    const adminSiteRoute = getRoleDashboardRoute('country_commercial_director', 'Administration');
    expect(adminSiteRoute).toBe('/country-command');

    // When active site is unassigned or null
    const unassignedRoute = getRoleDashboardRoute('country_commercial_director', undefined);
    expect(unassignedRoute).toBe('/country-command');

    // Guaranteed to never route to /admin
    expect(adminSiteRoute).not.toBe('/admin');
  });

  it('defaults country directors to their overview and keeps specialist workspaces available', () => {
    expect(getRoleDashboardRoute('country_finance_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('country_finance_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('country_hr_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('country_hr_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('hr_generalist', 'Administration')).toBe('/employees');
    expect(getRoleDashboardRoute('merchandising_specialist', 'Administration')).toBe('/pricing');
    expect(getRoleDashboardRoute('merchandiser', 'Administration')).toBe('/pricing');
    expect(getRoleDashboardRoute('country_technology_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('it_support', 'Administration')).toBe('/settings');
    expect(getRoleDashboardRoute('regional_security_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('country_supply_chain_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('country_supply_chain_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('country_commercial_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('buyer', 'Administration')).toBe('/procurement');
    expect(getRoleDashboardRoute('country_compliance_manager', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('auditor', 'Administration')).toBe('/finance');
  });

  it('routes Executive Leadership to Central Operations (/admin) unless scoped to a physical site', () => {
    expect(getRoleDashboardRoute('group_ceo', 'Administration')).toBe('/group-command');
    expect(getRoleDashboardRoute('group_ceo', 'Administration')).toBe('/group-command');
    expect(getRoleDashboardRoute('country_managing_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('country_managing_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('country_operations_director', 'Administration')).toBe('/country-command');
    expect(getRoleDashboardRoute('regional_operations_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('country_operations_director', 'Administration')).toBe('/country-command');

    // Executive scoped to a Warehouse moves to WMS ops
    expect(getRoleDashboardRoute('group_ceo', 'Warehouse')).toBe('/group-command');
    expect(getRoleDashboardRoute('country_operations_director', 'Distribution Center')).toBe('/country-command');

    // Executive scoped to a Store moves to POS command
    expect(getRoleDashboardRoute('group_ceo', 'Store')).toBe('/group-command');
    expect(getRoleDashboardRoute('regional_operations_manager', 'Retail')).toBe('/regional-ops');
  });

  it('routes Warehouse and Floor Operations workers to their specific role landing tab on /wms-ops', () => {
    expect(getRoleDashboardRoute('warehouse_manager', 'Warehouse')).toBe('/site-command');
    expect(getRoleDashboardRoute('regional_supply_chain_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_supply_chain_manager', 'Distribution Center')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_supply_chain_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_supply_chain_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_procurement_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_procurement_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_procurement_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_logistics_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_logistics_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_logistics_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_finance_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_finance_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_finance_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_merchandising_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_merchandising_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_merchandising_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_hr_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_hr_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_hr_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_security_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_security_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_security_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_it_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_it_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_it_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_compliance_manager', 'Administration')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_compliance_manager', 'Store')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('regional_compliance_manager', 'Warehouse')).toBe('/regional-ops');
    expect(getRoleDashboardRoute('dispatch_supervisor', 'Warehouse')).toBe('/site-command');
    expect(getRoleDashboardRoute('picker', 'Warehouse')).toBe('/wms-ops?tab=PICK');
    expect(getRoleDashboardRoute('packer', 'Warehouse')).toBe('/wms-ops?tab=PACK');
    expect(getRoleDashboardRoute('receiver', 'Warehouse')).toBe('/wms-ops?tab=RECEIVE');
    expect(getRoleDashboardRoute('driver', 'Warehouse')).toBe('/wms-ops?tab=DRIVER');
    expect(getRoleDashboardRoute('forklift_operator', 'Warehouse')).toBe('/wms-ops?tab=PUTAWAY');
    expect(getRoleDashboardRoute('inventory_specialist', 'Warehouse')).toBe('/wms-ops?tab=COUNT');
    expect(getRoleDashboardRoute('stock_clerk', 'Warehouse')).toBe('/wms-ops?tab=COUNT');
    expect(getRoleDashboardRoute('returns_clerk', 'Warehouse')).toBe('/wms-ops?tab=RETURNS');
    expect(getRoleDashboardRoute('inbound_qc_inspector', 'Warehouse')).toBe('/wms-ops?tab=RECEIVE');
    expect(getRoleDashboardRoute('replenishment_planner', 'Warehouse')).toBe('/wms-ops?tab=REPLENISH');
  });

  it('routes Store Operations staff to POS or POS Dashboard', () => {
    expect(getRoleDashboardRoute('store_manager', 'Store')).toBe('/site-command');
    expect(getRoleDashboardRoute('assistant_store_manager', 'Store')).toBe('/site-command');
    expect(getRoleDashboardRoute('shift_supervisor', 'Store')).toBe('/site-command');
    expect(getRoleDashboardRoute('shift_supervisor', 'Store')).toBe('/site-command');

    expect(getRoleDashboardRoute('cashier', 'Store')).toBe('/pos');
    expect(getRoleDashboardRoute('sales_associate', 'Store')).toBe('/pos');
    expect(getRoleDashboardRoute('cashier', 'Store')).toBe('/pos');
  });

  it('falls back safely to /profile for unknown or missing roles without infinite loops', () => {
    expect(getRoleDashboardRoute(undefined, undefined)).toBe('/profile');
    expect(getRoleDashboardRoute('', undefined)).toBe('/profile');
    // Completely unrecognized role falls back to safe universal route
    expect(getRoleDashboardRoute('non_existent_role_xyz', undefined)).toBe('/profile');
    expect(getRoleDashboardRoute('non_existent_role_xyz', undefined)).not.toBe('/admin');
  });
});


describe('clean mobile role routing while the site loads', () => {
  it('routes warehouse workers to fulfillment role tab without assuming POS', () => {
    vi.spyOn(native, 'isCleanMobileMode').mockReturnValue(true);
    expect(getRoleDashboardRoute('warehouse_manager', undefined)).toBe('/site-command');
    expect(getRoleDashboardRoute('picker', undefined)).toBe('/wms-ops?tab=PICK');
    expect(getRoleDashboardRoute('packer', undefined)).toBe('/wms-ops?tab=PACK');
    expect(getRoleDashboardRoute('receiver', undefined)).toBe('/wms-ops?tab=RECEIVE');
    expect(getRoleDashboardRoute('driver', undefined)).toBe('/wms-ops?tab=DRIVER');

    expect(getRoleDashboardRoute('warehouse_manager', 'Warehouse')).toBe('/site-command');
    expect(getRoleDashboardRoute('picker', 'Warehouse')).toBe('/wms-ops?tab=PICK');
    expect(getRoleDashboardRoute('packer', 'Warehouse')).toBe('/wms-ops?tab=PACK');
    expect(getRoleDashboardRoute('receiver', 'Warehouse')).toBe('/wms-ops?tab=RECEIVE');
    expect(getRoleDashboardRoute('driver', 'Warehouse')).toBe('/wms-ops?tab=DRIVER');

    expect(getRoleDashboardRoute('cashier', undefined)).toBe('/pos');
  });

  it('does not route a warehouse worker to POS at a store or grant operations to unknown roles', () => {
    vi.spyOn(native, 'isCleanMobileMode').mockReturnValue(true);
    expect(getRoleDashboardRoute('warehouse_manager', 'Store')).toBe('/site-command');
    expect(getRoleDashboardRoute('unknown_role', undefined)).toBe('/profile');
  });

  it('routes procurement staff directly to procurement on mobile', () => {
    vi.spyOn(native, 'isCleanMobileMode').mockReturnValue(true);
    expect(getRoleDashboardRoute('buyer', undefined)).toBe('/procurement');
    expect(getRoleDashboardRoute('buyer', 'Warehouse')).toBe('/procurement');
    expect(getRoleDashboardRoute('demand_planner', undefined)).toBe('/procurement');
    expect(getRoleDashboardRoute('regional_procurement_manager', undefined)).toBe('/regional-ops');
    expect(getRoleDashboardRoute('customs_import_specialist', undefined)).toBe('/procurement');
    expect(getRoleDashboardRoute('vendor_relations_manager', undefined)).toBe('/procurement');
  });
});

const territoryLeaders = ['country_managing_director','country_operations_director','country_finance_director','country_commercial_director','country_supply_chain_director','country_hr_director','country_technology_director','country_compliance_manager','regional_operations_manager','regional_supply_chain_manager','regional_procurement_manager','regional_finance_manager','regional_merchandising_manager','regional_hr_manager','regional_logistics_manager','regional_security_manager','regional_it_manager','regional_compliance_manager'];
it.each(territoryLeaders)('%s defaults to territory oversight regardless of device or assigned facility', role => {
    for (const mobile of [false, true]) {
        vi.spyOn(native, 'isCleanMobileMode').mockReturnValue(mobile);
        for (const siteType of [undefined, 'Administration', 'Warehouse', 'Store']) {
            expect(getRoleDashboardRoute(role, siteType)).toBe(role.startsWith('country_') ? '/country-command' : '/regional-ops');
        }
    }
});
