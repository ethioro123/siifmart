import { useWarehouseZoneMutations } from '../../hooks/useWarehouseZoneMutations';
import React, { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { useStore } from '../../contexts/CentralStore';
import { useLanguage } from '../../contexts/LanguageContext';
import { warehouseZonesService } from '../../services/supabase.service';
import { WarehouseZone, Product } from '../../types';

// --- Subcomponents ---
import { ZoneHeader } from './components/ZoneHeader';
import { ZoneStats } from './components/ZoneStats';
import { ZoneCard } from './components/ZoneCard';
import { ZoneCreateModal } from './components/ZoneCreateModal';
import { ZoneEditModal } from './components/ZoneEditModal';
import { logger } from '../../utils/logger';

interface ZoneWithProducts extends WarehouseZone {
    assignedProducts: Product[];
}

export const InventoryZones: React.FC = () => {
    const { t } = useLanguage();
    const queryClient = useQueryClient();
    const { activeSite, allProducts } = useData();
    const { createZone, updateZone } = useWarehouseZoneMutations(activeSite?.id);
    const { user, showToast } = useStore();

    // Local States
    const [zones, setZones] = useState<ZoneWithProducts[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [selectedZone, setSelectedZone] = useState<ZoneWithProducts | null>(null);

    // Fetch and enrich zones
    const fetchZones = async () => {
        if (!activeSite?.id) return;
        setIsLoading(true);
        try {
            const dbZones = await warehouseZonesService.getAll(activeSite.id);

            // Map products to zones with robust dual-matching (zone_id or location prefix)
            const enriched = dbZones.map((z: WarehouseZone) => {
                const zoneLetterMatch = z.name.trim().toUpperCase().match(/^(?:ZONE\s+)?([A-Z])(?:$|[\s-])/)?.[1];
                const assigned = allProducts.filter(p => {
                    const matchesSite = (p.siteId === activeSite.id || p.site_id === activeSite.id);
                    if (!matchesSite) return false;
                    if (p.zoneId === z.id || p.zone_id === z.id) return true;
                    if (zoneLetterMatch && p.location && typeof p.location === 'string') {
                        return p.location.trim().toUpperCase().startsWith(`${zoneLetterMatch}-`);
                    }
                    return false;
                });

                // Calculate actual occupied space if product stock exists
                const totalStock = assigned.reduce((sum, p) => sum + (p.stock || 0), 0);

                return {
                    ...z,
                    occupied: totalStock > 0 ? totalStock : z.occupied || 0,
                    assignedProducts: assigned
                };
            });
            setZones(enriched);
        } catch (err) {
            logger.error('InventoryZones', 'caught error', err as Error);
            showToast('Failed to load zones', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchZones();
    }, [activeSite?.id, allProducts]);

    // Handle Initialization of default zones
    const handleInitializeDefaults = async () => {
        if (!activeSite?.id) return;
        setIsLoading(true);
        try {
            const defaults = warehouseZonesService.getStandardDefaultZones(activeSite.id);
            for (const z of defaults) {
                await createZone(z);
            }

            showToast(`Initialized default zones A–J for ${activeSite.name}`, 'success');
            queryClient.invalidateQueries({ queryKey: ['zones'] });
            await fetchZones();
        } catch (err) {
            logger.error('InventoryZones', 'caught error', err as Error);
            showToast('Failed to initialize default zones', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    // Create Zone Submit
    const handleCreateZoneSubmit = async (data: {
        name: string;
        acceptedCategories: string[];
        aisleCategories: Record<string, string[]>;
        specialization: string;
        aisleSpecializations: Record<string, string>;
        type: 'Dry' | 'Cold' | 'Secure';
        zoneType: string;
        capacity: number;
        temperature?: string;
        pickingPriority: number;
        allowPicking: boolean;
        allowPutaway: boolean;
    }) => {
        if (!activeSite?.id) return;
        setIsLoading(true);
        try {
            await createZone({
                ...data,
                siteId: activeSite.id,
                status: 'Active',
                occupied: 0
            });
            showToast('Zone created successfully', 'success');
            setIsCreateOpen(false);
            await fetchZones();
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to create zone', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    // Edit Zone Submit
    const handleUpdateZoneSubmit = async (id: string, data: {
        name: string;
        acceptedCategories: string[];
        aisleCategories: Record<string, string[]>;
        specialization: string;
        aisleSpecializations: Record<string, string>;
        type: 'Dry' | 'Cold' | 'Secure';
        zoneType: string;
        capacity: number;
        temperature?: string;
        pickingPriority: number;
        allowPicking: boolean;
        allowPutaway: boolean;
        isLocked: boolean;
        lockReason?: string;
    }) => {
        setIsLoading(true);
        try {
            await updateZone({ id, updates: {
                ...data,
                lockedAt: data.isLocked ? new Date().toISOString() : undefined,
                lockedBy: data.isLocked ? user?.name || 'Admin' : undefined
            } });
            showToast('Zone updated successfully', 'success');
            setIsEditOpen(false);
            setSelectedZone(null);
            await fetchZones();
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to update zone', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    // Delete Zone
    const handleDeleteZone = async (zone: ZoneWithProducts) => {
        if (zone.assignedProducts.length > 0) {
            showToast(`Cannot delete Zone. There are still ${zone.assignedProducts.length} products assigned here.`, 'error');
            return;
        }
        const confirm = window.confirm(`Are you sure you want to delete "${zone.name}" permanently?`);
        if (!confirm) return;

        setIsLoading(true);
        try {
            await warehouseZonesService.delete(zone.id);
            showToast('Zone deleted successfully', 'success');
            await fetchZones();
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to delete zone', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const totalCapacity = useMemo(() => zones.reduce((sum, z) => sum + (z.capacity || 0), 0), [zones]);
    const totalOccupied = useMemo(() => zones.reduce((sum, z) => sum + (z.occupied || 0), 0), [zones]);
    const totalUtilization = useMemo(() => totalCapacity > 0 ? (totalOccupied / totalCapacity) * 100 : 0, [totalCapacity, totalOccupied]);

    return (
        <div className="space-y-6 animate-in fade-in">
            {/* Header Control Bar */}
            <ZoneHeader
                activeSite={activeSite}
                zonesCount={zones.length}
                isLoading={isLoading}
                onInitializeDefaults={handleInitializeDefaults}
                onCreateOpen={() => setIsCreateOpen(true)}
                userRole={user?.role}
            />

            {/* Capacity Statistics Dashboard */}
            {zones.length > 0 && (
                <ZoneStats
                    zonesCount={zones.length}
                    totalCapacity={totalCapacity}
                    totalOccupied={totalOccupied}
                    totalUtilization={totalUtilization}
                />
            )}

            {/* Zones Grid List */}
            {isLoading && zones.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-center bg-[var(--theme-bg-card)] rounded-2xl border border-[var(--theme-border)] shadow-2xs">
                    <div className="w-10 h-10 rounded-xl bg-[var(--theme-status-info-bg)] border border-[var(--theme-status-info-border)] flex items-center justify-center text-[var(--theme-status-info-text)] mb-3">
                        <RefreshCw className="animate-spin" size={18} />
                    </div>
                    <p className="text-[13px] text-[var(--theme-text-secondary)] font-medium">Loading storage zones...</p>
                </div>
            ) : zones.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 sm:p-16 text-center bg-[var(--theme-bg-card)] rounded-2xl border border-[var(--theme-border)] shadow-2xs space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] flex items-center justify-center text-[var(--theme-status-warning-text)]">
                        <AlertCircle size={22} />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] tracking-tight">No zones configured</h3>
                        <p className="text-[13px] text-[var(--theme-text-secondary)] mt-1 max-w-md mx-auto leading-relaxed">
                            There are currently no storage zones defined for {activeSite?.name || 'this facility'}. Initialize standard zones or define a custom layout.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                        <button
                            type="button"
                            onClick={handleInitializeDefaults}
                            disabled={isLoading}
                            className="min-h-11 sm:h-9 px-4 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-2xs disabled:opacity-50 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] hover:bg-[var(--theme-primary-hover)] active:bg-[var(--theme-primary-active)] transition-all touch-manipulation"
                        >
                            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
                            <span>Initialize default zones</span>
                        </button>
                        {['group_ceo', 'country_managing_director', 'warehouse_manager', 'store_manager', 'country_operations_director', 'regional_operations_manager'].includes(user?.role || '') && (
                            <button
                                type="button"
                                onClick={() => setIsCreateOpen(true)}
                                className="min-h-11 sm:h-9 px-4 bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-primary)] border border-[var(--theme-border)] rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 shadow-2xs transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
                            >
                                <span>Add custom zone</span>
                            </button>
                        )}
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {zones.map((zone) => (
                        <ZoneCard
                            key={zone.id}
                            zone={zone}
                            userRole={user?.role}
                            onConfigure={(z) => {
                                setSelectedZone(z);
                                setIsEditOpen(true);
                            }}
                            onDelete={handleDeleteZone}
                        />
                    ))}
                </div>
            )}

            {/* Create dialog popup */}
            <ZoneCreateModal
                maxAisles={activeSite?.aisleCount || 20}
                isOpen={isCreateOpen}
                onClose={() => setIsCreateOpen(false)}
                onSubmit={handleCreateZoneSubmit}
                isLoading={isLoading}
            />

            {/* Edit dialog popup */}
            <ZoneEditModal
                maxAisles={activeSite?.aisleCount || 20}
                isOpen={isEditOpen}
                onClose={() => {
                    setIsEditOpen(false);
                    setSelectedZone(null);
                }}
                zone={selectedZone}
                onSubmit={handleUpdateZoneSubmit}
                isLoading={isLoading}
            />
        </div>
    );
};
export default InventoryZones;
