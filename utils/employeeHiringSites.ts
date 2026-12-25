import type { Site, User } from '../types';
import {
    isCorporateHqDirectorateRole, isRegionalWorkforceRole,
} from './roleSegregation';

export type EmployeeHiringActor = Partial<Pick<User,
    'id' | 'role' | 'name' | 'email' | 'siteId' | 'country' | 'country_code' |
    'regionCode' | 'region_code' | 'scopeLevel' | 'scope_level'
>>;

export function getEmployeeHiringSites(user: EmployeeHiringActor | null | undefined, sites: Site[]): Site[] {
    const role = user?.role;
    if (!role || role === 'area_operations_manager') return [];

    const activeSites = sites.filter(site => site.status === 'Active');
    if (role === 'group_ceo') return activeSites;

    const home = sites.find(site => site.id === user.siteId);
    const country = home?.country || user.country || user.country_code;
    const countrySites = activeSites.filter(site => country && site.country === country);
    const region = user.regionCode || user.region_code || home?.regionCode || home?.region_code;

    if (role === 'store_manager' || role === 'assistant_store_manager') {
        return activeSites.filter(site => site.id === home?.id && site.type === 'Store');
    }
    if (isRegionalWorkforceRole(role) || (['vendor_relations_manager', 'cs_manager'].includes(role) && region)) {
        return countrySites.filter(site =>
            region && (site.regionCode || site.region_code)?.toLowerCase() === region.toLowerCase()
        );
    }
    if (isCorporateHqDirectorateRole(role) || (
        role === 'hr_generalist' && home?.code === `${country}-HQ` && home.type === 'Administration'
        && (user.scopeLevel || user.scope_level) !== 'REGIONAL'
    )) {
        return countrySites;
    }

    return activeSites.filter(site => site.id === home?.id);
}
