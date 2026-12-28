import { PackRecoveryLookup } from './pack/components/PackRecoveryLookup';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useFulfillment } from './FulfillmentContext';
import { PackHeader } from './pack/PackHeader';
import { PackList } from './pack/PackList';
import { PackHistory } from './pack/PackHistory';
import { WMSJob } from '../../types';
import { useLanguage } from '../../contexts/LanguageContext';
import { useScopedJobHistory } from '../../hooks/useScopedJobHistory';
import { wmsJobsService } from '../../services/wms-jobs.service';
import { findPackJobsForScan } from '../../utils/packJobScan';
import { playBeep } from '../../utils/audioUtils';

// --- Subcomponents ---
import { PackModalsContainer } from './pack/components/PackModalsContainer';
import { usePackLabelPrint } from './pack/hooks/usePackLabelPrint';

export const PackTab: React.FC = () => {
    const { activeSite, user } = useFulfillment();
    return <PackWorkbench key={JSON.stringify([activeSite?.id, activeSite?.country, user?.id, user?.role])} />;
};

const PackWorkbench: React.FC = () => {
    const { t } = useLanguage();
    const {
        activeSite,
        filteredJobs,
        sites,
        filteredProducts,
        products,
        user,
        employees,
        addNotification,
        formatJobId,
        resolveOrderRef
    } = useFulfillment();

    // --- LOCAL STATE ---
    const [packSearch, setPackSearch] = useState('');
    const [packJobFilter, setPackJobFilter] = useState<'all' | 'pending' | 'in-progress' | 'completed'>('all');
    const [packSortBy, setPackSortBy] = useState<'priority' | 'date' | 'items'>('priority');
    const [packCurrentPage, setPackCurrentPage] = useState(1);

    const [isPackSortDropdownOpen, setIsPackSortDropdownOpen] = useState(false);
    const [isPackFilterDropdownOpen, setIsPackFilterDropdownOpen] = useState(false);

    // Modal & Confirmation State
    const [selectedPackJob, setSelectedPackJob] = useState<WMSJob | null>(null);
    const [isPackModalOpen, setIsPackModalOpen] = useState(false);
    const [isDetailsOpen, setIsDetailsOpen] = useState(false);
    const [isDiscrepancyModalOpen, setIsDiscrepancyModalOpen] = useState(false);

    const [viewMode, setViewMode] = useState<'Process' | 'History'>('Process');

    const { handleReprintLabel } = usePackLabelPrint({
        products,
        sites,
        resolveOrderRef,
        employees,
        addNotification
    });

    const history = useScopedJobHistory(activeSite?.id, activeSite?.country || '', user, employees, 'PACK');
    const openScope = useRef(true);
    useEffect(() => {
        openScope.current = true;
        return () => { openScope.current = false; };
    }, []);
    const historyLoad = useRef(history.loadHistoricalJobs);
    historyLoad.current = history.loadHistoricalJobs;
    useEffect(() => {
        if (viewMode === 'History') void historyLoad.current();
    }, [viewMode]);

    const [isScannerOpen, setIsScannerOpen] = useState(false);
    const [returnJob, setReturnJob] = useState<WMSJob | null>(null);
    const [showSuccessScreen, setShowSuccessScreen] = useState(false);
    const [completedJobInfo, setCompletedJobInfo] = useState<any>(null);

    // Scan feedback state
    const [scanError, setScanError] = useState('');
    const [scanSuccess, setScanSuccess] = useState('');
    const [scanChoices, setScanChoices] = useState<WMSJob[]>([]);
    const visibleJobs = useMemo(() => filteredJobs.filter(job => job.siteId === activeSite?.id &&
        (job.countryCode || job.country_code) === activeSite?.country), [filteredJobs, activeSite?.id, activeSite?.country]);

    // --- DERIVED STATE ---
    const PACK_ITEMS_PER_PAGE = 25;

    // Active Jobs Logic
    const filteredPackJobs = useMemo(() => {
        return visibleJobs.filter(j => {
            if (j.type !== 'PACK') return false;
            if (packSearch) {
                const q = packSearch.toLowerCase();
                const cleanJobId = formatJobId(j).toLowerCase();
                const orderRefStr = (j.orderRef || '').toLowerCase();
                const noteStr = (j.notes || '').toLowerCase();
                const jobNum = (j.jobNumber || (j as any).job_number || '').toLowerCase();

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

                const qRaw = packSearch.toLowerCase();
                const qClean = qRaw.replace(/[-\s]/g, '');

                const matchesItems = j.lineItems?.some((item: any) => {
                    const itemName = (item.name || item.productName || '').toLowerCase();
                    const itemSku = (item.sku || '').toLowerCase();
                    const itemSkuClean = itemSku.replace(/[-\s]/g, '');
                    
                    const prod = products?.find(p => p.id === item.productId || p.sku === item.sku);
                    const prodBarcode = (prod?.barcode || '').toLowerCase();
                    const prodBarcodeClean = prodBarcode.replace(/[-\s]/g, '');
                    const prodCategory = (prod?.category || '').toLowerCase();

                    return (
                        itemName.includes(qRaw) ||
                        itemSku.includes(qRaw) ||
                        (itemSkuClean.length > 0 && itemSkuClean.includes(qClean)) ||
                        (prodBarcode.length > 0 && prodBarcode.includes(qRaw)) ||
                        (prodBarcodeClean.length > 0 && prodBarcodeClean.includes(qClean)) ||
                        prodCategory.includes(qRaw)
                    );
                });

                if (
                    !cleanJobId.includes(qRaw) &&
                    !j.id.toLowerCase().includes(qRaw) &&
                    !orderRefStr.includes(qRaw) &&
                    !workerName.includes(qRaw) &&
                    !workerCode.includes(qRaw) &&
                    !noteStr.includes(qRaw) &&
                    !jobNum.includes(qRaw) &&
                    !matchesItems
                ) {
                    return false;
                }
            }
            if (packJobFilter === 'all') return j.status !== 'Completed' && j.status !== 'Cancelled';
            if (packJobFilter === 'pending') return j.status === 'Pending';
            if (packJobFilter === 'in-progress') return j.status === 'In-Progress';
            if (packJobFilter === 'completed') return j.status === 'Completed';
            return true;
        }).sort((a, b) => {
            const activeOrder = Number(b.status === 'In-Progress') - Number(a.status === 'In-Progress');
            if (activeOrder !== 0) return activeOrder;
            if (packSortBy === 'priority') {
                const priorityOrder: Record<string, number> = { 'Critical': 0, 'High': 1, 'Normal': 2 };
                return (priorityOrder[a.priority] ?? 3) - (priorityOrder[b.priority] ?? 3);
            } else if (packSortBy === 'date') {
                return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
            } else if (packSortBy === 'items') {
                return (b.lineItems?.length ?? 0) - (a.lineItems?.length ?? 0);
            }
            return 0;
        });
    }, [visibleJobs, packSearch, packJobFilter, packSortBy, employees, products, formatJobId]);

    const packJobsTotalPages = Math.ceil(filteredPackJobs.length / PACK_ITEMS_PER_PAGE);

    const packStats = useMemo(() => {
        let pending = 0, active = 0, completed = 0;
        visibleJobs.forEach(j => {
            if (j.type === 'PACK') {
                if (j.status === 'Pending') pending++;
                else if (j.status === 'In-Progress') active++;
                else if (j.status === 'Completed') completed++;
            }
        });
        return { pending, active, completed };
    }, [visibleJobs]);

    const paginatedPackJobs = useMemo(() => {
        const start = (packCurrentPage - 1) * PACK_ITEMS_PER_PAGE;
        return filteredPackJobs.slice(start, start + PACK_ITEMS_PER_PAGE);
    }, [filteredPackJobs, packCurrentPage]);

    // --- EFFECTS ---
    useEffect(() => {
        setPackCurrentPage(1);
    }, [packSearch, packJobFilter]);

    // --- HANDLERS ---

    const openJob = (job: WMSJob) => {
        setSelectedPackJob(job);
        setIsPackModalOpen(true);
        setIsScannerOpen(false);
        setScanChoices([]);
    };

    const handleGlobalScan = async (rawCode?: string) => {
        const code = rawCode?.trim() || packSearch.trim();
        if (!code) return;
        const { matches, exactReference } = findPackJobsForScan(visibleJobs, filteredProducts, code, resolveOrderRef);
        const openMatch = exactReference && matches.length === 1;
        setScanChoices(openMatch ? [] : matches);
        setScanError(matches.length === 0 ? t('warehouse.packing.packScanNotFound') : '');
        setScanSuccess(openMatch ? t('warehouse.packing.packScanMatched', { reference: formatJobId(matches[0]) }) : '');
        if (openMatch) {
            playBeep('success');
            setPackSearch('');
            openJob(matches[0]);
        } else if (matches.length === 0) {
            playBeep('error');
        }
    };

    const loadDetail = async (job: WMSJob) => {
        try {
            const country = job.countryCode || job.country_code;
            if (!country || job.siteId !== activeSite?.id || country !== activeSite.country) return null;
            const detail = await wmsJobsService.getById(job.id, {siteId: job.siteId, country, type: 'PACK'});
            if (detail && openScope.current) return detail;
        } catch {
            // A failed detail read must never use a summary for a stock or print action.
        }
        if (openScope.current) addNotification('alert', t('warehouse.packing.packHistoryUnavailable'));
        return null;
    };

    return (
        <>
            <div className="flex min-w-0 w-full flex-col gap-3 sm:gap-5">
                <PackHeader
                    viewMode={viewMode}
                    setViewMode={setViewMode}
                    packJobFilter={packJobFilter}
                    setPackJobFilter={setPackJobFilter}
                    isPackFilterDropdownOpen={isPackFilterDropdownOpen}
                    setIsPackFilterDropdownOpen={setIsPackFilterDropdownOpen}
                    packSortBy={packSortBy}
                    setPackSortBy={setPackSortBy}
                    isPackSortDropdownOpen={isPackSortDropdownOpen}
                    setIsPackSortDropdownOpen={setIsPackSortDropdownOpen}
                    packSearch={packSearch}
                    setPackSearch={value => { setPackSearch(value); setScanChoices([]); setScanError(''); setScanSuccess(''); }}
                    filteredJobsCount={packStats}
                    t={t}
                    scanSuccess={scanSuccess}
                    scanError={scanError}
                    onGlobalScan={handleGlobalScan}
                />

                {viewMode === 'Process' && scanChoices.length > 0 && <section className="ui-panel space-y-2 p-3" aria-label={t('warehouse.packing.choosePackJob')}>
                    <p role="status">{t('warehouse.packing.choosePackJob')}</p>
                    <ul className="space-y-2">{scanChoices.map(job => <li key={job.id}>
                        <button type="button" className="ui-btn ui-btn-secondary min-h-11 break-all" onClick={() => {
                            const current = visibleJobs.find(visible => visible.id === job.id && ['Pending','In-Progress'].includes(visible.status));
                            if (current) { setPackSearch(''); openJob(current); }
                            else { setScanChoices([]); setScanError(t('warehouse.packing.packScanNotFound')); }
                        }}>{formatJobId(job)} · {resolveOrderRef(job.orderRef)}</button>
                    </li>)}</ul>
                </section>}
                <div className="flex flex-col min-w-0">
                    <PackRecoveryLookup siteId={activeSite?.id} country={activeSite?.country}/>
                    {viewMode === 'Process' ? (
                        <div className="min-w-0">
                                <PackList
                                    filteredPackJobs={filteredPackJobs}
                                    paginatedPackJobs={paginatedPackJobs}
                                    sites={sites}
                                    setSelectedPackJob={openJob}
                                    packCurrentPage={packCurrentPage}
                                    setPackCurrentPage={setPackCurrentPage}
                                    packJobsTotalPages={packJobsTotalPages}
                                    PACK_ITEMS_PER_PAGE={PACK_ITEMS_PER_PAGE}
                                    packSortBy={packSortBy}
                                    setPackSortBy={setPackSortBy}
                                    isPackSortDropdownOpen={isPackSortDropdownOpen}
                                    setIsPackSortDropdownOpen={setIsPackSortDropdownOpen}
                                    t={t}
                                />
                            </div>
                    ) : (
                        <PackHistory
                            historicalJobs={history.historicalJobs}
                            loading={history.historyLoading}
                            error={history.historyError}
                            hasMore={history.historyHasMore}
                            onRetry={() => void history.loadHistoricalJobs()}
                            onLoadMore={() => void history.loadMoreHistory()}
                            resolveOrderRef={resolveOrderRef}
                            sites={sites}
                            employees={employees}
                            products={products}
                            user={user}
                            addNotification={addNotification}
                            formatJobIdFn={formatJobId}
                            onReprintLabel={(job, size) => { void loadDetail(job).then(detail => detail && handleReprintLabel(detail, size)); }}
                            onJobSelect={(job) => {
                                setSelectedPackJob(job);
                                setIsDetailsOpen(true);
                            }}
                            onReturn={job => { void loadDetail(job).then(detail => { if (detail) setReturnJob(detail); }); }}
                            t={t}
                        />
                    )}
                </div>

                <PackModalsContainer
                    selectedPackJob={selectedPackJob}
                    setSelectedPackJob={setSelectedPackJob}
                    isPackModalOpen={isPackModalOpen}
                    setIsPackModalOpen={setIsPackModalOpen}
                    isScannerOpen={isScannerOpen}
                    setIsScannerOpen={setIsScannerOpen}
                    isDiscrepancyModalOpen={isDiscrepancyModalOpen}
                    setIsDiscrepancyModalOpen={setIsDiscrepancyModalOpen}
                    isDetailsOpen={isDetailsOpen}
                    setIsDetailsOpen={setIsDetailsOpen}
                    returnJob={returnJob}
                    setReturnJob={setReturnJob}
                    showSuccessScreen={showSuccessScreen}
                    setShowSuccessScreen={setShowSuccessScreen}
                    completedJobInfo={completedJobInfo}
                    setCompletedJobInfo={setCompletedJobInfo}
                    setViewMode={setViewMode}
                    onReturnSubmitted={() => void history.loadHistoricalJobs()}
                />
            </div>
        </>
    );
};
export default PackTab;
