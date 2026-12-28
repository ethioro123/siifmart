import React, { useState, useMemo, useEffect } from 'react';
import type { Product, SaleRecord, Site, WMSJob } from '../../types';
import { ReplenishHeader } from './replenish/ReplenishHeader';
import { ReplenishList } from './replenish/ReplenishList';
import { ReplenishHistory } from './replenish/ReplenishHistory';
import { useFulfillment } from './FulfillmentContext';
import { useData } from '../../contexts/DataContext';
import {
    getReplenishThresholds,
    isLowStockForReplenish,
    needsReplenishAttention
} from '../../utils/replenishLogic';
import type { ReplenishJobsServiceLike } from '../../hooks/useReplenishMutations';

interface ReplenishTabProps {
    filteredProducts: Product[];
    products: Product[];
    historicalJobs: WMSJob[];
    sales: SaleRecord[];
    isSubmitting: boolean;
    setIsSubmitting: (v: boolean) => void;
    setSelectedJob: (job: WMSJob) => void;
    setIsDetailsOpen: (open: boolean) => void;
    wmsJobsService: ReplenishJobsServiceLike;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
    activeSite: Partial<Site> | null;
}

const REPLENISH_ITEMS_PER_PAGE = 25;
const REPLENISH_HISTORY_PER_PAGE = 25;

export const ReplenishTab: React.FC<ReplenishTabProps> = ({
    filteredProducts,
    historicalJobs,
    sales,
    isSubmitting,
    setIsSubmitting,
    setSelectedJob,
    setIsDetailsOpen,
    wmsJobsService,
    addNotification,
    activeSite
}) => {
    let fulfillmentContext: ReturnType<typeof useFulfillment> | null = null;
    try {
        fulfillmentContext = useFulfillment();
    } catch {
        // Fallback when rendered outside context
    }

    let effectiveCountry = '';
    try {
        const data = useData();
        effectiveCountry = data.effectiveCountry || data.settings?.country || '';
    } catch {
        // Fallback when rendered outside DataContext
    }

    const [viewMode, setViewMode] = useState<'Process' | 'History'>('Process');

    // RULE 10: Fetch history on demand when user switches to History view
    useEffect(() => {
        if (viewMode === 'History' && fulfillmentContext?.loadHistoricalJobs) {
            fulfillmentContext.loadHistoricalJobs();
        }
    }, [viewMode, fulfillmentContext]);

    // --- REPLENISH-SPECIFIC STATE ---
    const [replenishSearch, setReplenishSearch] = useState('');
    const [replenishCurrentPage, setReplenishCurrentPage] = useState(1);
    const [replenishFilter, setReplenishFilter] = useState<'all' | 'critical' | 'low' | 'optimal'>('all');
    const [replenishSortBy, setReplenishSortBy] = useState<'urgency' | 'stock' | 'name'>('urgency');
    const [isReplenishFilterDropdownOpen, setIsReplenishFilterDropdownOpen] = useState(false);
    const [isReplenishSortDropdownOpen, setIsReplenishSortDropdownOpen] = useState(false);
    const [selectedReplenishItems, setSelectedReplenishItems] = useState<Set<string>>(new Set());
    const [expandedReplenishItem, setExpandedReplenishItem] = useState<string | null>(null);
    const [creatingReplenishTask, setCreatingReplenishTask] = useState<string | null>(null);

    const activeJobs = fulfillmentContext?.filteredJobs || fulfillmentContext?.jobs || [];
    const countryCode = activeSite?.country || effectiveCountry || 'ET';

    // Clear stale selections when switching active branch
    useEffect(() => {
        setSelectedReplenishItems(new Set());
        setExpandedReplenishItem(null);
    }, [activeSite?.id]);

    // --- SORTED/FILTERED REPLENISH ITEMS ---
    const sortedReplenishItems = useMemo(() => {
        const query = replenishSearch.trim().toLowerCase();
        return filteredProducts
            .filter(p => {
                if (query && !p.name.toLowerCase().includes(query) && !(p.sku || '').toLowerCase().includes(query)) {
                    return false;
                }
                if (replenishFilter === 'critical') return p.stock <= 0;
                if (replenishFilter === 'low') return p.stock > 0 && isLowStockForReplenish(p);
                if (replenishFilter === 'optimal') return !isLowStockForReplenish(p);
                return needsReplenishAttention(p);
            })
            .sort((a, b) => {
                if (replenishSortBy === 'urgency') {
                    if (a.stock <= 0 && b.stock > 0) return -1;
                    if (b.stock <= 0 && a.stock > 0) return 1;
                    const aMin = getReplenishThresholds(a).minStock || 1;
                    const bMin = getReplenishThresholds(b).minStock || 1;
                    return (a.stock / aMin) - (b.stock / bMin);
                }
                if (replenishSortBy === 'stock') return a.stock - b.stock;
                if (replenishSortBy === 'name') return a.name.localeCompare(b.name);
                return 0;
            });
    }, [filteredProducts, replenishSearch, replenishFilter, replenishSortBy]);

    const replenishTotalPages = Math.ceil(sortedReplenishItems.length / REPLENISH_ITEMS_PER_PAGE);
    const safeReplenishCurrentPage = Math.min(Math.max(1, replenishCurrentPage), Math.max(1, replenishTotalPages));

    const paginatedReplenishItems = useMemo(() => {
        const start = (safeReplenishCurrentPage - 1) * REPLENISH_ITEMS_PER_PAGE;
        return sortedReplenishItems.slice(start, start + REPLENISH_ITEMS_PER_PAGE);
    }, [sortedReplenishItems, safeReplenishCurrentPage]);

    useEffect(() => {
        setReplenishCurrentPage(1);
    }, [replenishSearch, replenishFilter, replenishSortBy]);

    return (
        <div className="flex min-w-0 w-full flex-col gap-3 sm:gap-5">
            <ReplenishHeader
                viewMode={viewMode}
                setViewMode={setViewMode}
                filteredProducts={filteredProducts}
                replenishSearch={replenishSearch}
                setReplenishSearch={setReplenishSearch}
                replenishFilter={replenishFilter}
                setReplenishFilter={setReplenishFilter}
                isReplenishFilterDropdownOpen={isReplenishFilterDropdownOpen}
                setIsReplenishFilterDropdownOpen={setIsReplenishFilterDropdownOpen}
                replenishSortBy={replenishSortBy}
                setReplenishSortBy={setReplenishSortBy}
                isReplenishSortDropdownOpen={isReplenishSortDropdownOpen}
                setIsReplenishSortDropdownOpen={setIsReplenishSortDropdownOpen}
                selectedReplenishItems={selectedReplenishItems}
                setSelectedReplenishItems={setSelectedReplenishItems}
                isSubmitting={isSubmitting}
                setIsSubmitting={setIsSubmitting}
                wmsJobsService={wmsJobsService}
                addNotification={addNotification}
                activeSite={activeSite}
                countryCode={countryCode}
                activeJobs={activeJobs}
                onJobsCreated={fulfillmentContext?.refreshJobs}
            />

            <div className="flex flex-col min-w-0">
                {viewMode === 'Process' ? (
                    <ReplenishList
                        sortedReplenishItems={sortedReplenishItems}
                        paginatedReplenishItems={paginatedReplenishItems}
                        replenishCurrentPage={safeReplenishCurrentPage}
                        replenishTotalPages={replenishTotalPages}
                        REPLENISH_ITEMS_PER_PAGE={REPLENISH_ITEMS_PER_PAGE}
                        setReplenishCurrentPage={setReplenishCurrentPage}
                        selectedReplenishItems={selectedReplenishItems}
                        setSelectedReplenishItems={setSelectedReplenishItems}
                        expandedReplenishItem={expandedReplenishItem}
                        setExpandedReplenishItem={setExpandedReplenishItem}
                        creatingReplenishTask={creatingReplenishTask}
                        setCreatingReplenishTask={setCreatingReplenishTask}
                        sales={sales}
                        wmsJobsService={wmsJobsService}
                        addNotification={addNotification}
                        activeSite={activeSite}
                        countryCode={countryCode}
                        activeJobs={activeJobs}
                        onJobsCreated={fulfillmentContext?.refreshJobs}
                    />
                ) : (
                    <ReplenishHistory
                        historicalJobs={fulfillmentContext?.historicalJobs || historicalJobs}
                        REPLENISH_HISTORY_PER_PAGE={REPLENISH_HISTORY_PER_PAGE}
                        setSelectedJob={setSelectedJob}
                        setIsDetailsOpen={setIsDetailsOpen}
                        employees={fulfillmentContext?.employees}
                    />
                )}
            </div>
        </div>
    );
};

export default ReplenishTab;
