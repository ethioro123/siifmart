import React, { useState, useEffect } from 'react';
import {
    Layout, Layers, Plus
} from 'lucide-react';
import {
    WMSJob, ReceivingItem, TransferRecord, Product, Site, User
} from '../../types';
import { TransferHistory } from './transfer/TransferHistory';
import { TransferHeader } from './transfer/TransferHeader';
import { TransferActiveList } from './transfer/TransferActiveList';
import { TransferReceiving } from './transfer/TransferReceiving';
import { TransferJobDetails } from './transfer/TransferJobDetails';
import { useFulfillmentData } from './FulfillmentDataProvider';
import { useLanguage } from '../../contexts/LanguageContext';

const TransferRequestModal = React.lazy(() => import('./transfer/TransferRequestModal').then(m => ({ default: m.TransferRequestModal })));
const BulkDistributionModal = React.lazy(() => import('./transfer/BulkDistributionModal').then(m => ({ default: m.BulkDistributionModal })));
const SmartReplenishModal = React.lazy(() => import('./transfer/SmartReplenishModal').then(m => ({ default: m.SmartReplenishModal })));
const DiscrepancyResolutionModal = React.lazy(() => import('./DiscrepancyResolutionModal').then(m => ({ default: m.DiscrepancyResolutionModal })));

interface TransferTabProps {
    activeTab: 'TRANSFER';
    activeSite: Site | null;
    user: User | null;
    sites: Site[];
    products: Product[];
    allProducts: Product[];
    filteredJobs: WMSJob[];
    transfers: TransferRecord[];
    addNotification: (type: any, message: string) => void;
    refreshData: () => Promise<void>;
    wmsJobsService: any;
    productsService: any;
    adjustStockMutation: any;
    addProduct: any;
    setSelectedJob: (job: WMSJob | null) => void;
    setIsDetailsOpen: (isOpen: boolean) => void;
    isDetailsOpen: boolean;
    selectedJob: WMSJob | null;
    logSystemEvent: (event: string, details: string, user: string, module: string) => void;
    setShowTransferArchive?: (show: boolean) => void;
    historicalJobs?: WMSJob[];
    loadHistoricalJobs?: (limit?: number) => Promise<void>;
}

export const TransferTab: React.FC<TransferTabProps> = ({
    activeTab,
    activeSite,
    user,
    sites,
    products,
    allProducts,
    filteredJobs,
    transfers,
    addNotification,
    refreshData,
    wmsJobsService,
    productsService,
    adjustStockMutation,
    addProduct,
    setSelectedJob,
    setIsDetailsOpen,
    isDetailsOpen,
    selectedJob,
    logSystemEvent,
    setShowTransferArchive,
    historicalJobs = [],
    loadHistoricalJobs
}) => {
    const { t } = useLanguage();
    const { historyLoading, historyError, historyHasMore, loadMoreHistory } = useFulfillmentData();
    // --- STATE ---
    const [viewMode, setViewMode] = useState<'Process' | 'History'>('Process');

    // RULE 10: Fetch history on demand when user switches to History view
    useEffect(() => {
        if (viewMode === 'History' && loadHistoricalJobs) {
            loadHistoricalJobs();
        }
    }, [viewMode, loadHistoricalJobs]);

    // Transfer Center State
    const [transferCenterTab, setTransferCenterTab] = useState<'request' | 'bulk' | 'smart'>('request');
    const [showTransferCenter, setShowTransferCenter] = useState(false);

    // Transfer Receive Mode State
    const [transferReceiveMode, setTransferReceiveMode] = useState(false);
    const [activeTransferJob, setActiveTransferJob] = useState<WMSJob | null>(null);
    const [transferReceiveItems, setTransferReceiveItems] = useState<ReceivingItem[]>([]);

    // Discrepancy Modal
    const [discrepancyModalOpen, setDiscrepancyModalOpen] = useState(false);
    const [discrepancyJob, setDiscrepancyJob] = useState<WMSJob | null>(null);
    const [discrepancyItem, setDiscrepancyItem] = useState<{ item: any; index: number } | null>(null);

    const handleResolveDiscrepancy = (job: WMSJob, item: any, index: number) => {
        setDiscrepancyJob(job);
        setDiscrepancyItem({ item, index });
        setDiscrepancyModalOpen(true);
    };

    const planningLead = ['group_ceo', 'country_managing_director', 'warehouse_manager',
        'country_operations_director', 'country_supply_chain_director', 'regional_operations_manager'].includes(user?.role || '');
    const smartAvailable = planningLead || activeSite?.type === 'HQ' || activeSite?.type === 'Administration';
    const modes = [
        { id: 'request', icon: Plus, label: 'warehouse.requestTab', available: true },
        { id: 'bulk', icon: Layers, label: 'warehouse.bulkPush', available: smartAvailable || ['Warehouse', 'Distribution Center'].includes(activeSite?.type || '') },
        { id: 'smart', icon: Layout, label: 'warehouse.smartReplenish', available: smartAvailable },
    ] as const;
    const renderTransferCenterTabs = () => (
        <div role="group" aria-label={t('warehouse.transferCenter')} className="flex flex-wrap gap-1 rounded-xl bg-[var(--theme-bg-subtle)] p-1">
            {modes.filter(mode => mode.available).map(({ id, icon: Icon, label }) => (
                <button key={id} type="button" onClick={() => setTransferCenterTab(id)} aria-pressed={transferCenterTab === id}
                    className={`ui-action min-h-11 grow gap-2 text-sm ${transferCenterTab === id ? 'ui-action--secondary bg-[var(--theme-bg-card)]' : 'ui-action--ghost'}`}>
                    <Icon size={16} className="shrink-0" aria-hidden="true" />
                    {t(label)}
                </button>
            ))}
        </div>
    );

    if (activeTab !== 'TRANSFER') return null;

    return (
        <div className="min-w-0 w-full space-y-4 sm:space-y-5">
            {!transferReceiveMode ? (
                <>
                    {/* Header */}
                    <TransferHeader
                        t={t}
                        viewMode={viewMode}
                        setViewMode={setViewMode}
                        filteredJobs={filteredJobs}
                        setShowTransferCenter={setShowTransferCenter}
                        setTransferCenterTab={setTransferCenterTab}
                        user={user}
                        activeSite={activeSite}
                    />

                    {/* Content */}
                    <section className="ui-panel min-w-0 p-3 sm:p-5">
                        {viewMode === 'Process' ? (
                            <TransferActiveList
                                filteredJobs={filteredJobs}
                                sites={sites}
                                setSelectedJob={setSelectedJob}
                                setIsDetailsOpen={setIsDetailsOpen}
                                setShowTransferArchive={setShowTransferArchive}
                                t={t}
                            />
                        ) : (
                            <div className="space-y-4" aria-busy={historyLoading}>
                                {historyError && (
                                    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--theme-status-warning-bg)] p-3 text-sm text-[var(--theme-status-warning-text)]">
                                        <span>{t('warehouse.transferHistoryUnavailable')}</span>
                                        <button type="button" className="ui-action ui-action--secondary" onClick={() => void loadHistoricalJobs?.()}>{t('warehouse.retry')}</button>
                                    </div>
                                )}
                                {historyLoading && !historicalJobs.length ? <p role="status" className="p-4 text-sm">{t('warehouse.loadingOperations')}</p> : (
                                    <TransferHistory transfers={transfers} jobs={historicalJobs} sites={sites}
                                        setSelectedJob={setSelectedJob} setIsDetailsOpen={setIsDetailsOpen} t={t} />
                                )}
                                {historyHasMore && !historyError && <button type="button" disabled={historyLoading} onClick={() => void loadMoreHistory()}
                                    className="ui-action ui-action--secondary">{t('warehouse.transferMoreHistory')}</button>}
                            </div>
                        )}
                    </section>
                </>
            ) : (
                /* Receiving Mode */
                <TransferReceiving
                    activeTransferJob={activeTransferJob!}
                    transferReceiveItems={transferReceiveItems}
                    setTransferReceiveItems={setTransferReceiveItems}
                    setTransferReceiveMode={setTransferReceiveMode}
                    setActiveTransferJob={setActiveTransferJob}
                    allProducts={allProducts}
                    wmsJobsService={wmsJobsService}
                    adjustStockMutation={adjustStockMutation}
                    addProduct={addProduct}
                    addNotification={addNotification}
                    refreshData={refreshData}
                    activeSite={activeSite}
                />
            )}

            {/* Modals */}
            {showTransferCenter && transferCenterTab === 'request' && (
                <React.Suspense fallback={null}>
                    <TransferRequestModal
                        isOpen={true}
                        onClose={() => setShowTransferCenter(false)}
                        sites={sites}
                        products={products}
                        allProducts={allProducts}
                        user={user}
                        activeSite={activeSite}
                        wmsJobsService={wmsJobsService}
                        addNotification={addNotification}
                        refreshData={refreshData}
                        renderTabs={renderTransferCenterTabs}
                    />
                </React.Suspense>
            )}

            {showTransferCenter && transferCenterTab === 'bulk' && (
                <React.Suspense fallback={null}>
                    <BulkDistributionModal
                        isOpen={true}
                        onClose={() => setShowTransferCenter(false)}
                        sites={sites}
                        products={products}
                        allProducts={allProducts}
                        user={user}
                        activeSite={activeSite}
                        wmsJobsService={wmsJobsService}
                        addNotification={addNotification}
                        refreshData={refreshData}
                        logSystemEvent={logSystemEvent}
                        renderTabs={renderTransferCenterTabs}
                    />
                </React.Suspense>
            )}

            {showTransferCenter && transferCenterTab === 'smart' && (
                <React.Suspense fallback={null}>
                    <SmartReplenishModal
                        isOpen={true}
                        onClose={() => setShowTransferCenter(false)}
                        sites={sites}
                        products={products}
                        allProducts={allProducts}
                        user={user}
                        wmsJobsService={wmsJobsService}
                        productsService={productsService}
                        addNotification={addNotification}
                        refreshData={refreshData}
                        renderTabs={renderTransferCenterTabs}
                    />
                </React.Suspense>
            )}

            {discrepancyModalOpen && Boolean(discrepancyJob) && (
                <React.Suspense fallback={null}>
                    <DiscrepancyResolutionModal isOpen={true} onClose={() => setDiscrepancyModalOpen(false)} job={discrepancyJob!} item={discrepancyItem} currentUser={user} refreshData={refreshData} activeSite={activeSite} />
                </React.Suspense>
            )}

            {/* Job Details Modal */}
            <TransferJobDetails
                selectedJob={selectedJob}
                setSelectedJob={setSelectedJob}
                isDetailsOpen={isDetailsOpen}
                setIsDetailsOpen={setIsDetailsOpen}
                products={products}
                sites={sites}
                user={user}
                activeSite={activeSite}
                wmsJobsService={wmsJobsService}
                addNotification={addNotification}
                refreshData={refreshData}
                setActiveTransferJob={setActiveTransferJob}
                setTransferReceiveMode={setTransferReceiveMode}
                setTransferReceiveItems={setTransferReceiveItems}
                onResolveDiscrepancy={handleResolveDiscrepancy}
            />
        </div>
    );
};
