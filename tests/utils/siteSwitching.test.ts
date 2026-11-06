import { expect, it } from 'vitest';
import { canSelectSite } from '../../utils/siteSwitching';
const sites = [
    { id: 'hq', country: 'ET' }, { id: 'hub', country: 'ET', region_code: 'ADD' },
    { id: 'store', country: 'ET', region_code: 'ADD', area_manager_id: 'area' },
    { id: 'other-store', country: 'ET', region_code: 'ADD', area_manager_id: 'another-area' },
    { id: 'ada', country: 'ET', region_code: 'ADA' }, { id: 'ke', country: 'KE', region_code: 'NRB' }
];
it.each(['country_managing_director', 'country_operations_director', 'country_finance_director', 'country_commercial_director', 'country_supply_chain_director', 'country_hr_director', 'country_technology_director', 'country_compliance_manager'])('%s can inspect their country without crossing the border', role => {
    const user = { id: 'director', role, siteId: 'hq' };
    expect(sites.map(site => canSelectSite(user, site, sites))).toEqual([true, true, true, true, true, false]);
});
it.each(['regional_operations_manager', 'regional_supply_chain_manager', 'regional_procurement_manager', 'regional_finance_manager', 'regional_merchandising_manager', 'regional_hr_manager', 'regional_logistics_manager', 'regional_security_manager', 'regional_it_manager', 'regional_compliance_manager'])('%s stays in the assigned region', role => {
    const user = { id: 'manager', role, siteId: 'hub', region_code: 'ADD' };
    expect(sites.map(site => canSelectSite(user, site, sites))).toEqual([false, true, true, true, false, false]);
});
it('keeps area managers within assigned stores and their home site', () => {
    const user = { id: 'area', role: 'area_operations_manager', siteId: 'hub', region_code: 'ADD' };
    expect(sites.map(site => canSelectSite(user, site, sites))).toEqual([false, true, true, false, false, false]);
});
it('rejects unknown sites, missing profiles and title-based elevation', () => {
    const user = { id: 'cashier', role: 'cashier', siteId: 'store', title: 'Group CEO' };
    expect(canSelectSite(user, sites[2], sites)).toBe(true);
    expect(canSelectSite(user, sites[3], sites)).toBe(false);
    expect(canSelectSite(undefined, sites[2], sites)).toBe(false);
    expect(canSelectSite({ role: 'country_finance_director' }, sites[2], sites)).toBe(false);
    expect(canSelectSite(user, { id: 'unknown', country: 'ET' }, sites)).toBe(false);
    expect(canSelectSite({ id: 'director', role: 'country_finance_director', siteId: 'hq' }, sites[2], sites, [], 'KE')).toBe(false);
});
it('requires the CEO to use the central country selection before selecting another country site', () => {
    expect(canSelectSite({ id: 'ceo', role: 'group_ceo' }, sites[5], sites, [], 'ET')).toBe(false);
    expect(canSelectSite({ id: 'ceo', role: 'group_ceo' }, sites[5], sites, [], 'KE')).toBe(true);
});
