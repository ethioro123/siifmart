import { supabase } from '../lib/supabase';
import type { Site } from '../types';
import type { RegionalOperatingSummaryRow } from '../hooks/useRegionalOperatingSummary';
export type TerritorySite = Pick<Site, 'id' | 'code' | 'name' | 'type' | 'country' | 'status' | 'region_code'>;
export const territoryOverviewService = {
    async sites(country: string): Promise<TerritorySite[]> {
        const sites: TerritorySite[] = [];
        for (let offset = 0; offset < 10_000; offset += 100) {
            const { data, error } = await supabase.from('sites').select('id,code,name,type,country,status,region_code')
                .eq('country', country).order('id').range(offset, offset + 99);
            if (error) throw error;
            sites.push(...(data || []));
            if (!data || data.length < 100) return sites;
        }
        throw new Error('Facility directory exceeds the overview limit.');
    },
    async summary(region: string, country: string): Promise<RegionalOperatingSummaryRow[]> {
        const { data, error } = await supabase.rpc('get_regional_operating_summary', { p_region_code: region, p_country_code: country });
        if (error) throw error;
        return (data || []).map((row: RegionalOperatingSummaryRow) => Object.fromEntries(Object.entries(row)
            .map(([key, value]) => [key, key === 'site_id' ? value : Number(value)])) as unknown as RegionalOperatingSummaryRow);
    }
};
