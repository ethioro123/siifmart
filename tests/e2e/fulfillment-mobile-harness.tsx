import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PickHeader } from '../../components/fulfillment/pick/PickHeader';
import { PackHeader } from '../../components/fulfillment/pack/PackHeader';
import { PutawayHeader } from '../../components/fulfillment/putaway/PutawayHeader';
import { ScannerJobList } from '../../components/fulfillment/components/ScannerJobList';
import { ReturnsHeader } from '../../components/fulfillment/returns/ReturnsHeader';
import { ReturnsIntakeForm } from '../../components/fulfillment/returns/ReturnsIntakeForm';
import { WasteHeader } from '../../components/fulfillment/waste/WasteHeader';
import { AssignJobCard } from '../../components/fulfillment/assign/AssignJobCard';
import { DockAssignModal } from '../../components/fulfillment/docks/components/DockAssignModal';
import { LanguageProvider } from '../../contexts/LanguageContext';
import type { ReturnSale } from '../../services/fulfillment-returns.service';
import type { Site, WMSJob } from '../../types';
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

function Harness() {
    const [mode, setMode] = useState<'Process' | 'History'>('Process');
    const [filter, setFilter] = useState<'all' | 'pending' | 'in-progress' | 'completed'>('all');
    const [search, setSearch] = useState('');
    const [filterOpen, setFilterOpen] = useState(false);
    const view = new URLSearchParams(window.location.search).get('view');
    return (
        <main className="w-full min-w-0 p-2">
            {view === 'pick' && <PickHeader pendingCount={3} inProgressCount={2} completedCount={1} viewMode={mode} setViewMode={setMode} t={t} pickSearch={search} setPickSearch={setSearch} />}
            {view === 'pack' && <PackHeader viewMode={mode} setViewMode={setMode} packJobFilter={filter} setPackJobFilter={setFilter} isPackFilterDropdownOpen={filterOpen} setIsPackFilterDropdownOpen={setFilterOpen} packSortBy="priority" setPackSortBy={() => undefined} isPackSortDropdownOpen={false} setIsPackSortDropdownOpen={() => undefined} packSearch={search} setPackSearch={setSearch} t={t} filteredJobsCount={{ pending: 3, active: 2, completed: 1 }} />}
            {view === 'putaway' && <PutawayHeader filteredJobsCount={{ pending: 3, active: 2, completed: 1 }} putawaySearch={search} setPutawaySearch={setSearch} putawayStatusFilter="All" setPutawayStatusFilter={() => undefined} putawaySortBy="priority" setPutawaySortBy={() => undefined} isPutawaySortDropdownOpen={false} setIsPutawaySortDropdownOpen={() => undefined} refreshData={() => undefined} isSubmitting={false} viewMode={mode} setViewMode={setMode} onStartScanning={() => undefined} t={t} />}
            {view === 'jobs' && <ScannerJobList myScannerJobs={[job]} sites={sites} formatJobId={() => 'PICK-VERY-LONG-REFERENCE-ET-2026-001'} setSelectedJob={() => undefined} setScannerStep={() => undefined} setIsScannerMode={() => undefined} t={t} />}
            {view === 'returns-header' && <ReturnsHeader returnViewMode={mode} setReturnViewMode={setMode} returnStep="Review" />}
            {view === 'returns-intake' && <ReturnsIntakeForm sale={sale} pending={false} lookupPending={false} onLookup={async () => undefined} onClear={() => undefined} onSubmit={async () => undefined} />}
            {view === 'waste-header' && <WasteHeader wasteViewMode="Log" setWasteViewMode={() => undefined} />}
            {view === 'assign-card' && <AssignJobCard job={longJob} isAssigned={false} isSelected={false} setSelectedJob={() => undefined} setIsDetailsOpen={() => undefined} sites={sites} employees={[]} />}
            {view === 'dock-modal' && <DockAssignModal isOpen onClose={() => undefined} targetDock="OUTBOUND-VERY-LONG-DOCK-REFERENCE" stagingJobs={[longJob]} sites={sites} employees={[]} formatJobId={() => 'PICK-VERY-LONG-REFERENCE-ET-2026-001'} onAssignJobToDock={async () => undefined} />}
        </main>
    );
}

createRoot(document.getElementById('root')!).render(<LanguageProvider><Harness /></LanguageProvider>);
