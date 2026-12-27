import { supabase } from '../lib/supabase';
import { logger } from '../utils/logger';

export interface CategoryZoneMapping {
    id: string;
    siteId: string;
    category: string;
    defaultZone: string;
    createdAt?: string;
    updatedAt?: string;
}

interface CategoryZoneRow {
    id: string;
    site_id: string;
    category: string;
    default_zone: string;
    created_at?: string;
    updated_at?: string;
}

const CATEGORY_ZONE_COLUMNS = 'id,site_id,category,default_zone,created_at,updated_at';

export const categoryZonesService = {
    async getMappings(siteId: string): Promise<CategoryZoneMapping[]> {
        const { data, error } = await supabase
            .from('category_zones')
            .select(CATEGORY_ZONE_COLUMNS)
            .eq('site_id', siteId)
            .limit(200);

        if (error) {
            logger.error('categoryZonesService', 'Failed to load category zone mappings', error);
            throw error;
        }

        return ((data || []) as CategoryZoneRow[]).map(d => ({
            id: d.id,
            siteId: d.site_id,
            category: d.category,
            defaultZone: d.default_zone,
            createdAt: d.created_at,
            updatedAt: d.updated_at
        }));
    },

    async setMapping(siteId: string, category: string, defaultZone: string): Promise<CategoryZoneMapping> {
        const { data, error } = await supabase
            .from('category_zones')
            .upsert(
                { site_id: siteId, category, default_zone: defaultZone, updated_at: new Date().toISOString() },
                { onConflict: 'site_id, category' }
            )
            .select(CATEGORY_ZONE_COLUMNS)
            .single();

        if (error) {
            logger.error('categoryZonesService', 'Failed to set category zone mapping:', error);
            throw error;
        }

        return {
            id: data.id,
            siteId: data.site_id,
            category: data.category,
            defaultZone: data.default_zone,
            createdAt: data.created_at,
            updatedAt: data.updated_at
        };
    },
    
    async removeMapping(siteId: string, category: string): Promise<void> {
        const { error } = await supabase
            .from('category_zones')
            .delete()
            .eq('site_id', siteId)
            .eq('category', category);
            
        if (error) {
             logger.error('categoryZonesService', 'Failed to remove category zone mapping:', error);
             throw error;
        }
    }
};
