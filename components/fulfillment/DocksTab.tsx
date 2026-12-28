import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFulfillment } from './FulfillmentContext';
import { OutboundJobModal } from '../OutboundJobModal';
import { useInboundDockAssignment } from '../../hooks/useInboundDockAssignment';
import { getShipmentPhase, isInboundPurchaseOrder } from '../../utils/shipmentWorkflow';
import { getVisibleFulfillmentTabs } from '../../utils/fulfillmentTabPermissions';
import { Upload, Download } from 'lucide-react';
import { WMSJob, User, Site, PurchaseOrder, Product } from '../../types';
import { DocksOutboundView } from './docks/DocksOutboundView';
import { DocksInboundView } from './docks/DocksInboundView';

interface DocksTabProps {
    orders: PurchaseOrder[];
    jobs: WMSJob[];
    sites: Site[];
    activeSite: Site | null;
    employees: User[];
    user: User | null;
    t: (key: string, params?: Record<string, string | number>) => string;
    addNotification: (type: 'success' | 'alert' | 'info', message: string) => void;
    refreshData: () => Promise<void>;
    setActiveTab: (tab: any) => void;
    setReceivingPO: (po: PurchaseOrder) => void;
    purchaseOrdersService?: any;
    wmsJobsService: any;
    logSystemEvent?: (action: string, details: string, user: string, category: string) => void;
    generatePackLabelHTML?: (data: any, options: any) => Promise<string>;
    formatJobId: (job: WMSJob) => string;
    formatDateTime?: (date: string) => string;
    formatRelativeTime?: (date: string) => string;
    setSelectedJob: (job: WMSJob | null) => void;
    setIsDetailsOpen: (isOpen: boolean) => void;
    completeJob?: (jobId: string, employeeName: string) => Promise<any>;
    products: Product[];
}

export const DocksTab: React.FC<DocksTabProps> = ({
    orders,
    jobs,
    sites,
    activeSite,
    employees,
    user,
    t,
    addNotification,
    refreshData,
    setActiveTab,
    wmsJobsService,
    generatePackLabelHTML,
    formatJobId,
    setSelectedJob,
    setIsDetailsOpen,
    products,
}) => {
    const [params, setParams] = useSearchParams();
    const { selectedJob, isDetailsOpen } = useFulfillment();
    const canInbound = getVisibleFulfillmentTabs(user?.role).includes('RECEIVE');
    const dockCategory = canInbound && params.get('dock') !== 'outbound' ? 'INBOUND' : 'OUTBOUND';
    const setDockCategory = (category: 'INBOUND' | 'OUTBOUND') => setParams(previous => {
        const next = new URLSearchParams(previous);
        next.set('dock', category.toLowerCase());
        return next;
    }, { replace: true });
    const [viewMode, setViewMode] = useState<'Process' | 'History'>('Process');
    const assignment = useInboundDockAssignment(activeSite?.id, refreshData);
    const siteOrders = orders.filter(order => Boolean(activeSite?.id) && order.siteId === activeSite?.id);
    const outstandingOrders = siteOrders.filter(order => isInboundPurchaseOrder(order, activeSite?.id));
    const incomingTransfers = jobs.filter(job => job.type === 'TRANSFER' && job.destSiteId === activeSite?.id &&
        ['in-transit', 'awaiting-receipt'].includes(getShipmentPhase(job)));
    const assignVesselToDock = async (dockId: string, vessel: PurchaseOrder) => {
        if (assignment.isPending) return;
        try {
            await assignment.mutateAsync({ order: vessel, dock: dockId });

            addNotification('success', dockId
                ? t('warehouse.docks.bayAssigned', { reference: vessel.poNumber || 'PO', bay: dockId })
                : t('warehouse.docks.bayCleared', { reference: vessel.poNumber || 'PO' }));
        } catch (error) {
            addNotification('alert', error instanceof Error ? error.message : t('warehouse.docks.bayAssignFailed'));
        }
    };

    return (
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {/* DOCK CATEGORY SWITCHER (INBOUND / OUTBOUND) */}
                <div role="group" aria-label={t('warehouse.docks.direction')} className="ui-segmented w-full min-w-0 sm:w-auto">
                    {canInbound && <button
                        type="button"
                        onClick={() => setDockCategory('INBOUND')}
                        aria-pressed={dockCategory === 'INBOUND'}
                        className="ui-segment flex-1 min-w-0 whitespace-normal touch-manipulation"
                    >
                        <Download size={16} className="shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">{t('warehouse.docks.inboundAction')}</span>
                        <span className="ui-count shrink-0">{outstandingOrders.length + incomingTransfers.length}</span>
                    </button>}
                    <button
                        type="button"
                        onClick={() => setDockCategory('OUTBOUND')}
                        aria-pressed={dockCategory === 'OUTBOUND'}
                        className="ui-segment flex-1 min-w-0 whitespace-normal touch-manipulation"
                    >
                        <Upload size={16} className="shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">{t('warehouse.docks.dispatchAction')}</span>
                    </button>
                </div>

                {/* VIEW MODE TOGGLE */}
                <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented w-full min-w-0 sm:w-auto">
                    <button
                        type="button"
                        onClick={() => setViewMode('Process')}
                        aria-pressed={viewMode === 'Process'}
                        className="ui-segment flex-1 min-w-0 whitespace-normal touch-manipulation"
                    >
                        {t('warehouse.process')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setViewMode('History')}
                        aria-pressed={viewMode === 'History'}
                        className="ui-segment flex-1 min-w-0 whitespace-normal touch-manipulation"
                    >
                        {t('warehouse.history')}
                    </button>
                </div>
            </div>

            {dockCategory === 'INBOUND' && viewMode === 'Process' && incomingTransfers.length > 0 && (
                <section className="ui-panel min-w-0 space-y-2 p-4 sm:p-5">
                    <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">{t('warehouse.docks.incomingTransfers')}</h3>
                    {incomingTransfers.map(job => <button key={job.id} type="button"
                        disabled={getShipmentPhase(job) !== 'awaiting-receipt'}
                        onClick={() => { setSelectedJob(job); setIsDetailsOpen(true); setActiveTab('TRANSFER'); }}
                        className="flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--theme-border)] py-3 text-left text-sm text-[var(--theme-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] disabled:opacity-60">
                        <span className="min-w-0 break-words">#{formatJobId(job)} · {sites.find(site => site.id === job.sourceSiteId)?.name || t('warehouse.docks.originSite')}</span>
                        <span className="min-w-0 break-words text-[var(--theme-text-secondary)]">{getShipmentPhase(job) === 'awaiting-receipt' ? t('warehouse.docks.inspectReceive') : t('warehouse.docks.awaitingArrival')}</span>
                    </button>)}
                </section>
            )}
            {dockCategory === 'INBOUND' ? (
                <DocksInboundView
                    orders={siteOrders}
                    arrivals={outstandingOrders}
                    assignDock={assignVesselToDock}
                    openReceiving={() => setActiveTab('RECEIVE')}
                    busy={assignment.isPending}
                    viewMode={viewMode}
                    t={t}
                />
            ) : (
                <DocksOutboundView
                    jobs={jobs}
                    sites={sites}
                    user={user}
                    activeSite={activeSite}
                    employees={employees}
                    setSelectedJob={setSelectedJob}
                    setIsDetailsOpen={setIsDetailsOpen}
                    formatJobId={formatJobId}
                    refreshData={refreshData}
                    addNotification={addNotification}
                    viewMode={viewMode}
                />
            )}
            {dockCategory === 'OUTBOUND' && selectedJob && isDetailsOpen &&
                ['DISPATCH','DRIVER'].includes(selectedJob.type) && (selectedJob.sourceSiteId || selectedJob.siteId) === activeSite?.id &&
                (selectedJob.countryCode || selectedJob.country_code) === activeSite?.country && (
                <OutboundJobModal key={selectedJob.id} isOpen={isDetailsOpen} job={jobs.find(job => job.id === selectedJob.id) || selectedJob} user={user} sites={sites} products={products}
                    onClose={() => { setIsDetailsOpen(false); setSelectedJob(null); }} onRefresh={refreshData} activeTab="docks" />
            )}
        </div>
    );
};
