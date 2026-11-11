import React from 'react';
import {
    Thermometer, Shield, Box, Settings2, Trash2,
    Lock, ShieldAlert
} from 'lucide-react';
import { WarehouseZone, Product } from '../../../types';

export interface ZoneWithProducts extends WarehouseZone {
    assignedProducts: Product[];
}

interface ZoneCardProps {
    zone: ZoneWithProducts;
    userRole?: string;
    onConfigure: (zone: ZoneWithProducts) => void;
    onDelete: (zone: ZoneWithProducts) => void;
}

export const ZoneCard: React.FC<ZoneCardProps> = ({
    zone,
    userRole,
    onConfigure,
    onDelete
}) => {
    const usagePercent = zone.capacity > 0 ? (zone.occupied / zone.capacity) * 100 : 0;
    let progressColorClass = "bg-[var(--theme-status-success)]";
    if (usagePercent > 90) progressColorClass = "bg-[var(--theme-status-danger)]";
    else if (usagePercent > 70) progressColorClass = "bg-[var(--theme-status-warning)]";

    const isLockedState = zone.isLocked;

    return (
        <div
            className={`p-3.5 sm:p-6 relative overflow-hidden group border transition-all duration-200 rounded-2xl shadow-2xs ${
                isLockedState
                    ? 'border-[var(--theme-status-danger-border)] bg-[var(--theme-status-danger-bg)] hover:border-[var(--theme-status-danger-border)]'
                    : 'bg-[var(--theme-bg-card)] border-[var(--theme-border)] hover:border-[var(--theme-border-strong)]'
            }`}
        >
            <div className="flex justify-between items-start mb-5 relative z-10">
                <div className="flex items-start gap-3.5 text-left">
                    <div className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${
                        isLockedState
                            ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]'
                            : zone.type === 'Cold'
                                ? 'bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] border-[var(--theme-status-info-border)]'
                                : zone.type === 'Secure'
                                    ? 'bg-[var(--chart-series-4)]/15 text-[var(--chart-series-4)] border-[var(--chart-series-4)]/30'
                                    : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] border-[var(--theme-border)]'
                    }`}>
                        {isLockedState ? <Lock size={20} /> : zone.type === 'Cold' ? <Thermometer size={20} /> : zone.type === 'Secure' ? <Shield size={20} /> : <Box size={20} />}
                    </div>
                    <div>
                        <h3 className="font-semibold text-[var(--theme-text-primary)] text-base flex items-center gap-1.5">
                            {zone.name}
                            {isLockedState && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--theme-status-danger)] text-[var(--theme-primary-text)]">
                                    Locked
                                </span>
                            )}
                        </h3>
                        {zone.specialization && <p className="text-sm text-[var(--theme-text-secondary)] break-words">{zone.specialization}</p>}
                        <p className="text-xs text-[var(--theme-text-secondary)] font-normal mt-0.5">
                            {zone.type} storage • Type: {zone.zoneType || 'STANDARD'}
                        </p>
                    </div>
                </div>
                <div className="text-right">
                    <span className={`text-xl font-semibold font-mono tabular-nums ${usagePercent > 90 ? 'text-[var(--theme-status-danger-text)]' : 'text-[var(--theme-text-primary)]'}`}>
                        {usagePercent.toFixed(1)}%
                    </span>
                    <p className="text-xs text-[var(--theme-text-muted)] font-normal mt-0.5">Space utilized</p>
                </div>
            </div>

            {/* Rules and Restrictions Badges */}
            <div className="flex flex-wrap gap-1.5 mb-4 relative z-10 text-left">
                {zone.pickingPriority !== undefined && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)]">
                        Priority {zone.pickingPriority}
                    </span>
                )}
                {zone.allowPicking !== false && zone.allowPutaway !== false && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] border border-[var(--theme-status-info-border)]">
                        Picking & Putaway
                    </span>
                )}
                {zone.allowPicking === false && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)]">
                        No Picking
                    </span>
                )}
                {zone.allowPutaway === false && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border border-[var(--theme-status-warning-border)]">
                        No Putaway
                    </span>
                )}
                {zone.assignedProducts.length > 0 && (
                    <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border border-[var(--theme-status-success-border)]">
                        {zone.assignedProducts.length} Products
                    </span>
                )}
            </div>

            {/* Capacity Bar */}
            <div className="space-y-1.5 relative z-10 text-left">
                <div className="w-full bg-[var(--theme-bg-subtle)] h-2 rounded-full overflow-hidden border border-[var(--theme-border)] relative">
                    <div
                        className={`h-full transition-all duration-500 rounded-full ${progressColorClass}`}
                        ref={(el) => { if (el) el.style.width = `${Math.min(100, usagePercent)}%`; }}
                    />
                </div>
                <div className="flex justify-between text-[11px] text-[var(--theme-text-secondary)] font-mono tabular-nums font-medium">
                    <span>Occupied: {zone.occupied.toLocaleString()} items</span>
                    <span>Capacity: {zone.capacity.toLocaleString()} items</span>
                </div>
            </div>

            {/* Temperature Gauge if applicable */}
            {zone.temperature && (
                <div className="mt-3 flex items-center gap-1.5 text-[var(--theme-status-info-text)] text-xs font-medium bg-[var(--theme-status-info-bg)] px-2.5 py-1.5 rounded-lg border border-[var(--theme-status-info-border)] w-fit relative z-10">
                    <Thermometer size={14} />
                    <span>Target temp: {zone.temperature}</span>
                </div>
            )}

            {/* Assigned Inventory Products */}
            {zone.assignedProducts.length > 0 && (
                <div className="mt-3.5 pt-3 border-t border-[var(--theme-border)] relative z-10 text-left">
                    <div className="flex items-center justify-between text-xs font-medium text-[var(--theme-text-secondary)] mb-2">
                        <span>Assigned inventory</span>
                        <span className="font-mono text-xs text-[var(--theme-text-secondary)]">{zone.assignedProducts.length} items</span>
                    </div>
                    <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                        {zone.assignedProducts.slice(0, 3).map((p: any) => (
                            <div key={p.id} className="flex items-center justify-between p-2 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-xs">
                                <div className="min-w-0 pr-2">
                                    <p className="font-medium text-[var(--theme-text-primary)] truncate text-xs">{p.name}</p>
                                    <p className="text-[11px] text-[var(--theme-text-secondary)] font-mono">{p.sku} • {p.location || 'Bin Awaiting'}</p>
                                </div>
                                <span className="font-mono text-xs font-semibold text-[var(--theme-text-primary)] shrink-0">
                                    {Math.round(p.stock || 0)} units
                                </span>
                            </div>
                        ))}
                        {zone.assignedProducts.length > 3 && (
                            <p className="text-[11px] text-[var(--theme-text-muted)] text-center pt-1 font-normal">
                                +{zone.assignedProducts.length - 3} additional products in this zone
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* Lock Reason Display */}
            {isLockedState && zone.lockReason && (
                <div className="mt-3 p-3 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)] text-xs rounded-xl flex items-start gap-2 relative z-10 text-left">
                    <ShieldAlert size={14} className="flex-shrink-0 mt-0.5" />
                    <div>
                        <p className="font-medium text-xs">Lock reason</p>
                        <p className="mt-0.5 leading-relaxed font-normal">{zone.lockReason}</p>
                        <p className="mt-1 text-[11px] opacity-80">Locked by {zone.lockedBy} at {new Date(zone.lockedAt || '').toLocaleDateString()}</p>
                    </div>
                </div>
            )}

            {/* Actions Footer */}
            {[
                'group_ceo', 'country_managing_director', 'country_operations_director',
                'regional_operations_manager', 'area_operations_manager',
                'regional_supply_chain_manager', 'warehouse_manager', 'store_manager',
                'assistant_store_manager', 'shift_supervisor', 'inventory_manager',
                'inventory_controller', 'inventory_specialist', 'dispatch_supervisor'
            ].includes(userRole || '') && (
                <div className="mt-4 sm:mt-5 pt-3.5 sm:pt-4 border-t border-[var(--theme-border)] flex items-center justify-between gap-2 relative z-10 opacity-100 md:opacity-70 md:group-hover:opacity-100 transition-opacity">
                    <button
                        type="button"
                        onClick={() => onConfigure(zone)}
                        className="min-h-11 px-3.5 py-2 text-[var(--theme-text-primary)] bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] rounded-xl border border-[var(--theme-border)] shadow-2xs transition-all flex items-center gap-1.5 text-xs font-medium cursor-pointer active:scale-[0.98] touch-manipulation"
                    >
                        <Settings2 size={14} /> Configure
                    </button>
                    <button
                        type="button"
                        onClick={() => onDelete(zone)}
                        disabled={zone.assignedProducts.length > 0}
                        className={`min-h-11 px-3.5 py-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-medium cursor-pointer active:scale-[0.98] touch-manipulation shadow-2xs ${
                            zone.assignedProducts.length > 0
                                ? 'text-[var(--theme-text-muted)] bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] cursor-not-allowed opacity-40'
                                : 'text-[var(--theme-status-danger-text)] bg-[var(--theme-status-danger-bg)] hover:bg-[var(--theme-status-danger-bg)]/80 border border-[var(--theme-status-danger-border)]'
                        }`}
                        title={zone.assignedProducts.length > 0 ? "Cannot delete zone containing products" : "Delete Zone"}
                    >
                        <Trash2 size={14} /> Delete
                    </button>
                </div>
            )}
        </div>
    );
};
export default ZoneCard;
