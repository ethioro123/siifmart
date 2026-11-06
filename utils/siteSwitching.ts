import { canSwitchRegion, getUserRegion } from './userCountry';
import { isSharedHqRegionalRole } from './roleSegregation';
export interface SiteSwitchUser {
    id?: string; employeeId?: string; role?: string; siteId?: string; country?: string; country_code?: string;
    regionCode?: string; region_code?: string; scopeLevel?: string; scope_level?: string;
}
export interface SwitchSite {
    id: string; code?: string; country?: string; regionCode?: string; region_code?: string;
    areaManagerId?: string | null; area_manager_id?: string | null;
}
export interface SwitchEmployee {
    id: string; siteId?: string; site_id?: string; regionCode?: string; region_code?: string;
    scopeLevel?: string; scope_level?: string; role?: string;
}
export function getSiteSwitchCountry(user: SiteSwitchUser | null | undefined, sites: SwitchSite[], employees: SwitchEmployee[] = [], selectedCountry?: string): string | null {
    if (!user) return null;
    if (user.role === 'group_ceo' && selectedCountry) return selectedCountry.toUpperCase();
    const employee = employees.find(e => e.id === user.employeeId || e.id === user.id);
    const homeId = user.siteId || employee?.siteId || employee?.site_id;
    const home = homeId ? sites.find(site => site.id === homeId || site.code === homeId) : undefined;
    return (home?.country || user.country_code || user.country)?.toUpperCase() || null;
}
export function canSelectSite(user: SiteSwitchUser | null | undefined, target: SwitchSite, sites: SwitchSite[], employees: SwitchEmployee[] = [], selectedCountry?: string): boolean {
    const country = getSiteSwitchCountry(user, sites, employees, selectedCountry);
    if (selectedCountry && target.country?.toUpperCase() !== selectedCountry.toUpperCase()) return false;
    if (!user || !(user.id || user.employeeId) || !country || target.country?.toUpperCase() !== country || !sites.some(site => site.id === target.id)) return false;
    const authority = { ...user, title: undefined };
    if (user.role === 'group_ceo' || canSwitchRegion(authority, sites, employees)) return true;
    const employee = employees.find(e => e.id === user.employeeId || e.id === user.id);
    const home = user.siteId || employee?.siteId || employee?.site_id;
    if (home && (target.id === home || target.code === home)) return true;
    const region = getUserRegion(authority, sites, employees);
    if (!region || (target.region_code || target.regionCode) !== region) return false;
    if (user.role === 'area_operations_manager') return (target.areaManagerId || target.area_manager_id) === (user.employeeId || user.id);
    return Boolean(user.role?.startsWith('regional_') || isSharedHqRegionalRole(user.role));
}
export function switchableSites(user: SiteSwitchUser | null | undefined, sites: SwitchSite[], employees: SwitchEmployee[] = [], selectedCountry?: string): SwitchSite[] {
    return sites.filter(site => canSelectSite(user, site, sites, employees, selectedCountry));
}
