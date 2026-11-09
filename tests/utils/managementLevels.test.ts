import { describe, expect, it } from 'vitest';
import { getRoleDashboardRoute } from '../../utils/roleDashboard';
import { managementScope } from '../../utils/managementScope';
import { needsCountryPoReview } from '../../utils/poEscalation';
import { canAccessModule } from '../../utils/permissions';
import type { User, Site, Region, PurchaseOrder } from '../../types';
const sites = [{ id: 'hq', country: 'ET' }, { id: 'add', country: 'ET', region_code: 'ADD' }, { id: 'ada', country: 'ET', region_code: 'ADA' }, { id: 'ke', country: 'KE', region_code: 'NRB' }] as Site[];
const user = { id: 'director', name: 'Director', avatar: '', title: 'Director', role: 'country_managing_director', siteId: 'add', region_code: 'ADD' } as User;
describe('Management levels and country-wide employee scope', () => {
 it('ignores stale assigned and active regions for country leadership', () => {
  const scope = managementScope(user, 'ET', sites, 'All', 'ADD');
  expect(scope.region).toBeUndefined(); expect(scope.sites.map(site => site.id)).toEqual(['hq','add','ada']);
 });
 it('supports an explicit regional filter for country leaders', () => {
  expect(managementScope(user,'ET',sites,'ADA','ADD').sites.map(site => site.id)).toEqual(['ada']);
 });
 it('pins regional leadership despite another explicit or active region', () => {
  const scope = managementScope({ ...user, role: 'regional_operations_manager' }, 'ET', sites, 'ADA', 'ADA');
  expect(scope.region).toBe('ADD'); expect(scope.sites.map(site => site.id)).toEqual(['add']);
 });
 it('permits Group Command only for the canonical Group CEO', () => {
  expect(canAccessModule('group_ceo','group-command')).toBe(true);
  expect(canAccessModule('country_managing_director','group-command')).toBe(false);
  expect(canAccessModule('regional_operations_manager','group-command')).toBe(false);
 });
});
describe('Configured PO escalation', () => {
 const regions = [{ code: 'ADD', country: 'ET', status: 'active', autonomous_po_limit: 10_000_000 }] as Region[];
 const po = { status: 'Pending', siteId: 'add', country_code: 'ET', totalAmount: 150_001 } as PurchaseOrder;
 it('does not escalate against the former hardcoded 150000 threshold', () => {
  expect(needsCountryPoReview(po, regions, sites)).toBe(false);
  expect(needsCountryPoReview({ ...po, totalAmount: 10_000_001 }, regions, sites)).toBe(true);
 });
 it('honors a zero limit and explicit HQ review flag, excluding closed orders', () => {
  expect(needsCountryPoReview(po, [{ ...regions[0], autonomous_po_limit: 0 }], sites)).toBe(true);
  expect(needsCountryPoReview({ ...po, requiresHqApproval: true }, regions, sites)).toBe(true);
  expect(needsCountryPoReview({ ...po, status: 'Received', totalAmount: 99_000_000 }, regions, sites)).toBe(false);
 });
 it('does not borrow a limit from a different country or invent missing configuration', () => {
  expect(needsCountryPoReview(po, [{ ...regions[0], country: 'KE', autonomous_po_limit: 0 }], sites)).toBe(false);
  expect(needsCountryPoReview(po, [], sites)).toBe(false);
 });
});

it('provides exactly four management entry levels while frontline task screens remain available', () => {
 expect(getRoleDashboardRoute('group_ceo')).toBe('/group-command');
 expect(getRoleDashboardRoute('country_managing_director')).toBe('/country-command');
 expect(getRoleDashboardRoute('regional_operations_manager')).toBe('/regional-ops');
 expect(getRoleDashboardRoute('store_manager','Store')).toBe('/site-command');
 expect(getRoleDashboardRoute('warehouse_manager','Warehouse')).toBe('/site-command');
 expect(getRoleDashboardRoute('cashier','Store')).toBe('/pos');
 expect(getRoleDashboardRoute('picker','Warehouse')).toBe('/wms-ops?tab=PICK');
 expect(canAccessModule('cashier','site-command')).toBe(false);
});

it('keeps site managers within their own facility in employee governance', () => {
 const scope=managementScope({ ...user, role:'warehouse_manager' },'ET',sites,'ADA','ADA');
 expect(scope.countryWide).toBe(false);expect(scope.sites.map(site=>site.id)).toEqual(['add']);
});
