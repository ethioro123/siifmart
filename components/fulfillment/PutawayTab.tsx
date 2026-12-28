import { useScopedJobHistory } from '../../hooks/useScopedJobHistory';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { WMSJob, Employee } from '../../types';
import { PutawayHistory } from './putaway/PutawayHistory';
import { PutawayHeader } from './putaway/PutawayHeader';
import { PutawayList } from './putaway/PutawayList';
import { PutawayActiveJob } from './putaway/PutawayActiveJob';
import { PutawayScanner } from './putaway/PutawayScanner';
import { useData } from '../../contexts/DataContext';
import { useFulfillment } from './FulfillmentContext';
import { PutawayJobModal } from './putaway/PutawayJobModal';
import { PutawayDetailsModal } from './putaway/PutawayDetailsModal';
import { normalizeLocation } from '../../utils/locationTracking';
import { extractSitePrefix } from '../../utils/locationEncoder';
import { logger } from '../../utils/logger';
import { usePutawayScanning } from './putaway/hooks/usePutawayScanning';
import { resolvePickProduct } from '../../utils/pickProgress';
import { formatJobId } from '../../utils/jobIdFormatter';
import { useQueryClient } from '@tanstack/react-query';
import { usePutawayRouting } from './putaway/hooks/usePutawayRouting';
import { isSystemPutawayRoutingEnabled } from '../../utils/receivingPolicy';

interface PutawayTabProps {
    filteredJobs: WMSJob[]; employees: Employee[]; user: any; orders: any[];
    isSubmitting: boolean; setIsSubmitting: (v: boolean) => void; refreshData: () => void;
    handleStartJob: (job: WMSJob) => void; selectedJob: WMSJob | null; setSelectedJob: (job: any) => void;
    setIsDetailsOpen: (open: boolean) => void; isDetailsOpen: boolean; resolveOrderRef: (ref?: string) => string;
    sites: any[];
}

const PUTAWAY_ITEMS_PER_PAGE = 10;

export const PutawayTab: React.FC<PutawayTabProps> = ({
    filteredJobs, employees, user, orders,
    isSubmitting, setIsSubmitting, refreshData, handleStartJob,
    selectedJob, setSelectedJob, setIsDetailsOpen, resolveOrderRef, isDetailsOpen, sites: tabSites
}) => {
    const isSubmittingRef = useRef(false);
    const queryClient = useQueryClient();

    // --- PUTAWAY-SPECIFIC STATE ---
    const [putawaySearch, setPutawaySearch] = useState('');
    const [putawayCurrentPage, setPutawayCurrentPage] = useState(1);
    const [isPutawaySortDropdownOpen, setIsPutawaySortDropdownOpen] = useState(false);
    const [putawayStatusFilter, setPutawayStatusFilter] = useState<'All' | 'Pending' | 'In-Progress'>('All');
    const [putawaySortBy, setPutawaySortBy] = useState<'priority' | 'date' | 'items'>('priority');
    const [viewMode, setViewMode] = useState<'Process' | 'History'>('Process');

    // Temp location state for the scanner flow (moved up for scope access)
    const [scannedLocation, setScannedLocation] = useState<string>('');


    // Scanner State
    const [isScannerOpen, setIsScannerOpen] = useState(false);
    const [isJobModalOpen, setIsJobModalOpen] = useState(false);
    const [jobForModal, setJobForModal] = useState<WMSJob | null>(null);

    // Context Hooks for actions
    const { sites, settings, allProducts, effectiveCountry } = useData();
    const {
        completeJob,
        addNotification,
        activeSite,
        putawayStock,
        t,
        deleteJob
    } = useFulfillment();

    const historySite = activeSite?.id;
    const historyCountry = activeSite?.country || effectiveCountry || '';
    const { loadHistoricalJobs, ...history } = useScopedJobHistory(historySite, historyCountry, user, employees, 'PUTAWAY');
    const loadHistory = useRef(loadHistoricalJobs);
    loadHistory.current = loadHistoricalJobs;
    useEffect(() => {
        if (viewMode === 'History' && historySite && historyCountry && user?.id) void loadHistory.current();
    }, [viewMode, historySite, historyCountry, user?.id, user?.role, user?.employeeId]);

    // --- AUTO-REPAIR MISSING PRODUCTS FOR PUTAWAY JOBS ---
    // Missing catalog records require supervised receiving repair, never page-load product creation.

    // --- SORTED/FILTERED PUTAWAY JOBS ---
    const sortedPutawayJobs = useMemo(() => {
        let filtered = filteredJobs.filter(j => {
            if (j.type !== 'PUTAWAY' || j.siteId !== activeSite?.id) return false;
            const status = j.status?.toLowerCase() || 'pending';
            if (status === 'completed' || status === 'cancelled') return false;
            return true;
        });

        if (putawayStatusFilter !== 'All') filtered = filtered.filter(j => j.status === putawayStatusFilter);
        if (putawaySearch) {
            const q = putawaySearch.toLowerCase();
            filtered = filtered.filter(j => {
                const cleanJobId = formatJobId(j).toLowerCase();
                const orderRefStr = (j.orderRef || '').toLowerCase();
                const orderRefResolvedStr = resolveOrderRef ? resolveOrderRef(j.orderRef).toLowerCase() : '';
                const noteStr = (j.notes || '').toLowerCase();
                const jobNum = (j.jobNumber || (j as any).job_number || '').toLowerCase();
                const statusStr = (j.status || '').toLowerCase();

                // Worker info
                const userId = j.completedBy || j.assignedTo;
                let userObj = employees?.find(e => 
                    e.id === userId || 
                    (e.name && userId && e.name.toLowerCase() === userId.toLowerCase()) || 
                    (e.email && userId && e.email.toLowerCase() === userId.toLowerCase()) ||
                    (e.code && userId && e.code.toLowerCase() === userId.toLowerCase())
                );
                const workerName = (userObj?.name || userId || '').toLowerCase();
                const workerCode = (userObj?.code || '').toLowerCase();

                // Search product names and SKUs
                const items = j.lineItems || (j as any).line_items || [];
                const matchesItems = items.some((item: any) => 
                    (item.name || '').toLowerCase().includes(q) ||
                    (item.productName || '').toLowerCase().includes(q) ||
                    (item.sku || '').toLowerCase().includes(q)
                );

                return (
                    cleanJobId.includes(q) ||
                    j.id.toLowerCase().includes(q) ||
                    orderRefStr.includes(q) ||
                    orderRefResolvedStr.includes(q) ||
                    workerName.includes(q) ||
                    workerCode.includes(q) ||
                    noteStr.includes(q) ||
                    statusStr.includes(q) ||
                    jobNum.includes(q) ||
                    matchesItems
                );
            });
        }

        return filtered.sort((a, b) => {
            const activeOrder = Number(b.status === 'In-Progress') - Number(a.status === 'In-Progress');
            if (activeOrder !== 0) return activeOrder;
            if (putawaySortBy === 'priority') {
                const priorityOrder: Record<string, number> = { 'Critical': 0, 'High': 1, 'Normal': 2 };
                return (priorityOrder[a.priority] ?? 2) - (priorityOrder[b.priority] ?? 2);
            }
            if (putawaySortBy === 'items') return b.items - a.items;
            return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        });
    }, [filteredJobs, putawayStatusFilter, putawaySearch, putawaySortBy, orders, employees, activeSite?.id, resolveOrderRef]);

    const putawayTotalPages = Math.ceil(sortedPutawayJobs.length / PUTAWAY_ITEMS_PER_PAGE);
    const safePutawayCurrentPage = Math.min(Math.max(1, putawayCurrentPage), Math.max(1, putawayTotalPages));
    const paginatedPutawayJobs = useMemo(() => {
        const start = (safePutawayCurrentPage - 1) * PUTAWAY_ITEMS_PER_PAGE;
        return sortedPutawayJobs.slice(start, start + PUTAWAY_ITEMS_PER_PAGE);
    }, [sortedPutawayJobs, safePutawayCurrentPage]);

    const filteredJobsCount = useMemo(() => {
        let pending = 0, active = 0, completed = 0, inboundItems = 0;
        filteredJobs.forEach(j => {
            if (j.type !== 'PUTAWAY' || j.siteId !== activeSite?.id) return;
            if (j.status === 'Pending') pending++;
            else if (j.status === 'In-Progress') active++;
            else if (j.status === 'Completed') completed++;
            if (j.status !== 'Completed') {
                const lineItemsSum = j.lineItems?.reduce((acc, li) => acc + (li.expectedQty || 0), 0) || 0;
                inboundItems += Math.max(j.items || 0, lineItemsSum);
            }
        });
        return { pending, active, completed, inboundItems };
    }, [filteredJobs, activeSite?.id]);

    // --- ACTIVE JOB HELPERS ---
    const currentItem = useMemo(() => {
        if (!selectedJob) return undefined;
        return selectedJob.lineItems?.find(i => !['Completed', 'Picked', 'Short', 'Discontinued'].includes(i.status));
    }, [selectedJob]);

    const currentProduct = useMemo(() => {
        if (!currentItem) return undefined;
        const targetSiteId = activeSite?.id;
        return resolvePickProduct(allProducts,currentItem,targetSiteId);
    }, [currentItem, allProducts, activeSite]);

    const jobCountry = selectedJob?.countryCode || selectedJob?.country_code || activeSite?.country || '';
    const systemRouting = isSystemPutawayRoutingEnabled(settings, jobCountry);
    const routing = usePutawayRouting({
        siteId: selectedJob?.siteId || activeSite?.id || '', sku: currentItem?.sku || '',
        category: currentItem?.category || currentProduct?.category, quantity: currentItem?.expectedQty || 0,
        batchNumber: currentItem?.batchNumber, expiryDate: currentItem?.expiryDate,
        storageType: currentItem?.customAttributes?.storage?.type || currentProduct?.customAttributes?.storage?.type,
        suggestedLocation: currentItem?.suggestedLocation, condition: currentItem?.condition
    }, jobCountry, isScannerOpen && selectedJob?.siteId === activeSite?.id && systemRouting, selectedJob?.id, user?.id);
    const recommendation = systemRouting ? routing.suggestions[0] || null : null;

    // --- MANAGE SCANNING LOGIC ---
    const { handleScanLocation, handleScanItem } = usePutawayScanning({
        selectedJob,
        currentItem,
        currentProduct,
        scannedLocation,
        setScannedLocation,
        isSubmitting,
        isSubmittingRef,
        setIsSubmitting,
        putawayStock,
        completeJob,
        addNotification,
        activeSite,
        user,
        setSelectedJob,
        setIsScannerOpen
    });



    const clearScannedLocation = () => {
        setScannedLocation('');
    };
    const onScanLocationWrapper = async (loc: string) => {
        await handleScanLocation(loc);
        setScannedLocation(normalizeLocation(loc) || '');
    };
    const onScanItemWrapper = async (barcode: string, quantity?: number) => {
        await handleScanItem(barcode, quantity);
        void queryClient.invalidateQueries({
            queryKey: ['putawayRouting', user?.id, jobCountry, selectedJob?.siteId, selectedJob?.id]
        });
    };

    const handleShowDetails = (job: WMSJob) => {
        setJobForModal(job);
        setIsJobModalOpen(true);
    };

    const handleStartFromModal = async (job: WMSJob) => {
        clearScannedLocation();
        // Start or resume using the saved Putaway line order.
        await handleStartJob(job);
        setIsScannerOpen(true);
        // Close the modal to show the scanner clearly
        setIsJobModalOpen(false);
    };

    const handleCompleteJobFromModal = async (job: WMSJob) => {
        if (isSubmitting || isSubmittingRef.current || !job.lineItems.length || !job.lineItems.every(item => ['Picked', 'Completed', 'Short'].includes(item.status))) return;
        isSubmittingRef.current = true;
        setIsSubmitting(true);
        try {
            await completeJob(job.id, user?.id || 'Driver', false, job.lineItems);
            setIsJobModalOpen(false);
            setJobForModal(null);
            setSelectedJob(null);
        } catch (e) {
            logger.error('PutawayTab', 'Putaway completion was not confirmed', e);
        } finally {
            isSubmittingRef.current = false;
            setIsSubmitting(false);
        }
    };

    return (
        <div className="flex min-w-0 w-full flex-col gap-3 sm:gap-5">
            {/* PUTAWAY CONTROL HUB */}
            <PutawayHeader
                filteredJobsCount={filteredJobsCount}
                putawaySearch={putawaySearch}
                setPutawaySearch={setPutawaySearch}
                putawayStatusFilter={putawayStatusFilter}
                setPutawayStatusFilter={setPutawayStatusFilter}
                putawaySortBy={putawaySortBy}
                setPutawaySortBy={setPutawaySortBy}
                isPutawaySortDropdownOpen={isPutawaySortDropdownOpen}
                setIsPutawaySortDropdownOpen={setIsPutawaySortDropdownOpen}
                refreshData={refreshData}
                isSubmitting={isSubmitting}
                viewMode={viewMode}
                setViewMode={setViewMode}
                t={t}
            />

            {/* MAIN CONTENT AREA */}
            <div className="min-w-0 pb-4">
                <div className="grid min-w-0 grid-cols-1 gap-3 pb-4">
                    {viewMode === 'Process' ? (
                        <PutawayList
                            sortedPutawayJobs={sortedPutawayJobs}
                            paginatedPutawayJobs={paginatedPutawayJobs}
                            putawayCurrentPage={safePutawayCurrentPage}
                            putawayTotalPages={putawayTotalPages}
                            setPutawayCurrentPage={setPutawayCurrentPage}
                            putawayItemsPerPage={PUTAWAY_ITEMS_PER_PAGE}
                            resolveOrderRef={resolveOrderRef}
                            employees={employees}
                            isSubmitting={isSubmitting}
                            onShowDetails={handleShowDetails}
                            t={t}
                        />
                    ) : (
                        <div className="col-span-full">
                            <PutawayHistory
                                historicalJobs={history.historicalJobs}
                                loading={history.historyLoading}
                                error={history.historyError}
                                hasMore={history.historyHasMore}
                                onRetry={() => void loadHistoricalJobs()}
                                onLoadMore={() => void history.loadMoreHistory()}
                                resolveOrderRef={resolveOrderRef}
                                setSelectedJob={setSelectedJob}
                                setIsDetailsOpen={setIsDetailsOpen}
                                employees={employees}
                                sites={tabSites}
                                t={t}
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* SCANNER OVERLAY */}
            {isScannerOpen && selectedJob && selectedJob.siteId === activeSite?.id && currentItem && (
                <PutawayScanner
                    job={selectedJob}
                    currentItem={currentItem}
                    currentProduct={currentProduct}
                    recommendation={recommendation}
                    routing={systemRouting ? routing : undefined}
                    allProducts={allProducts}
                    activeSiteId={activeSite?.id}
                    expectedPrefix={activeSite?.barcodePrefix || extractSitePrefix(activeSite?.code)}
                    onClose={() => { clearScannedLocation(); setIsScannerOpen(false); setSelectedJob(null); }}
                    onClearLocation={clearScannedLocation}
                    onScanLocation={onScanLocationWrapper}
                    onScanItem={onScanItemWrapper}
                    isProcessing={isSubmitting}
                    t={t}
                />
            )}

            {/* JOB DETAILS MODAL (Now the Work Hub) */}
            {jobForModal && jobForModal.siteId === activeSite?.id && (
                <PutawayJobModal
                    isOpen={isJobModalOpen}
                    onClose={() => { setIsJobModalOpen(false); setSelectedJob(null); }}
                    job={selectedJob?.id === jobForModal.id ? selectedJob : jobForModal}
                    user={user}
                    sites={sites}
                    products={allProducts}
                    onStartPutaway={handleStartFromModal}
                    onCompleteJob={handleCompleteJobFromModal}
                    isSubmitting={isSubmitting}
                    currentItem={currentItem}
                    resolveOrderRef={resolveOrderRef}
                    employees={employees}
                    t={t}
                    onDeleteJob={deleteJob}
                />
            )}

            {/* HISTORY DETAILS MODAL */}
            {isDetailsOpen && selectedJob && selectedJob.siteId === activeSite?.id && (
                <PutawayDetailsModal
                    selectedItem={selectedJob}
                    onClose={() => { setIsDetailsOpen(false); setSelectedJob(null); }}
                    resolveOrderRef={resolveOrderRef}
                    employees={employees}
                    sites={sites}
                    t={t}
                />
            )}
        </div>
    );
};
