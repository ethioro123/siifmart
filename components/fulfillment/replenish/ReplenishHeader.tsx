import React from 'react';
import { RefreshCw, Search, Filter, ChevronDown, CheckCircle, Box, AlertTriangle, Hash, Zap, Loader2 } from 'lucide-react';
import { SortDropdown } from '../FulfillmentShared';
import type { WMSJob, Product, Site } from '../../../types';
import { useLanguage } from '../../../contexts/LanguageContext';
import {
    getReplenishThresholds,
    hasOpenReplenishJob,
    isLowStockForReplenish
} from '../../../utils/replenishLogic';
import { useReplenishMutations, type ReplenishJobsServiceLike } from '../../../hooks/useReplenishMutations';

interface ReplenishHeaderProps {
    viewMode?: 'Process' | 'History';
    setViewMode?: (val: 'Process' | 'History') => void;
    filteredProducts: Product[];
    products?: Product[];
    replenishSearch: string;
    setReplenishSearch: (val: string) => void;
    replenishFilter: 'all' | 'critical' | 'low' | 'optimal';
    setReplenishFilter: (val: 'all' | 'critical' | 'low' | 'optimal') => void;
    isReplenishFilterDropdownOpen: boolean;
    setIsReplenishFilterDropdownOpen: (val: boolean) => void;
    replenishSortBy: 'urgency' | 'stock' | 'name';
    setReplenishSortBy: (val: 'urgency' | 'stock' | 'name') => void;
    isReplenishSortDropdownOpen: boolean;
    setIsReplenishSortDropdownOpen: (val: boolean) => void;
    selectedReplenishItems: Set<string>;
    setSelectedReplenishItems: (val: Set<string>) => void;
    isSubmitting: boolean;
    setIsSubmitting: (val: boolean) => void;
    wmsJobsService: ReplenishJobsServiceLike;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
    activeSite: Partial<Site> | null;
    countryCode?: string;
    activeJobs?: WMSJob[];
    onJobsCreated?: () => void;
}

export const ReplenishHeader: React.FC<ReplenishHeaderProps> = ({
    viewMode = 'Process',
    setViewMode,
    filteredProducts,
    replenishSearch,
    setReplenishSearch,
    replenishFilter,
    setReplenishFilter,
    isReplenishFilterDropdownOpen,
    setIsReplenishFilterDropdownOpen,
    replenishSortBy,
    setReplenishSortBy,
    isReplenishSortDropdownOpen,
    setIsReplenishSortDropdownOpen,
    selectedReplenishItems,
    setSelectedReplenishItems,
    isSubmitting,
    setIsSubmitting,
    wmsJobsService,
    addNotification,
    activeSite,
    countryCode,
    activeJobs,
    onJobsCreated
}) => {
    const { t } = useLanguage();
    const { createReplenishTasks } = useReplenishMutations();
    const alertCount = filteredProducts.filter(isLowStockForReplenish).length;

    const getFilterLabel = (filter: 'all' | 'critical' | 'low' | 'optimal', isArchive: boolean = false) => {
        switch (filter) {
            case 'all':
                return isArchive ? t('warehouse.allArchives') : t('warehouse.allLevels');
            case 'critical':
                return t('warehouse.critical');
            case 'low':
                return t('warehouse.low');
            case 'optimal':
                return t('warehouse.optimal');
            default:
                return filter;
        }
    };

    const handleSelectLowStock = () => {
        const eligibleLowStock = filteredProducts.filter(p =>
            isLowStockForReplenish(p) &&
            getReplenishThresholds(p).restockQty > 0 &&
            !hasOpenReplenishJob(activeJobs, activeSite?.id, p.sku)
        );
        setSelectedReplenishItems(new Set(eligibleLowStock.map(p => p.id)));
        addNotification('info', t('warehouse.selectedForOptimization', { count: eligibleLowStock.length }));
    };

    const handleBulkExecute = async () => {
        setIsSubmitting(true);
        try {
            const selectedProducts = filteredProducts.filter(p => selectedReplenishItems.has(p.id));
            const result = await createReplenishTasks({
                items: selectedProducts,
                activeSite,
                countryCode,
                activeJobs,
                wmsJobsService,
                onCreated: onJobsCreated
            });

            if (result.missingActiveSite) {
                addNotification('alert', t('warehouse.replenishNoActiveSite'));
                return;
            }
            if (result.createdCount > 0) {
                addNotification('success', t('warehouse.initializedSequences', { count: result.createdCount }));
                setSelectedReplenishItems(new Set());
            } else if (result.failedCount > 0) {
                addNotification('alert', t('warehouse.replenishCreateFailed'));
            } else {
                addNotification('info', t('warehouse.replenishNoneEligible'));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="ui-panel min-w-0 p-4 sm:p-5">
            {/* Mobile compact top row */}
            <div className="flex sm:hidden flex-wrap items-center justify-between gap-2 mb-2 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <RefreshCw size={18} className="text-[var(--theme-text-secondary)] shrink-0" aria-hidden="true" />
                    <span className="text-base font-semibold text-[var(--theme-text-primary)] min-w-0 break-words">
                        {t('warehouse.replenish')}
                    </span>
                    <span className="text-sm text-[var(--theme-text-secondary)] break-words">
                        {t('warehouse.alertsCount', { count: alertCount })}
                    </span>
                </div>
            </div>

            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 sm:gap-4">
                <div className="hidden sm:flex items-center gap-3">
                    <div>
                        <h3 className="text-lg font-semibold text-[var(--theme-text-primary)]">
                            {t('warehouse.replenishmentMatrix')}
                        </h3>
                        <p className="text-sm text-[var(--theme-text-secondary)] flex flex-wrap items-center gap-2">
                            <span>{t('warehouse.forwardPickHub')}</span>
                            <span className="font-semibold tabular-nums">
                                {t('warehouse.alertsCount', { count: alertCount })}
                            </span>
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full md:w-auto min-w-0">
                    {/* View Mode Segmented Control */}
                    {setViewMode && (
                        <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented max-w-full min-w-0">
                            <button
                                type="button"
                                onClick={() => setViewMode('Process')}
                                aria-pressed={viewMode === 'Process'}
                                className="ui-segment min-w-0 max-w-full whitespace-normal"
                            >
                                {t('warehouse.processMode')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('History')}
                                aria-pressed={viewMode === 'History'}
                                className="ui-segment min-w-0 max-w-full whitespace-normal"
                            >
                                {t('warehouse.historyMode')}
                            </button>
                        </div>
                    )}

                    {viewMode === 'Process' && (
                        <>
                            {/* Status Filter Dropdown */}
                            <div className="relative min-w-0 max-w-full">
                                <button
                                    type="button"
                                    onClick={() => setIsReplenishFilterDropdownOpen(!isReplenishFilterDropdownOpen)}
                                    aria-expanded={isReplenishFilterDropdownOpen}
                                    className="ui-action ui-action--secondary min-h-11 max-w-full min-w-0 text-sm"
                                >
                                    <Filter size={14} className={replenishFilter !== 'all' ? 'text-[var(--theme-accent)]' : 'text-[var(--theme-text-secondary)]'} />
                                    <span className="min-w-0 break-words">{getFilterLabel(replenishFilter)}</span>
                                    <ChevronDown size={14} className={`transition-transform duration-200 text-[var(--theme-text-secondary)] ${isReplenishFilterDropdownOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {isReplenishFilterDropdownOpen && (
                                    <>
                                        <div className="fixed inset-0 z-[50]" onClick={() => setIsReplenishFilterDropdownOpen(false)} />
                                        <div className="absolute top-full left-0 mt-2 w-48 max-w-[calc(100vw-2rem)] ui-popover p-1.5 shadow-sm z-[51]">
                                            {(['all', 'critical', 'low', 'optimal'] as const).map(filter => (
                                                <button
                                                    key={filter}
                                                    type="button"
                                                    aria-pressed={replenishFilter === filter}
                                                    onClick={() => {
                                                        setReplenishFilter(filter);
                                                        setIsReplenishFilterDropdownOpen(false);
                                                    }}
                                                    className={`w-full min-w-0 text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-between min-h-11 ${
                                                        replenishFilter === filter
                                                            ? 'bg-[var(--theme-pill-bg)] text-[var(--theme-pill-text)]'
                                                            : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-subtle)] hover:text-[var(--theme-text-primary)]'
                                                    }`}
                                                >
                                                    {getFilterLabel(filter)}
                                                    {replenishFilter === filter && <CheckCircle size={14} />}
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* Sort Dropdown */}
                            <SortDropdown
                                label={t('warehouse.sortByLabel') || 'Sort'}
                                options={[
                                    { id: 'urgency' as const, label: t('warehouse.urgency'), icon: <AlertTriangle size={14} /> },
                                    { id: 'stock' as const, label: t('warehouse.stock'), icon: <Box size={14} /> },
                                    { id: 'name' as const, label: t('warehouse.name'), icon: <Hash size={14} /> }
                                ]}
                                value={replenishSortBy}
                                onChange={(val) => setReplenishSortBy(val)}
                                isOpen={isReplenishSortDropdownOpen}
                                setIsOpen={setIsReplenishSortDropdownOpen}
                            />

                            {/* Bulk Actions */}
                            <button
                                type="button"
                                onClick={handleSelectLowStock}
                                className="ui-action ui-action--secondary min-h-11 min-w-0 max-w-full text-sm break-words"
                            >
                                {t('warehouse.selectLowStock')}
                            </button>
                            <button
                                type="button"
                                disabled={selectedReplenishItems.size === 0 || isSubmitting}
                                onClick={handleBulkExecute}
                                className="ui-action ui-action--primary min-h-11 min-w-0 max-w-full text-sm break-words disabled:opacity-40"
                            >
                                {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                                {isSubmitting ? t('warehouse.processingProgress') : t('warehouse.executeCount', { count: selectedReplenishItems.size })}
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Search Hub */}
            <div className="mt-4 relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[var(--theme-text-secondary)]">
                    <Search size={16} />
                </div>
                <input
                    type="text"
                    placeholder={t('warehouse.scanInventoryPlaceholder')}
                    aria-label={t('warehouse.scanOrSearchInventory')}
                    title={t('warehouse.scanOrSearchInventory')}
                    value={replenishSearch}
                    onChange={(e) => setReplenishSearch(e.target.value)}
                    className="ui-input w-full min-h-11 pl-10 pr-4 text-sm"
                />
            </div>
        </div>
    );
};
