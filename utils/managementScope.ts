import { isSiteManagementRole } from './siteManagement';
import type { Site, User } from '../types';
import { isCountryOverviewRole } from './territoryOverview';
import { getUserRegion } from './userCountry';
export const isCountryManagementViewer = (role?: string) => role === 'group_ceo' || isCountryOverviewRole(role);
export function managementScope(user: User | null, country: string, sites: Site[], explicitRegion = 'All', activeRegion?: string | null) {
    if (isSiteManagementRole(user?.role)) return { countryWide: false, region: undefined, sites: sites.filter(site => site.country === country && Boolean(user?.siteId) && (site.id === user?.siteId || site.code === user?.siteId)) };
    const countryWide = isCountryManagementViewer(user?.role);
    const region = countryWide ? (explicitRegion === 'All' ? undefined : explicitRegion)
        : getUserRegion(user, sites) || activeRegion || undefined;
    return { countryWide, region, sites: sites.filter(site => site.country === country && (!region || (site.regionCode || site.region_code) === region)) };
}
