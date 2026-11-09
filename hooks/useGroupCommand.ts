import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useStore } from '../contexts/CentralStore';
import { getRegisteredCountries } from '../utils/localization';
import { regionsService } from '../services/regions.service';
import { territoryOverviewService } from '../services/territory-overview.service';
export function useGroupCommand() {
    const { user } = useStore();
    const client = useQueryClient();
    const enabled = user?.role === 'group_ceo';
    const countries = getRegisteredCountries();
    const queries = useQueries({ queries: countries.map(country => ({
        queryKey: ['group-country-summary', user?.id, country.code], enabled, staleTime: 60_000, retry: false,
        queryFn: async () => {
            const regions =  (await regionsService.getRegions(country.code)).filter(region => region.country === country.code);
            const rows = (await Promise.all(regions.map(region => client.fetchQuery({ queryKey: ['regional-operating-summary', user?.id, region.code, country.code], queryFn: () => territoryOverviewService.summary(region.code, country.code), staleTime: 60_000 })))).flat();
            return { regions, rows };
        }
    })) });
    return { enabled, countries: countries.map((country, index) => ({ country, query: queries[index] })),
        refresh: () => { queries.forEach(query => { void query.refetch(); }); } };
}
