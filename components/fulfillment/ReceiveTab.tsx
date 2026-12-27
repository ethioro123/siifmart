import { ReceivingScanOrderPicker } from './receive/ReceivingScanOrderPicker';
import { ReceivingReceiptHistory } from './receive/ReceivingReceiptHistory';
import { canProcessReceivingOrder, isOpenForReceiving } from '../../utils/purchaseOrderReceiving';
import { operationsReviewRoles } from '../../types/operations-review';
import { BlindReceiptReview } from './receive/BlindReceiptReview';
import { useReceivingLabelPrinting } from '../../hooks/useReceivingLabelPrinting';
import type { ReceivingPrintItem } from '../../utils/receivingLabelData';
import { useReceivingManifestDetails } from '../../hooks/useReceivingManifestDetails';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { PurchaseOrder, PurchaseOrderItem, WMSJob } from '../../types';
import { useFulfillment } from './FulfillmentContext';
import { useData } from '../../contexts/DataContext';
import { resolveReceivingPolicy } from '../../utils/receivingPolicy';
import { ReceiveHistory } from './receive/ReceiveHistory';
import { ReceiveHeader } from './receive/ReceiveHeader';
import { ReceiveList } from './receive/ReceiveList';
import { ReceiveSplitModal } from './receive/ReceiveSplitModal';
import { ReceiveResolutionModal } from './receive/ReceiveResolutionModal';
import { ReceiveReviewModal } from './receive/ReceiveReviewModal';
import { ReceiveReprintModal } from './receive/ReceiveReprintModal';
import { ReceiveDetailsModal } from './receive/ReceiveDetailsModal';
import { inventoryRequestsService } from '../../services/supabase.service';
import { logger } from '../../utils/logger';
import { useTransactionLock } from '../../hooks/useSafeUpdateGuard';
import { useReceiveScan } from './receive/hooks/useReceiveScan';
import { focusWithoutScroll } from '../../utils/mobileFocus';

export const ReceiveTab: React.FC = () => {
    const { user } = useFulfillment();
    const { effectiveCountry, activeSite } = useData();
    return <ReceivingWorkbench key={JSON.stringify([user?.id, user?.role, activeSite?.id, effectiveCountry])} />;
};

const ReceivingWorkbench: React.FC = () => {
    const {
        t, jobs, orders: orderSummaries, products, allProducts, employees,
        isSubmitting, setIsSubmitting, receivePOSplit, addNotification,
        refreshJobs, historicalJobs,
        resolveOrderRef, activeTab, finalizePO, user, wmsJobsService, sites, loadHistoricalJobs
    } = useFulfillment();
    const { settings, effectiveCountry, activeSite, refreshData: refreshReceivingData } = useData();
    const { orders, loadManifest, fetchManifest, lookupOrder, isLoadingManifest, manifestError } = useReceivingManifestDetails(orderSummaries);
    const receivingPolicy = useMemo(() => resolveReceivingPolicy(settings, effectiveCountry), [settings, effectiveCountry]);

    // --- STATE ---
    const [receiveSearch, setReceiveSearch] = useState('');
    const [receiveCurrentPage, setReceiveCurrentPage] = useState(1);
    const RECEIVE_ITEMS_PER_PAGE = 25;
    const [viewMode, setViewMode] = useState<'Process' | 'History'>('Process');

    // RULE 10: Fetch history on demand when user switches to History view
    useEffect(() => {
        if (viewMode === 'History') loadHistoricalJobs();
    }, [viewMode]);

    const [selectedJob, setSelectedJob] = useState<WMSJob | PurchaseOrder | null>(null);
    const [isDetailsOpen, setIsDetailsOpen] = useState(false);
    const [resolvingBarcode, setResolvingBarcode] = useState<{ barcode: string; qty: number } | null>(null);

    const [isSplitReceiving, setIsSplitReceiving] = useState(false);
    const [splitReceivingItem, setSplitReceivingItem] = useState<PurchaseOrderItem | null>(null);
    const [splitReceivingPO, setSplitReceivingPO] = useState<PurchaseOrder | null>(null);
    const [splitVariants, setSplitVariants] = useState<Array<{
        id: string;
        sku: string;
        skuType: 'existing' | 'new';
        productId?: string;
        productName?: string;
        quantity: number;
        barcode?: string;
        barcodes?: string[];
        expiryDate?: string;
        batchNumber?: string;
        temperature?: string;
        condition?: string;
    }>>([]);

    const [reviewPO, setReviewPO] = useState<PurchaseOrder | null>(null);
    const [showReviewModal, setShowReviewModal] = useState(false);

    useTransactionLock(
        'fulfillment:receiving-workbench',
        Boolean(isSplitReceiving || showReviewModal),
        'PO receiving session in progress'
    );

    const [reprintItem, setReprintItem] = useState<ReceivingPrintItem | null>(null);
    const [reprintSize, setReprintSize] = useState<'TINY' | 'SMALL' | 'MEDIUM' | 'LARGE' | 'XL'>('MEDIUM');
    const [reprintFormat, setReprintFormat] = useState<'QR' | 'Barcode' | 'Both'>('Both');
    const [reprintOptions, setReprintOptions] = useState({
        showPrice: receivingPolicy.printPriceTagAt === 'receive',
        showCategory: true,
        showName: true
    });

    useEffect(() => {
        setReprintOptions(prev => ({
            ...prev,
            showPrice: receivingPolicy.printPriceTagAt === 'receive'
        }));
    }, [receivingPolicy.printPriceTagAt]);

    const [reprintLabelType, setReprintLabelType] = useState<'LPN' | 'ITEM'>('LPN');
    const [finalizedSkus, setFinalizedSkus] = useState<Record<string, string>>({});

    const scanInputRef = useRef<HTMLInputElement>(null);

    // --- EFFECTS ---
    useEffect(() => {
        if (activeTab === 'RECEIVE') {
            focusWithoutScroll(scanInputRef.current, true);
        }
    }, [activeTab]);

    // --- LOGIC ---
    const filteredReceiveOrders = useMemo(() => {
        const activeReceiveRefs = new Set(jobs
            .filter(job => job.type === 'RECEIVE' && job.status === 'In-Progress')
            .map(job => job.orderRef)
            .filter((ref): ref is string => Boolean(ref)));

        return orders.filter(o => {
            const q = receiveSearch.toLowerCase();
            const items = o.lineItems || [];
            const matchesItems = items.some((item: any) => 
                (item.name || item.productName || '').toLowerCase().includes(q) ||
                (item.sku || '').toLowerCase().includes(q)
            );

            const matchesSearch =
                o.id.toLowerCase().includes(q) ||
                (o.poNumber || (o as any).po_number || '').toLowerCase().includes(q) ||
                (o.supplierName || '').toLowerCase().includes(q) ||
                matchesItems;

            return matchesSearch && canProcessReceivingOrder(o, jobs, user, activeSite?.id);
        }).sort((a, b) => {
            const activeA = activeReceiveRefs.has(a.id) || activeReceiveRefs.has(a.poNumber || '') || activeReceiveRefs.has(a.po_number || '');
            const activeB = activeReceiveRefs.has(b.id) || activeReceiveRefs.has(b.poNumber || '') || activeReceiveRefs.has(b.po_number || '');
            return Number(activeB) - Number(activeA);
        });
    }, [orders, receiveSearch, jobs, user, activeSite?.id]);

    const { handleGlobalScan, activePO, finding, choice, chooseOrder, dismissChoice, clearPO } = useReceiveScan({
        user, siteId: activeSite?.id, blind: receivingPolicy.blind,
        jobs,
        orders,
        products,
        allProducts,
        fetchManifest, lookupOrder, onUnknown: barcode => setResolvingBarcode({ barcode, qty: 1 }), t,
        setSplitReceivingItem,
        setSplitReceivingPO,
        setSplitVariants,
        setIsSplitReceiving,
        addNotification,
        setReceiveSearch,
        isSplitReceiving,
        splitReceivingItem,
        splitVariants,
        splitReceivingPO
    });
    const queueOrders = activePO ? [activePO] : filteredReceiveOrders;
    const receiveOrdersTotalPages = Math.ceil(queueOrders.length / RECEIVE_ITEMS_PER_PAGE);
    const start = (receiveCurrentPage - 1) * RECEIVE_ITEMS_PER_PAGE;
    const paginatedReceiveOrders = queueOrders.slice(start, start + RECEIVE_ITEMS_PER_PAGE);

    const handlePrintBatch = useReceivingLabelPrinting({
        products, allProducts, country: effectiveCountry, user, receivingPO: activePO || null,
        size: reprintSize, format: reprintFormat, options: reprintOptions,
        allowPrice: receivingPolicy.printPriceTagAt === 'receive', setIsSubmitting, addNotification
    });
    const handleReprintLabels = async () => {
        if (!reprintItem || isSubmitting) return;
        if (await handlePrintBatch([reprintItem], reprintLabelType)) setReprintItem(null);
    };

    const receiveStats = useMemo(() => {
        let pending = 0, active = 0, completed = 0;
        orders.forEach(o => {
            if (isOpenForReceiving(o.status)) pending++;
            else if (o.status === 'Received') completed++;
        });
        jobs.forEach(j => {
            if (j.type === 'RECEIVE' && j.status === 'In-Progress') active++;
        });
        return { pending, active, completed };
    }, [orders, jobs]);

    // --- RENDER ---
    return (
        <div className="flex min-w-0 w-full flex-col gap-3 sm:gap-5">
            <ReceiveHeader
                scanInputRef={scanInputRef}
                handleGlobalScan={value => { setReceiveCurrentPage(1); void handleGlobalScan(value); }}
                filteredReceiveOrders={filteredReceiveOrders}
                receiveSearch={receiveSearch}
                setReceiveSearch={value => { setReceiveSearch(value); setReceiveCurrentPage(1); }}
                viewMode={viewMode}
                setViewMode={setViewMode}
                t={t}
                isSubmitting={isSubmitting || finding}
                receiveStats={receiveStats}
            />

            {activeSite?.id && effectiveCountry && user?.id && !operationsReviewRoles.includes(user.role) && <BlindReceiptReview site={activeSite.id} country={effectiveCountry} actor={user.id} role={user.role} t={t} onSaved={async () => { refreshJobs(); await refreshReceivingData(['orders']); }} />}
            {/* CONTENT AREA */}
            {viewMode === 'Process' && activePO && <div className="ui-panel flex flex-wrap items-center justify-between gap-2 p-3">
                <p role="status" className="break-words font-semibold">{t('warehouse.poNumber')} {activePO.poNumber || activePO.po_number} · {activePO.supplierName}</p>
                <button type="button" className="ui-btn ui-btn-secondary min-h-11" disabled={finding || isSubmitting} onClick={() => {
                    clearPO();
                    setReceiveSearch('');
                    focusWithoutScroll(scanInputRef.current, true);
                }}>{t('warehouse.receivingClearOrder')}</button>
            </div>}
            {choice && <ReceivingScanOrderPicker orders={choice.orders} busy={finding} choose={po => void chooseOrder(po)} close={dismissChoice} t={t} />}
            {viewMode === 'Process' ? (
                <ReceiveList
                    loadManifest={loadManifest} isLoadingManifest={isLoadingManifest} manifestError={manifestError}
                    paginatedReceiveOrders={paginatedReceiveOrders}
                    receiveOrdersTotalPages={receiveOrdersTotalPages}
                    filteredReceiveOrdersLength={queueOrders.length}
                    selectedPOId={activePO?.id}
                    receiveCurrentPage={receiveCurrentPage}
                    setReceiveCurrentPage={setReceiveCurrentPage}
                    jobs={jobs}
                    receivedQuantities={{}}
                    setReprintItem={setReprintItem}
                    setSplitReceivingItem={setSplitReceivingItem}
                    setSplitReceivingPO={setSplitReceivingPO}
                    setSplitVariants={setSplitVariants}
                    setIsSplitReceiving={setIsSplitReceiving}
                    allProducts={allProducts}
                    finalizedSkus={finalizedSkus}
                    products={products}
                    setReviewPO={setReviewPO}
                    setShowReviewModal={setShowReviewModal}
                    t={t}
                    isSubmitting={isSubmitting}
                    itemsPerPage={RECEIVE_ITEMS_PER_PAGE}
                    user={user}
                    employees={employees}
                    onAuthenticate={async (poId: string) => {
                        if (isSubmitting) return;
                        setIsSubmitting(true);
                        try {
                            await finalizePO(poId);
                        } finally {
                            setIsSubmitting(false);
                        }
                    }}
                />
            ) : (
                <div className="min-w-0">
                    {activeSite?.id && effectiveCountry && user?.id && <ReceivingReceiptHistory site={activeSite.id} country={effectiveCountry} actor={user.id} role={user.role} t={t} />}
                    <ReceiveHistory
                        orders={orders}
                        fetchManifest={fetchManifest}
                        historicalJobs={historicalJobs}
                        resolveOrderRef={resolveOrderRef}
                        setSelectedJob={setSelectedJob}
                        setIsDetailsOpen={setIsDetailsOpen}
                        employees={employees}
                        products={products}
                        user={user}
                        addNotification={addNotification}
                        inventoryRequestsService={inventoryRequestsService}
                        wmsJobsService={wmsJobsService}
                        jobs={jobs}
                        sites={sites}
                        t={t}
                    />
                </div>
            )}

            {/* Split Receiving Modal */}
            {isSplitReceiving && splitReceivingItem && splitReceivingPO && (
                <ReceiveSplitModal
                    splitReceivingItem={splitReceivingItem}
                    splitReceivingPO={splitReceivingPO}
                    splitVariants={splitVariants}
                    setSplitVariants={setSplitVariants}
                    setIsSplitReceiving={setIsSplitReceiving}
                    setSplitReceivingItem={setSplitReceivingItem}
                    setSplitReceivingPO={setSplitReceivingPO}
                    allProducts={allProducts}
                    receivePOSplit={receivePOSplit}
                    handlePrintBatch={handlePrintBatch}
                    setReprintItem={setReprintItem}
                    isSubmitting={isSubmitting}
                    setIsSubmitting={setIsSubmitting}
                    jobs={jobs}
                    t={t}
                />
            )}

            {/* Barcode Resolution Modal */}
            {resolvingBarcode && (
                <ReceiveResolutionModal
                    resolvingBarcode={resolvingBarcode}
                    setResolvingBarcode={setResolvingBarcode}
                    products={products}
                />
            )}

            {/* Reprint Modal */}
            {reprintItem && (
                <ReceiveReprintModal
                    reprintItem={reprintItem}
                    setReprintItem={setReprintItem}
                    isSubmitting={isSubmitting}
                    handleReprintLabels={handleReprintLabels}
                    reprintSize={reprintSize}
                    setReprintSize={setReprintSize}
                    reprintFormat={reprintFormat}
                    setReprintFormat={setReprintFormat}
                    reprintOptions={reprintOptions}
                    setReprintOptions={setReprintOptions}
                    labelType={reprintLabelType}
                    setLabelType={setReprintLabelType}
                    printPriceTagAt={receivingPolicy.printPriceTagAt}
                    t={t}
                />
            )}
            {/* Review PO Modal */}
            {showReviewModal && reviewPO && (
                <ReceiveReviewModal
                    po={reviewPO}
                    jobs={jobs}
                    onClose={() => setShowReviewModal(false)}
                    onFinalize={async () => {
                        if (isSubmitting) return;
                        setIsSubmitting(true);
                        try {
                            await finalizePO(reviewPO.id);
                            setShowReviewModal(false);
                            setReviewPO(null);
                        } finally {
                            setIsSubmitting(false);
                        }
                    }}
                    isSubmitting={isSubmitting}
                    t={t}
                />
            )}

            {/* History Details Modal */}
            {isDetailsOpen && selectedJob && (
                <ReceiveDetailsModal
                    selectedItem={selectedJob}
                    onClose={() => {
                        setIsDetailsOpen(false);
                        setSelectedJob(null);
                    }}
                    resolveOrderRef={resolveOrderRef}
                    setReprintItem={setReprintItem}
                    sites={sites}
                    t={t}
                />
            )}
        </div>
    );
};
