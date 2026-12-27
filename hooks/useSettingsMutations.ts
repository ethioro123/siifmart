import { useCallback, useState } from 'react';
import type { FulfillmentStrategy, LogisticsZone, WarehouseZone } from '../types';
import { logisticsZonesService, sitesService, warehouseZonesService } from '../services/supabase.service';
import { categoryZonesService, type CategoryZoneMapping } from '../services/category-zones.service';
import type { Country } from '../utils/localization';
import { logger } from '../utils/logger';

export function useLogisticsZoneMutations(activeCountry: Country) {
    const [logisticsZones, setLogisticsZones] = useState<LogisticsZone[]>([]);
    const [isLoadingZones, setIsLoadingZones] = useState(false);

    const fetchZones = useCallback(async () => {
        setIsLoadingZones(true);
        try {
            const data = await logisticsZonesService.getAll(activeCountry);
            setLogisticsZones(data);
        } catch (error) {
            logger.error('useLogisticsZoneMutations', 'Failed to load logistics zones:', error);
        } finally {
            setIsLoadingZones(false);
        }
    }, [activeCountry]);

    const saveZone = useCallback(
        async (input: { id?: string; name: string; description: string }) => {
            if (input.id) {
                return logisticsZonesService.update(input.id, {
                    name: input.name,
                    description: input.description,
                });
            }
            return logisticsZonesService.create({
                name: input.name,
                description: input.description,
                country: activeCountry,
            });
        },
        [activeCountry]
    );

    const deleteZone = useCallback(async (id: string) => {
        await logisticsZonesService.delete(id);
    }, []);

    return {
        logisticsZones,
        isLoadingZones,
        fetchZones,
        saveZone,
        deleteZone,
    };
}

export function useWmsPickControlMutations() {
    const loadSiteZones = useCallback(async (siteId: string): Promise<WarehouseZone[]> => {
        if (!siteId) return [];
        const zones = await warehouseZonesService.getAll(siteId);
        return zones as WarehouseZone[];
    }, []);

    const updateFulfillmentStrategy = useCallback(
        async (siteId: string, fulfillmentStrategy: FulfillmentStrategy) => {
            await sitesService.update(siteId, { fulfillmentStrategy });
        },
        []
    );

    const updateFulfillmentNodeStatus = useCallback(
        async (siteId: string, isFulfillmentNode: boolean) => {
            await sitesService.update(siteId, { isFulfillmentNode });
        },
        []
    );

    const updateZonePriority = useCallback(async (zoneId: string, pickingPriority: number) => {
        await warehouseZonesService.update(zoneId, { pickingPriority });
    }, []);

    return {
        loadSiteZones,
        updateFulfillmentStrategy,
        updateFulfillmentNodeStatus,
        updateZonePriority,
    };
}

export function useSmartRoutingMutations() {
    const loadRoutingConfig = useCallback(async (siteId: string): Promise<{
        mappings: CategoryZoneMapping[];
        zones: WarehouseZone[];
    }> => {
        if (!siteId) return { mappings: [], zones: [] };
        const [mappings, zones] = await Promise.all([
            categoryZonesService.getMappings(siteId),
            warehouseZonesService.getAll(siteId),
        ]);
        return { mappings, zones: zones as WarehouseZone[] };
    }, []);

    const saveMapping = useCallback(async (siteId: string, category: string, defaultZone: string) => {
        return categoryZonesService.setMapping(siteId, category, defaultZone);
    }, []);

    const removeMapping = useCallback(async (siteId: string, category: string) => {
        await categoryZonesService.removeMapping(siteId, category);
    }, []);

    return {
        loadRoutingConfig,
        saveMapping,
        removeMapping,
    };
}
