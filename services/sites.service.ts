import { supabase } from '../lib/supabase';
import type { Site } from '../types';
import type { Country } from '../utils/localization';
import { getEffectiveCountry, getCountryProfile } from '../utils/localization';
import { getCountryAdminDefaults } from '../utils/countryAdmin';
import { generateNextSiteCode, formatDisplaySiteId, isPlaceSpecificCode, generatePlaceSpecificSiteCode } from '../utils/siteIdGenerator';
import { logger } from '../utils/logger';

const SITE_COLUMNS = 'id, name, code, type, address, status, manager, capacity, terminal_count, created_at, updated_at, tax_jurisdiction_id, warehouse_bonus_enabled, bonus_enabled, fulfillment_strategy, is_fulfillment_node, barcode_prefix, site_number, replenishment_source_id, region, logistics_zone_id, country, currency, region_code, area_manager_id, warehouse_manager_id, custody_latitude, custody_longitude, custody_geofence_tolerance_m';

interface RawSiteRow extends Record<string, unknown> {
    id: string;
    name: string;
    code?: string | null;
    type: Site['type'];
    address?: string | null;
    status?: Site['status'] | null;
    country?: Country | null;
    currency?: string | null;
    logistics_zone_id?: string | null;
    terminal_count?: number | null;
    bonus_enabled?: boolean | null;
    warehouse_bonus_enabled?: boolean | null;
    zone_count?: number | null;
    aisle_count?: number | null;
    bin_count?: number | null;
    tax_jurisdiction_id?: string | null;
    fulfillment_strategy?: Site['fulfillmentStrategy'] | null;
    is_fulfillment_node?: boolean | null;
    site_number?: number | null;
    barcode_prefix?: string | null;
    region_code?: string | null;
    area_manager_id?: string | null;
    warehouse_manager_id?: string | null;
    replenishment_source_id?: string | null;
}

// Helper: fetch all replenishment source IDs for a list of site IDs
async function fetchReplenishmentSourceIds(siteIds: string[]): Promise<Record<string, string[]>> {
    if (!siteIds.length) return {};
    const { data, error } = await supabase
        .from('site_replenishment_sources')
        .select('site_id, source_site_id')
        .in('site_id', siteIds)
        .limit(500);
    if (error) throw error;
    if (!data) return {};
    const map: Record<string, string[]> = {};
    for (const row of data) {
        if (!map[row.site_id]) map[row.site_id] = [];
        map[row.site_id].push(row.source_site_id);
    }
    return map;
}

function mapSiteRow(s: RawSiteRow, replenishmentSourceIds: string[]): Site {
    const ids = replenishmentSourceIds ?? [];
    const country = s.country || getEffectiveCountry({ country: s.country ?? undefined, currency: s.currency ?? undefined });
    const profile = getCountryProfile(country);
    const currency = s.currency || profile.currency;
    return {
        ...(s as unknown as Site),
        country,
        currency,
        logisticsZoneId: s.logistics_zone_id ?? undefined,
        terminalCount: s.terminal_count ?? undefined,
        bonusEnabled: s.bonus_enabled ?? undefined,
        warehouseBonusEnabled: s.warehouse_bonus_enabled ?? undefined,
        zoneCount: s.zone_count ?? undefined,
        aisleCount: s.aisle_count ?? undefined,
        binCount: s.bin_count ?? undefined,
        taxJurisdictionId: s.tax_jurisdiction_id ?? undefined,
        fulfillmentStrategy: s.fulfillment_strategy ?? undefined,
        isFulfillmentNode: s.is_fulfillment_node ?? undefined,
        code: (s.code && isPlaceSpecificCode(s.code))
            ? s.code
            : formatDisplaySiteId({ ...s, country, currency } as unknown as Site) || s.code || s.id.substring(0, 8).toUpperCase(),
        siteNumber: s.site_number ?? undefined,
        barcodePrefix: s.barcode_prefix ?? undefined,
        regionCode: s.region_code ?? undefined,
        region_code: s.region_code ?? undefined,
        areaManagerId: s.area_manager_id ?? null,
        warehouseManagerId: s.warehouse_manager_id ?? null,
        // Legacy single-source field kept for backward compatibility
        replenishmentSourceId: ids[0] ?? s.replenishment_source_id ?? undefined,
        // New many-to-many field
        replenishmentSourceIds: ids.length > 0 ? ids : (s.replenishment_source_id ? [s.replenishment_source_id] : []),
    };
}

export const sitesService = {
    async getWarehouseManagerCandidates(siteId: string) {
        if (!siteId) return [];
        const { data, error } = await supabase.from('employees')
            .select('id, name').eq('site_id', siteId)
            .eq('role', 'warehouse_manager').eq('status', 'Active').limit(25);
        if (error) throw error;
        return data ?? [];
    },
    async getAreaManagerCandidates(regionCode: string) {
        if (!regionCode) return [];
        const { data, error } = await supabase
            .from('employees')
            .select('id, name, site_id, region_code, status')
            .eq('role', 'area_operations_manager')
            .eq('region_code', regionCode)
            .eq('status', 'Active')
            .limit(100);
        if (error) throw error;
        return data ?? [];
    },
    async getAll() {
        const { data, error } = await supabase
            .from('sites')
            .select(SITE_COLUMNS)
            .neq('type', 'Dark Store')
            .neq('type', 'Online Store')
            .order('created_at', { ascending: false })
            .limit(250);

        if (error) throw error;

        const rows = (data || []) as RawSiteRow[];
        const siteIds = rows.map((s) => s.id);
        const sourcesMap = await fetchReplenishmentSourceIds(siteIds);

        return rows.map((s) => mapSiteRow(s, sourcesMap[s.id] ?? []));
    },

    async getProfileWorkplace(id: string): Promise<Site | null> {
        const { data, error } = await supabase.from('sites')
            .select('id,name,code,type,status,address,country,currency').eq('id', id).maybeSingle();
        if (error) throw error;
        return data as Site | null;
    },

    async getById(id: string) {
        const { data, error } = await supabase
            .from('sites')
            .select(SITE_COLUMNS)
            .eq('id', id)
            .single();

        if (error) throw error;
        const row = data as RawSiteRow;
        if (row.type === 'Dark Store' || row.type === 'Online Store') {
            throw new Error('This legacy online store site is retired. Use a warehouse or distribution center.');
        }

        const sourcesMap = await fetchReplenishmentSourceIds([id]);
        return mapSiteRow(row, sourcesMap[id] ?? []);
    },

    async create(site: Omit<Site, 'id' | 'created_at' | 'updated_at'>) {
        if (!['Administration', 'Administrative', 'Central Operations', 'Warehouse', 'Store', 'Distribution Center', 'HQ', 'Headquarters'].includes(site.type)) {
            throw new Error('Choose an administration, warehouse, distribution center, or retail store site.');
        }
        const siteCountry = site.country || getEffectiveCountry({ country: site.country, currency: site.currency });
        const siteCurrency = site.currency || getCountryProfile(siteCountry).currency;
        const countryCode = (siteCountry || 'ET').toUpperCase();

        const { data: allSites } = await supabase
            .from('sites')
            .select('code, site_number, country')
            .limit(250);

        if (site.type !== 'Administration' && !(site.region_code || site.regionCode)) {
            throw new Error('Operational region is mandatory. Every location must belong to a region.');
        }

        let nextSiteNum = 1;
        if (allSites && allSites.length > 0) {
            const maxId = allSites.reduce((max, s: { site_number?: number | null }) => {
                const siteNum = typeof s.site_number === 'number' ? s.site_number : 0;
                return Math.max(max, siteNum);
            }, 0);
            nextSiteNum = maxId + 1;
        }

        // Generate clean operational site ID: [COUNTRY]-[ZONE]-[TYPE]-[UNIQUE_NUMBER]
        const placeSpecificCode = generatePlaceSpecificSiteCode({
            country: countryCode,
            regionCode: site.region_code || site.regionCode,
            type: site.type,
            name: site.name,
            siteNumber: nextSiteNum,
            existingSites: allSites || []
        });
        const resolvedCode = site.code && site.code !== 'GENERATED_BY_DB' ? site.code : placeSpecificCode;

        // Resolve legacy single-source field from new multi-source array
        const sourceIds: string[] = site.replenishmentSourceIds ?? (site.replenishmentSourceId ? [site.replenishmentSourceId] : []);

        const dbSite: Record<string, unknown> = {
            name: site.name,
            code: resolvedCode,
            type: site.type,
            address: site.address,
            status: site.status,
            area_manager_id: site.type === 'Store' ? site.areaManagerId ?? null : null,
            warehouse_manager_id: site.type === 'Warehouse' || site.type === 'Distribution Center'
                ? site.warehouseManagerId ?? null : null,
            capacity: site.capacity,
            terminal_count: site.terminalCount,
            bonus_enabled: site.bonusEnabled,
            warehouse_bonus_enabled: site.warehouseBonusEnabled,
            fulfillment_strategy: site.fulfillmentStrategy || 'NEAREST',
            is_fulfillment_node: site.isFulfillmentNode !== undefined ? site.isFulfillmentNode : true,
            // Keep legacy field in sync with first source
            replenishment_source_id: sourceIds[0] ?? null,
            logistics_zone_id: site.logisticsZoneId ?? null,
            region_code: site.region_code || site.regionCode || null,
            country: siteCountry,
            currency: siteCurrency
        };

        const { data, error } = await supabase.rpc('save_site_configuration', {
            p_site_id: null, p_changes: dbSite, p_source_ids: sourceIds
        });
        if (error) throw error;
        return mapSiteRow(data as RawSiteRow, sourceIds);
    },

    async update(id: string, updates: Partial<Site>) {
        if (updates.type !== undefined && !['Administration', 'Administrative', 'Central Operations', 'Warehouse', 'Store', 'Distribution Center', 'HQ', 'Headquarters'].includes(updates.type)) {
            throw new Error('Online sales use a warehouse or distribution center site.');
        }
        // ALLOWLIST approach: only send known DB columns to Supabase.
        // Never spread the full Site object — camelCase-only fields cause 400 errors.
        const dbUpdates: Record<string, unknown> = {};

        // Fields with identical names in TypeScript and the DB:
        const directFields: (keyof Site)[] = [
            'name', 'type', 'address', 'contact', 'status',
            'capacity', 'region',
            'country', 'currency'
        ];
        for (const field of directFields) {
            if (updates[field] !== undefined) dbUpdates[field] = updates[field];
        }

        // Fields requiring camelCase → snake_case mapping:
        const fieldMap: [keyof Site, string][] = [
            ['areaManagerId', 'area_manager_id'],
            ['warehouseManagerId', 'warehouse_manager_id'],
            ['terminalCount', 'terminal_count'],
            ['bonusEnabled', 'bonus_enabled'],
            ['warehouseBonusEnabled', 'warehouse_bonus_enabled'],
            ['taxJurisdictionId', 'tax_jurisdiction_id'],
            ['fulfillmentStrategy', 'fulfillment_strategy'],
            ['isFulfillmentNode', 'is_fulfillment_node'],
            ['logisticsZoneId', 'logistics_zone_id'],
            ['regionCode', 'region_code'],
        ];
        for (const [tsKey, dbKey] of fieldMap) {
            if (updates[tsKey] !== undefined) {
                dbUpdates[dbKey] = (tsKey === 'logisticsZoneId' || tsKey === 'taxJurisdictionId') && updates[tsKey] === ''
                    ? null
                    : updates[tsKey];
            }
        }

        // Compute new source IDs from multi-source array (falling back to single-source)
        const sourceIds: string[] | null =
            updates.replenishmentSourceIds !== undefined
                ? updates.replenishmentSourceIds
                : updates.replenishmentSourceId !== undefined
                    ? (updates.replenishmentSourceId ? [updates.replenishmentSourceId] : [])
                    : null; // null sentinel = don't update

        const shouldUpdateSources = sourceIds !== null;

        // Keep legacy single-source field in sync
        if (shouldUpdateSources) {
            dbUpdates.replenishment_source_id = sourceIds.length > 0 ? sourceIds[0] : null;
        }

        const { data, error } = await supabase.rpc('save_site_configuration', {
            p_site_id: id, p_changes: dbUpdates, p_source_ids: sourceIds
        });
        if (error) throw error;
        const finalSourceIds = shouldUpdateSources
            ? sourceIds
            : (await fetchReplenishmentSourceIds([id]))[id] ?? [];

        return mapSiteRow(data as RawSiteRow, finalSourceIds);
    },

    async ensureCountryAdministrationSite(country: Country): Promise<Site | null> {
        const countryUpper = (country || 'ET').toUpperCase() as Country;
        try {
            const { data, error } = await supabase
                .from('sites')
                .select(SITE_COLUMNS)
                .eq('country', countryUpper)
                .in('type', ['Administration', 'Administrative', 'HQ', 'Headquarters', 'Central Operations'])
                .limit(1);

            if (!error && data && data.length > 0) {
                const row = data[0] as RawSiteRow;
                const sourcesMap = await fetchReplenishmentSourceIds([row.id]);
                return mapSiteRow(row, sourcesMap[row.id] ?? []);
            }

            const defaults = getCountryAdminDefaults(countryUpper);
            return await this.create({
                name: defaults.name,
                code: defaults.code,
                type: defaults.type,
                address: defaults.address,
                status: defaults.status,
                country: defaults.country,
                currency: defaults.currency,
                region: defaults.region,
                isFulfillmentNode: false
            });
        } catch (err) {
            logger.error('sitesService', `Failed to ensure Administration HQ for country ${countryUpper}:`, err);
            return null;
        }
    },

    async delete(_id: string): Promise<never> {
        throw new Error('Facility records are retained. Use a reviewed facility closure.');
    },

    async getAllActiveFulfillmentNodes() {
        const { data, error } = await supabase
            .from('sites')
            .select(SITE_COLUMNS)
            .eq('status', 'Active')
            .or('type.eq.Warehouse,is_fulfillment_node.eq.true')
            .limit(250);

        if (error) throw error;

        const rows = (data || []) as RawSiteRow[];
        const siteIds = rows.map((s) => s.id);
        const sourcesMap = await fetchReplenishmentSourceIds(siteIds);

        return rows.map((s) => mapSiteRow(s, sourcesMap[s.id] ?? []));
    }
};
