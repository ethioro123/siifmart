import React, { useState, useEffect } from 'react';
import {
    Layout, Layers, Plus
} from 'lucide-react';
import {
    WMSJob, JobItem, PurchaseOrder, ReceivingItem, TransferRecord, Product, Site, User
} from '../../types';
import { TransferHistory } from './transfer/TransferHistory';
import { TransferHeader } from './transfer/TransferHeader';
import { TransferActiveList } from './transfer/TransferActiveList';
import { TransferReceiving } from './transfer/TransferReceiving';
import { TransferJobDetails } from './transfer/TransferJobDetails';
import { logger } from '../../utils/logger';
import { useLanguage } from '../../contexts/LanguageContext';

const TransferRequestModal = React.lazy(() => import('./transfer/TransferRequestModal').then(m => ({ default: m.TransferRequestModal })));
const BulkDistributionModal = React.lazy(() => import('./transfer/BulkDistributionModal').then(m => ({ default: m.BulkDistributionModal })));
const SmartReplenishModal = React.lazy(() => import('./transfer/SmartReplenishModal').then(m => ({ default: m.SmartReplenishModal })));
const DiscrepancyResolutionModal = React.lazy(() => import('./DiscrepancyResolutionModal').then(m => ({ default: m.DiscrepancyResolutionModal })));
const QRScanner = React.lazy(() => import('../QRScanner').then(m => ({ default: m.QRScanner })));

interface TransferTabProps {
    activeTab: 'TRANSFER';
    activeSite: Site | null;
    user: User | null;
    sites: Site[];
    products: Product[];
    allProducts: Product[];
    jobs: WMSJob[];
    filteredJobs: WMSJob[];
    transfers: TransferRecord[];
    orders: PurchaseOrder[];
    t: (key: string) => string;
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
    updateJobItem: (jobId: string, itemIndex: number, status: any, quantity: number) => Promise<void>;
    completeJob: (jobId: string, user: string, skipValidation: boolean, items: JobItem[]) => Promise<any>;
    relocateProductMutation: any;
    logSystemEvent: (event: string, details: string, user: string, module: string) => void;
    playBeep: (type: 'success' | 'error' | 'warning') => void;
    setShowTransferArchive?: (show: boolean) => void;
    fixBrokenJobs?: () => Promise<void>;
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
    t: propT,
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
    updateJobItem,
    completeJob,
    logSystemEvent,
    playBeep,
    setShowTransferArchive,
    fixBrokenJobs,
    historicalJobs = [],
    loadHistoricalJobs
}) => {
    const { t } = useLanguage();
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

    // QR Scanner
    const [isQRScannerOpen, setIsQRScannerOpen] = useState(false);
    const [qrScannerMode, setQrScannerMode] = useState<'product' | 'location'>('product');
    const [scannedItem, setScannedItem] = useState('');
    const [isProcessingScan, setIsProcessingScan] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [, setScannedBay] = useState('');
    const [, setScannerStep] = useState<'NAV' | 'SCAN'>('NAV');

    // --- QR SCANNER HANDLING ---
    useEffect(() => {
        const handleScan = (e: KeyboardEvent) => {
            if (activeTab !== 'TRANSFER') return;
            const target = e.target as HTMLElement;
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

            if (e.key === 'Enter') {
                if (scannedItem) handleItemScan();
            } else {
                setScannedItem(prev => prev + e.key);
            }
        };
        window.addEventListener('keypress', handleScan);
        return () => window.removeEventListener('keypress', handleScan);
    }, [activeTab, scannedItem, selectedJob]);

    const handleLocationSelect = async (location: string) => {
        if (!location || location.trim() === '') {
            addNotification('alert', t('warehouse.pleaseSelectLocation'));
            return;
        }

        if (selectedJob && selectedJob.type === 'PUTAWAY') {
            try {
                await wmsJobsService.update(selectedJob.id, { location });
                if (selectedJob) setSelectedJob({ ...selectedJob, location });
            } catch (err) {
                logger.error('TransferTab', 'Failed to update job location:', err);
            }
        }

        setScannedBay(location);
        setScannerStep('SCAN');
        addNotification('success', t('warehouse.locationSelected').replace('{location}', location));
        playBeep('success');
    };

    const handleResolveDiscrepancy = (job: WMSJob, item: any, index: number) => {
        setDiscrepancyJob(job);
        setDiscrepancyItem({ item, index });
        setDiscrepancyModalOpen(true);
    };

    const handleItemScan = async (actualQty?: number, forcedStatus?: JobItem['status']) => {
        if (!selectedJob || isProcessingScan || isSubmitting) return;
        setIsProcessingScan(true);
        setIsSubmitting(true);
        try {
            const itemIndex = selectedJob.lineItems.findIndex(i => i.status === 'Pending');
            if (itemIndex === -1) {
                setIsProcessingScan(false);
                setIsSubmitting(false);
                return;
            }

            const item = selectedJob.lineItems[itemIndex];
            if (item) {
                const originalIdx = (item as any).originalIndex;
                const updateTargetIndex = typeof originalIdx === 'number' ? originalIdx : itemIndex;

                const scanJobTypes: string[] = ['PICK', 'PACK', 'PUTAWAY', 'TRANSFER'];
                if (scanJobTypes.includes(selectedJob.type) && scannedItem && scannedItem.trim()) {
                    const scannedValue = scannedItem.trim().toUpperCase();
                    const product = allProducts.find(p => p.id === item.productId || p.sku === item.sku) || products.find(p => p.id === item.productId || p.sku === item.sku);
                    const expectedSku = (item.sku || product?.sku || '').trim().toUpperCase();
                    const expectedBarcode = (product?.barcode || '').trim().toUpperCase();

                    const normSku = (s: string) => s.replace(/[-\/\s]/g, '').toUpperCase();
                    const normalizedInput = normSku(scannedValue);

                    const getBarcodesArray = (barcodes: any): string[] => {
                        if (!barcodes) return [];
                        if (Array.isArray(barcodes)) return barcodes.filter(b => typeof b === 'string');
                        if (typeof barcodes === 'string') {
                            let clean = barcodes.trim();
                            if (clean.startsWith('{') && clean.endsWith('}')) {
                                return clean.substring(1, clean.length - 1).split(',').map(s => s.trim().replace(/^"|"$/g, ''));
                            }
                            if (clean.startsWith('[') && clean.endsWith(']')) {
                                try {
                                    return JSON.parse(clean);
                                } catch (e) {
                                    return clean.substring(1, clean.length - 1).split(',').map(s => s.trim().replace(/^"|"$/g, ''));
                                }
                            }
                            return [clean];
                        }
                        return [];
                    };

                    const aliasList = getBarcodesArray(product?.barcodes);
                    const hasAliasMatch = aliasList.some(b => {
                        const cleanB = b.toUpperCase().trim();
                        return scannedValue === cleanB || normalizedInput === normSku(cleanB);
                    });

                    const isValidScan =
                        (expectedSku && scannedValue === expectedSku) ||
                        (expectedBarcode && scannedValue === expectedBarcode) ||
                        hasAliasMatch ||
                        normalizedInput === normSku(expectedSku) ||
                        normalizedInput === normSku(expectedBarcode);

                    if (!isValidScan) {
                        addNotification('alert', `Wrong item! Expected: ${item.name}`);
                        playBeep('error');
                        setScannedItem('');
                        setIsProcessingScan(false);
                        setIsSubmitting(false);
                        return;
                    }
                }

                const qtyToRecord = actualQty !== undefined ? actualQty : item.expectedQty;
                const statusToRecord = forcedStatus || ((actualQty !== undefined && actualQty < item.expectedQty) ? 'Short' : 'Picked');

                await updateJobItem(selectedJob.id, updateTargetIndex, statusToRecord, qtyToRecord);

                const updatedJob = { ...selectedJob };
                updatedJob.lineItems = [...selectedJob.lineItems];
                updatedJob.lineItems[itemIndex] = { ...item, status: statusToRecord, pickedQty: qtyToRecord };
                setSelectedJob(updatedJob);

                setScannedItem('');
                setIsProcessingScan(false);
                setIsSubmitting(false);

                const isJobDone = updatedJob.lineItems.every(i => i.status === 'Picked' || i.status === 'Short' || i.status === 'Discontinued');
                if (isJobDone) {
                    setTimeout(async () => {
                        playBeep('success');
                        await completeJob(selectedJob.id, user?.name || 'Worker', false, updatedJob.lineItems);
                        addNotification('success', 'Job Complete!');
                        setIsDetailsOpen(false);
                        setSelectedJob(null);
                        refreshData();
                    }, 500);
                }
            }
        } catch (err) {
            logger.error('TransferTab', 'Scan Error:', err);
            addNotification('error', 'Failed to process scan');
            setScannedItem('');
            setIsProcessingScan(false);
            setIsSubmitting(false);
        }
    };

    const renderTransferCenterTabs = () => (
        <div className="flex w-full bg-[var(--theme-bg-subtle)] rounded-xl p-1 gap-1 border border-[var(--theme-border)]">
            {(activeSite?.type === 'HQ' || activeSite?.type === 'Administration' || ['group_ceo', 'country_managing_director', 'warehouse_manager', 'country_operations_director', 'country_supply_chain_director', 'regional_operations_manager'].includes(user?.role || '')) && (
                <button
                    onClick={() => { setTransferCenterTab('smart'); }}
                    className={`min-h-[36px] flex-1 flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold uppercase tracking-wider transition-all touch-manipulation whitespace-nowrap cursor-pointer ${
                        transferCenterTab === 'smart'
                            ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)] shadow-xs'
                            : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)]'
                    }`}
                >
                    <Layout size={14} className="shrink-0" />
                    <span>{t('warehouse.smartReplenish')}</span>
                </button>
            )}
            {(activeSite?.type === 'HQ' || activeSite?.type === 'Administration' || activeSite?.type === 'Warehouse' || activeSite?.type === 'Distribution Center' || ['group_ceo', 'country_managing_director', 'warehouse_manager', 'country_operations_director', 'country_supply_chain_director', 'regional_operations_manager'].includes(user?.role || '')) && (
                <button
                    onClick={() => setTransferCenterTab('bulk')}
                    className={`min-h-[36px] flex-1 flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold uppercase tracking-wider transition-all touch-manipulation whitespace-nowrap cursor-pointer ${
                        transferCenterTab === 'bulk'
                            ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)] shadow-xs'
                            : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)]'
                    }`}
                >
                    <Layers size={14} className="shrink-0" />
                    <span>{t('warehouse.bulkPush')}</span>
                </button>
            )}
            <button
                onClick={() => setTransferCenterTab('request')}
                className={`min-h-[36px] flex-1 flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold uppercase tracking-wider transition-all touch-manipulation whitespace-nowrap cursor-pointer ${
                    transferCenterTab === 'request'
                        ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)] shadow-xs'
                        : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)]'
                }`}
            >
                <Plus size={14} className="shrink-0" />
                <span>{t('warehouse.requestTab')}</span>
            </button>
        </div>
    );

    if (activeTab !== 'TRANSFER') return null;

    return (
        <div className="min-w-0 w-full flex-1 overflow-y-auto space-y-4 sm:space-y-5">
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
                        fixBrokenJobs={fixBrokenJobs}
                    />

                    {/* Content */}
                    <div className="ui-panel min-w-0 p-4 sm:p-6">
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
                            <TransferHistory
                                transfers={transfers}
                                jobs={historicalJobs && historicalJobs.length > 0 ? historicalJobs : filteredJobs}
                                sites={sites}
                                setSelectedJob={setSelectedJob}
                                setIsDetailsOpen={setIsDetailsOpen}
                                t={t}
                            />
                        )}
                    </div>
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

            {isQRScannerOpen && (
                <React.Suspense fallback={null}>
                    <QRScanner
                        onScan={(data) => {
                            if (qrScannerMode === 'location') handleLocationSelect(data);
                            else {
                                setScannedItem(data);
                                handleItemScan();
                            }
                        }}
                        onClose={() => setIsQRScannerOpen(false)}
                        title={qrScannerMode === 'location' ? 'Scan Location' : 'Scan Product'}
                        description={qrScannerMode === 'location' ? 'Scan product barcode' : 'Scan product barcode'}
                    />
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
