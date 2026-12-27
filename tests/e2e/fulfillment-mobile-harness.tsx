import { ReceivingWorkbenchHarness } from './receiving-workbench-harness';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PickScanner } from '../../components/fulfillment/pick/PickScanner';
import { PutawayScanner } from '../../components/fulfillment/putaway/PutawayScanner';
import { ReceiveHeader } from '../../components/fulfillment/receive/ReceiveHeader';
import { StoreInventoryClosing } from '../../components/fulfillment/count/StoreInventoryClosing';
import { PickHeader } from '../../components/fulfillment/pick/PickHeader';
import { PickList } from '../../components/fulfillment/pick/PickList';
import { PackHeader } from '../../components/fulfillment/pack/PackHeader';
import { PackList } from '../../components/fulfillment/pack/PackList';
import { PutawayHeader } from '../../components/fulfillment/putaway/PutawayHeader';
import { PutawayList } from '../../components/fulfillment/putaway/PutawayList';
import { ReceiveList } from '../../components/fulfillment/receive/ReceiveList';
import { ScannerJobList } from '../../components/fulfillment/components/ScannerJobList';
import { ReturnsHeader } from '../../components/fulfillment/returns/ReturnsHeader';
import { ReturnsIntakeForm } from '../../components/fulfillment/returns/ReturnsIntakeForm';
import { WasteHeader } from '../../components/fulfillment/waste/WasteHeader';
import { WasteLog } from '../../components/fulfillment/waste/WasteLog';
import { WasteHistory } from '../../components/fulfillment/waste/WasteHistory';
import { AssignLabelHub } from '../../components/fulfillment/assign/AssignLabelHub';
import { AssignJobCard } from '../../components/fulfillment/assign/AssignJobCard';
import { DockAssignModal } from '../../components/fulfillment/docks/components/DockAssignModal';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { CountHeader } from '../../components/fulfillment/count/CountHeader';
import { CountOperations } from '../../components/fulfillment/count/CountOperations';
import { CountHistory } from '../../components/fulfillment/count/CountHistory';
import { ReplenishHeader } from '../../components/fulfillment/replenish/ReplenishHeader';
import { ReplenishList } from '../../components/fulfillment/replenish/ReplenishList';
import { DriverHeader } from '../../components/fulfillment/drivers/DriverHeader';
import { DriverJobBoard } from '../../components/fulfillment/drivers/DriverJobBoard';
import { DocksInboundView } from '../../components/fulfillment/docks/DocksInboundView';
import { OutboundDockCard } from '../../components/fulfillment/docks/components/OutboundDockCard';
import { TransferHeader } from '../../components/fulfillment/transfer/TransferHeader';
import { TransferActiveList } from '../../components/fulfillment/transfer/TransferActiveList';
import { DocksOutboundHistory } from '../../components/fulfillment/docks/DocksOutboundHistory';
import type { ReturnSale } from '../../services/fulfillment-returns.service';
import type { WMSCountSession } from '../../services/wms-counts.service';
import type { Product, PurchaseOrder, Site, StockMovement, WMSJob } from '../../types';
import '../../index.css';

const labels: Record<string, string> = {
    'warehouse.process': 'Active operational queue',
    'warehouse.history': 'Completed task history',
    'warehouse.putaway.process': 'Active putaway tasks',
    'warehouse.putaway.history': 'Completed putaway history',
    'warehouse.putaway.search': 'Search putaway jobs by product or reference',
    'warehouse.selectJob': 'Select an available fulfillment job',
    'warehouse.scannerAssignedTo': 'Assigned to {name}',
    'warehouse.scannerItemsCount': '{count} items',
    'warehouse.scannerFrom': 'From {site}',
};
const t = (key: string) => labels[key] || key.split('.').at(-1) || key;
const job = {
    id: 'job-1', type: 'PICK', priority: 'Normal', sourceSiteId: 'site-1',
    assignedTo: 'Very Long Employee Name Across Two Lines',
    lineItems: [{ sku: 'ETBB002' }],
} as WMSJob;
const sites = [{ id: 'site-1', name: 'Adama Regional Warehouse and Distribution Center with Extended Location Name' }] as Site[];
const longJob = { ...job, id: 'job-long', jobNumber: 'PICK-VERY-LONG-REFERENCE-ET-2026-001', destSiteId: 'site-1', items: 21 } as WMSJob;
const sale: ReturnSale = {
    id: 'sale-1', siteId: 'site-1', countryCode: 'ET', currency: 'ETB', total: 1500,
    receiptNumber: 'ADD-VERY-LONG-RECEIPT-REFERENCE-2026-001',
    items: [{ id: 'item-1', productId: 'product-1', name: 'Extra Long Baby Formula Product Name for the Narrowest Mobile Return Screen', quantity: 12, price: 1500 }],
};
const product = {
    id: 'product-1', name: 'Extra Long Baby Formula Product Name for the Narrowest Mobile Replenishment Screen',
    sku: 'ET-VERY-LONG-BABY-FORMULA-SKU-2026-001', location: 'FORWARD-PICK-VERY-LONG-LOCATION-ABC',
    stock: 0, minStock: 12, maxStock: 100,
} as Product;
const wasteProduct = { ...product, siteId: 'site-1', price: 1200, stock: 12 } as Product;
const wasteMovement = { id: 'movement-very-long-2026-001', siteId: 'site-1', productId: wasteProduct.id,
    productName: wasteProduct.name, type: 'OUT', quantity: 2, date: '2026-11-13T10:00:00Z',
    performedBy: 'warehouse-worker', reason: 'Waste: Expired' } as StockMovement;
const countMovement = { ...wasteMovement, id: 'COUNT-VERY-LONG-MOVEMENT-2026-001', reason: 'Cycle Count adjustment' } as StockMovement;
const countSession: WMSCountSession = {
    id: 'count-1', siteId: 'site-1', countryCode: 'ET', countType: 'Cycle', status: 'Active',
    items: [{ productId: product.id, name: product.name, sku: product.sku, location: product.location || null,
        countedQty: null, status: 'Pending', hasVariance: false, recountsDone: 0, canCount: true }],
};
const readyJob = { ...longJob, id: 'dispatch-1', type: 'DISPATCH', transferStatus: 'Packed', location: 'Dock D1' } as WMSJob;
const dockOrder = { id: 'order-1', siteId: 'site-1', poNumber: 'PO-VERY-LONG-REFERENCE-2026-001',
    supplierName: 'Regional Fresh Produce Cooperative with Extended Supplier Name', status: 'Approved', expectedDelivery: '2026-11-13', dockSlot: '' } as PurchaseOrder;
const receivedOrder = { ...dockOrder, status: 'Received', receivedAt: '2026-11-13T10:00:00Z' } as PurchaseOrder;
const completedDispatch = { ...readyJob, status: 'Completed', transferStatus: 'Received', updatedAt: '2026-11-13T10:00:00Z' } as WMSJob;
const transferJob = { ...longJob, id: 'transfer-1', type: 'TRANSFER', transferStatus: 'Requested', status: 'Pending', createdAt: '2026-11-13T10:00:00Z' } as WMSJob;
const pickJob = { ...longJob, id: 'pick-list-1', type: 'PICK', status: 'In-Progress', lineItems: [
    { productId: 'product-1', name: product.name, sku: product.sku, expectedQty: 4, pickedQty: 1, status: 'Picked' },
    { productId: 'product-2', name: 'Coffee', sku: 'ET-COFFEE', expectedQty: 2, pickedQty: 0, status: 'Pending' },
] } as WMSJob;
const packJob = { ...pickJob, id: 'pack-list-1', type: 'PACK', status: 'Pending', priority: 'Critical' } as WMSJob;
const putawayJob = { ...pickJob, id: 'putaway-list-1', type: 'PUTAWAY', orderRef: 'PO-VERY-LONG-REFERENCE-2026-001', location: '', assignedTo: '', priority: 'Critical' } as WMSJob;
const receiveOrder = { ...dockOrder, lineItems: [{ productId: product.id, productName: product.name, sku: product.sku, quantity: 12, receivedQty: 0, unit: 'each' }] } as PurchaseOrder;

const receivingQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Harness() {
    const { t: localeT } = useLanguage();
    const scanRef = React.useRef<HTMLInputElement>(null);
    const [mode, setMode] = useState<'Process' | 'History'>('Process');
    const [filter, setFilter] = useState<'all' | 'pending' | 'in-progress' | 'completed'>('all');
    const [search, setSearch] = useState('');
    const [filterOpen, setFilterOpen] = useState(false);
    const [openedTransfer, setOpenedTransfer] = useState('');
    const [openedQueueJob, setOpenedQueueJob] = useState('');
    const [expandedReplenishItem, setExpandedReplenishItem] = useState<string | null>(null);
    const [openedWasteMovement, setOpenedWasteMovement] = useState('');
    const [openedAssignJob, setOpenedAssignJob] = useState('');
    const view = new URLSearchParams(window.location.search).get('view');
    return (
        <main className="w-full min-w-0 p-2">
            {view === 'receiving-workbench' && <QueryClientProvider client={receivingQueryClient}><ReceivingWorkbenchHarness /></QueryClientProvider>}
            {view === 'receive-scan' && <><ReceiveHeader scanInputRef={scanRef} handleGlobalScan={setOpenedQueueJob} filteredReceiveOrders={[receiveOrder]} receiveSearch={search} setReceiveSearch={setSearch} viewMode={mode} setViewMode={setMode} t={localeT} isSubmitting={false} /><output data-opened-queue-job>{openedQueueJob}</output></>}
            {view === 'pick-scan' && <PickScanner job={pickJob} currentItem={{ ...pickJob.lineItems[0], location: 'A-01-02' }} currentProduct={product} isProcessing={false} onClose={() => undefined} onScanLocation={() => undefined} onScanItem={async () => undefined} />}
            {view === 'putaway-scan' && <PutawayScanner job={putawayJob} currentItem={putawayJob.lineItems[0]} currentProduct={product} allProducts={[product]} isProcessing={false} onClose={() => undefined} onScanLocation={() => undefined} onScanItem={async () => undefined} t={localeT} />}
            {view === 'closing-report' && <QueryClientProvider client={new QueryClient()}><StoreInventoryClosing siteId="00000000-0000-4000-8000-000000000010" country="ET" viewerId="viewer" /></QueryClientProvider>}
            {view === 'pick' && <PickHeader pendingCount={3} inProgressCount={2} completedCount={1} viewMode={mode} setViewMode={setMode} t={t} pickSearch={search} setPickSearch={setSearch} />}
            {view === 'pick-list' && <><PickList filteredPickJobs={[pickJob]} paginatedPickJobs={[pickJob]} pickSortBy="priority" setPickSortBy={() => undefined} isPickSortDropdownOpen={false} setIsPickSortDropdownOpen={() => undefined} pickCurrentPage={1} setPickCurrentPage={() => undefined} pickJobsTotalPages={1} PICK_ITEMS_PER_PAGE={25} handleStartJob={job => setOpenedQueueJob(job.id)} sites={sites} employees={[]} t={localeT} /><output data-opened-queue-job>{openedQueueJob}</output></>}
            {view === 'pack' && <PackHeader viewMode={mode} setViewMode={setMode} packJobFilter={filter} setPackJobFilter={setFilter} isPackFilterDropdownOpen={filterOpen} setIsPackFilterDropdownOpen={setFilterOpen} packSortBy="priority" setPackSortBy={() => undefined} isPackSortDropdownOpen={false} setIsPackSortDropdownOpen={() => undefined} packSearch={search} setPackSearch={setSearch} t={t} filteredJobsCount={{ pending: 3, active: 2, completed: 1 }} />}
            {view === 'pack-list' && <><PackList filteredPackJobs={[packJob]} paginatedPackJobs={[packJob]} sites={sites} setSelectedPackJob={job => setOpenedQueueJob(job.id)} packCurrentPage={1} setPackCurrentPage={() => undefined} packJobsTotalPages={1} PACK_ITEMS_PER_PAGE={25} packSortBy="priority" setPackSortBy={() => undefined} isPackSortDropdownOpen={false} setIsPackSortDropdownOpen={() => undefined} t={localeT} /><output data-opened-queue-job>{openedQueueJob}</output></>}
            {view === 'putaway' && <PutawayHeader filteredJobsCount={{ pending: 3, active: 2, completed: 1 }} putawaySearch={search} setPutawaySearch={setSearch} putawayStatusFilter="All" setPutawayStatusFilter={() => undefined} putawaySortBy="priority" setPutawaySortBy={() => undefined} isPutawaySortDropdownOpen={false} setIsPutawaySortDropdownOpen={() => undefined} refreshData={() => undefined} isSubmitting={false} viewMode={mode} setViewMode={setMode} onStartScanning={() => undefined} t={t} />}
            {view === 'putaway-list' && <><div className="grid min-w-0 grid-cols-1"><PutawayList sortedPutawayJobs={[putawayJob]} paginatedPutawayJobs={[putawayJob]} putawayCurrentPage={1} putawayTotalPages={1} setPutawayCurrentPage={() => undefined} putawayItemsPerPage={25} resolveOrderRef={ref => ref || ''} employees={[]} isSubmitting={false} onShowDetails={job => setOpenedQueueJob(job.id)} t={localeT} /></div><output data-opened-queue-job>{openedQueueJob}</output></>}
            {view === 'receive-list' && <ReceiveList loadManifest={() => undefined} isLoadingManifest={() => false} manifestError={() => undefined} paginatedReceiveOrders={[receiveOrder]} receiveOrdersTotalPages={1} filteredReceiveOrdersLength={1} receiveCurrentPage={1} setReceiveCurrentPage={() => undefined} jobs={[]} receivedQuantities={{}} setReprintItem={() => undefined} setSplitReceivingItem={() => undefined} setSplitReceivingPO={() => undefined} setSplitVariants={() => undefined} setIsSplitReceiving={() => undefined} allProducts={[product]} finalizedSkus={{}} products={[product]} setReviewPO={() => undefined} setShowReviewModal={() => undefined} t={localeT} isSubmitting={false} itemsPerPage={25} />}
            {view === 'jobs' && <ScannerJobList myScannerJobs={[job]} sites={sites} formatJobId={() => 'PICK-VERY-LONG-REFERENCE-ET-2026-001'} setSelectedJob={() => undefined} setScannerStep={() => undefined} setIsScannerMode={() => undefined} t={t} />}
            {view === 'returns-header' && <ReturnsHeader returnViewMode={mode} setReturnViewMode={setMode} returnStep="Review" />}
            {view === 'returns-intake' && <ReturnsIntakeForm sale={sale} pending={false} lookupPending={false} onLookup={async () => undefined} onClear={() => undefined} onSubmit={async () => undefined} />}
            {view === 'waste-header' && <WasteHeader wasteViewMode="Log" setWasteViewMode={() => undefined} />}
            {view === 'waste-log' && <QueryClientProvider client={new QueryClient()}><WasteLog products={[wasteProduct]} user={null} addNotification={() => undefined} /></QueryClientProvider>}
            {view === 'waste-history' && <><WasteHistory movements={[wasteMovement]} products={[wasteProduct]} setSelectedJob={item => setOpenedWasteMovement(item.id)} setIsDetailsOpen={() => undefined} /><output data-opened-waste-movement>{openedWasteMovement}</output></>}
            {view === 'labels' && <AssignLabelHub filteredProducts={[wasteProduct]} addNotification={() => undefined} zones={[]} zoneLoadState="ready" onZoneUpdate={() => undefined} user={null} activeSite={sites[0]} />}
            {view === 'assign-card' && <><AssignJobCard job={longJob} isAssigned={false} isSelected={false} setSelectedJob={job => setOpenedAssignJob(job?.id || '')} setIsDetailsOpen={() => undefined} sites={sites} employees={[]} /><output data-opened-assign-job>{openedAssignJob}</output></>}
            {view === 'dock-modal' && <DockAssignModal isOpen onClose={() => undefined} targetDock="OUTBOUND-VERY-LONG-DOCK-REFERENCE" stagingJobs={[longJob]} sites={sites} employees={[]} formatJobId={() => 'PICK-VERY-LONG-REFERENCE-ET-2026-001'} onAssignJobToDock={async () => undefined} />}
            {view === 'count-header' && <CountHeader countViewMode="Operations" setCountViewMode={() => undefined} countSessionStatus="Active" onCancelSession={() => undefined} isSubmitting={false} />}
            {view === 'count-operations' && <CountOperations products={[product]} user={null} session={countSession} isLoading={false} onStart={async () => undefined} onRecordCount={async () => undefined} onComplete={async () => undefined} addNotification={() => undefined} />}
            {view === 'count-history' && <><CountHistory movements={[countMovement]} products={[wasteProduct]} setSelectedJob={item => setOpenedQueueJob(item.id)} setIsDetailsOpen={() => undefined} /><output data-opened-queue-job>{openedQueueJob}</output></>}
            {view === 'replenish-header' && <ReplenishHeader viewMode={mode} setViewMode={setMode} filteredProducts={[product]} products={[product]} replenishSearch={search} setReplenishSearch={setSearch} replenishFilter="all" setReplenishFilter={() => undefined} isReplenishFilterDropdownOpen={false} setIsReplenishFilterDropdownOpen={() => undefined} replenishSortBy="urgency" setReplenishSortBy={() => undefined} isReplenishSortDropdownOpen={false} setIsReplenishSortDropdownOpen={() => undefined} selectedReplenishItems={new Set()} setSelectedReplenishItems={() => undefined} isSubmitting={false} setIsSubmitting={() => undefined} wmsJobsService={{}} addNotification={() => undefined} activeSite={sites[0]} />}
            {view === 'replenish-list' && <ReplenishList sortedReplenishItems={[product]} paginatedReplenishItems={[product]} replenishCurrentPage={1} replenishTotalPages={1} REPLENISH_ITEMS_PER_PAGE={10} setReplenishCurrentPage={() => undefined} selectedReplenishItems={new Set()} setSelectedReplenishItems={() => undefined} expandedReplenishItem={expandedReplenishItem} setExpandedReplenishItem={setExpandedReplenishItem} creatingReplenishTask={null} setCreatingReplenishTask={() => undefined} sales={[]} wmsJobsService={{}} addNotification={() => undefined} activeSite={sites[0]} />}
            {view === 'replenish-missing-ceiling' && <ReplenishList sortedReplenishItems={[{ ...product, maxStock: 0 }]} paginatedReplenishItems={[{ ...product, maxStock: 0 }]} replenishCurrentPage={1} replenishTotalPages={1} REPLENISH_ITEMS_PER_PAGE={10} setReplenishCurrentPage={() => undefined} selectedReplenishItems={new Set()} setSelectedReplenishItems={() => undefined} expandedReplenishItem={product.id} setExpandedReplenishItem={() => undefined} creatingReplenishTask={null} setCreatingReplenishTask={() => undefined} sales={[]} wmsJobsService={{}} addNotification={() => undefined} activeSite={sites[0]} />}
            {view === 'driver-header' && <DriverHeader t={localeT} user={null} employees={[]} activeSite={sites[0]} viewMode="Active" setViewMode={() => undefined} isSubmitting={false} refreshData={async () => undefined} activeCount={12} onDispatch={() => undefined} />}
            {view === 'driver-board' && <DriverJobBoard filteredJobs={[readyJob]} sites={sites} setSelectedJob={() => undefined} setIsDetailsOpen={() => undefined} globalSearch="" />}
            {view === 'dock-inbound' && <DocksInboundView orders={[dockOrder]} arrivals={[dockOrder]} assignDock={() => undefined} openReceiving={() => undefined} busy={false} viewMode="Process" t={localeT} />}
            {view === 'dock-outbound' && <OutboundDockCard dock="Staging" job={readyJob} destination={sites[0].name} drivers={[]} canManage={false} busy={false} onOpen={() => undefined} onAction={async () => undefined} />}
            {view === 'transfer-header' && <TransferHeader t={localeT} viewMode={mode} setViewMode={setMode} filteredJobs={[]} setShowTransferCenter={() => undefined} setTransferCenterTab={() => undefined} user={null} activeSite={sites[0]} />}
            {view === 'transfer-list' && <><TransferActiveList filteredJobs={[transferJob]} sites={sites} setSelectedJob={job => setOpenedTransfer(job?.id || '')} setIsDetailsOpen={() => undefined} t={localeT} /><output data-opened-transfer>{openedTransfer}</output></>}
            {view === 'dock-inbound-history' && <DocksInboundView orders={[receivedOrder]} arrivals={[]} assignDock={() => undefined} openReceiving={() => undefined} busy={false} viewMode="History" t={localeT} />}
            {view === 'dock-outbound-history' && <DocksOutboundHistory jobs={[completedDispatch]} sites={sites} employees={[]} setSelectedJob={() => undefined} setIsDetailsOpen={() => undefined} formatJobId={() => 'DISPATCH-VERY-LONG-REFERENCE-2026-001'} />}
        </main>
    );
}

createRoot(document.getElementById('root')!).render(<LanguageProvider><Harness /></LanguageProvider>);
