import React from 'react';
import { Plus, RefreshCw, Layers } from 'lucide-react';
import { Site } from '../../../types';

interface ZoneHeaderProps {
    activeSite: Site | null | undefined;
    zonesCount: number;
    isLoading: boolean;
    onInitializeDefaults: () => void;
    onCreateOpen: () => void;
    userRole?: string;
}

export const ZoneHeader: React.FC<ZoneHeaderProps> = ({
    activeSite,
    zonesCount,
    isLoading,
    onInitializeDefaults,
    onCreateOpen,
    userRole
}) => {
    return (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 bg-[var(--theme-bg-card)] p-3.5 sm:p-5 rounded-2xl border border-[var(--theme-border)] shadow-2xs">
            <div className="space-y-1 text-left">
                <h2 className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)] tracking-tight flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] border border-[var(--theme-status-info-border)] flex items-center justify-center shrink-0">
                        <Layers size={16} />
                    </div>
                    <span>{activeSite?.name || 'Location'} storage zones</span>
                </h2>
                <p className="text-xs text-[var(--theme-text-secondary)] font-normal leading-relaxed">
                    Configure storage bays, cold chain temperature gauges, picking priorities, and operational capacity for this {activeSite?.type || 'facility'}.
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full md:w-auto">
                {zonesCount === 0 && !isLoading && (
                    <button
                        type="button"
                        onClick={onInitializeDefaults}
                        className="min-h-11 flex-1 sm:flex-initial justify-center px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-2xs bg-[var(--theme-primary)] text-[var(--theme-primary-text)] hover:bg-[var(--theme-primary-hover)] active:bg-[var(--theme-primary-active)] transition-all touch-manipulation"
                    >
                        <RefreshCw size={14} />
                        <span>Initialize default zones</span>
                    </button>
                )}
                {['group_ceo', 'country_managing_director', 'warehouse_manager', 'store_manager', 'country_operations_director', 'regional_operations_manager'].includes(userRole || '') && (
                    <button
                        type="button"
                        onClick={onCreateOpen}
                        className="min-h-11 flex-1 sm:flex-initial justify-center px-4 py-2.5 bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-primary)] border border-[var(--theme-border)] rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer active:scale-[0.98] shadow-2xs touch-manipulation"
                    >
                        <Plus size={14} />
                        <span>Add new zone</span>
                    </button>
                )}
            </div>
        </div>
    );
};
export default ZoneHeader;
