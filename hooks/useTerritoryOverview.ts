import { isCorporateHqDirectorateRole } from '../utils/roleSegregation';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { getUserRegion } from '../utils/userCountry';
import { isCountryOverviewRole } from '../utils/territoryOverview';
import { canSelectSite } from '../utils/siteSwitching';
import { territoryOverviewService } from '../services/territory-overview.service';
import { regionsService } from '../services/regions.service';
export function useTerritoryOverview(mode?: 'country', enabled = true) {
    const { user } = useStore();
    const { effectiveCountry, countrySites = [], sites: cachedSites, employees, settings } = useData();
    const country = effectiveCountry || settings.country || '';
    const [params] = useSearchParams();
    const countryRole = isCountryOverviewRole(user?.role) || (mode === 'country' && isCorporateHqDirectorateRole(user?.role || ''));
    const directory = useQuery({ queryKey: ['territory-directory', user?.id, country], queryFn: () => territoryOverviewService.sites(country), enabled: Boolean(enabled && user?.id && country), staleTime: 60_000 });
    const regionQuery = useQuery({ queryKey: ['regions', 'overview', user?.id, country], queryFn: () => regionsService.getRegions(country), enabled: Boolean(enabled && user?.id && country), staleTime: 60_000 });
    const homeDirectory = [...(directory.data || []), ...countrySites, ...cachedSites];
    const lockedRegion = getUserRegion(user, homeDirectory, employees);
    const requestedRegion = mode === 'country' ? null : countryRole ? params.get('regionCode') : lockedRegion;
    const regions = (regionQuery.data || []).filter(region => region.country === country && (countryRole || Boolean(lockedRegion)) && (!requestedRegion || region.code === requestedRegion));
    const queries = useQueries({ queries: regions.map(region => ({ queryKey: ['regional-operating-summary', user?.id, region.code, country],
        queryFn: () => territoryOverviewService.summary(region.code, country), enabled: Boolean(enabled && user?.id && directory.isSuccess), staleTime: 60_000, retry: false })) });
    const available = countryRole || Boolean(lockedRegion);
    const allSites = (directory.data || []).filter(site => canSelectSite(user, site, homeDirectory, employees, country));
    const sites = allSites.filter(site => (!requestedRegion || site.region_code === requestedRegion) && (countryRole || site.region_code === lockedRegion));
    const requestedSite = mode === 'country' ? null : params.get('siteId');
    const inspection = requestedSite ? allSites.find(site => site.id === requestedSite) : undefined;
    const rows = queries.flatMap(query => query.data || []);
    const empty = regionQuery.isSuccess && !regions.length;
    const complete = available && directory.isSuccess && regionQuery.isSuccess && queries.every(query => query.isSuccess);
    const error = (!available && directory.isSuccess) || directory.isError || regionQuery.isError || queries.some(query => query.isError)
        || Boolean(requestedRegion && regionQuery.isSuccess && !regions.length) || Boolean(requestedSite && directory.isSuccess && !inspection);
    const regionalSummaries = regions.map((region, index) => ({ region, rows: queries[index]?.data || [] }));
    return { regionalSummaries, empty, user, country, countryRole, requestedRegion, regions, sites, requestedSite, inspection, rows, complete, error,
        refresh: () => { void directory.refetch(); void regionQuery.refetch(); queries.forEach(query => { void query.refetch(); }); } };
}
