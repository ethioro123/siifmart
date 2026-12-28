import React, { useEffect, useRef } from 'react';
import { Truck, ArrowRight } from 'lucide-react';
import type { WMSJob, Site, User } from '../../../types';
import { DocksOutboundHistory } from './DocksOutboundHistory';
import { useFulfillment } from '../FulfillmentContext';
import { OutboundDockCard } from './components/OutboundDockCard';
import { useShipmentWorkflow, type ShipmentAction } from '../../../hooks/useShipmentWorkflow';
import { canManageDispatch, DOCK_BAYS, getShipmentPhase, getShipmentUnits, isShipment } from '../../../utils/shipmentWorkflow';
import { getVisibleFulfillmentTabs } from '../../../utils/fulfillmentTabPermissions';
import { useScopedJobHistory } from '../../../hooks/useScopedJobHistory';
import { useLanguage } from '../../../contexts/LanguageContext';

interface DocksOutboundViewProps {
    jobs: WMSJob[];
    sites: Site[];
    activeSite: Site | null;
    employees: (User & { status?: string })[];
    user: User | null;
    setSelectedJob: (job: WMSJob | null) => void;
    setIsDetailsOpen: (open: boolean) => void;
    formatJobId: (job: WMSJob) => string;
    refreshData: () => Promise<void>;
    addNotification: (type: 'success' | 'alert' | 'info', message: string) => void;
    viewMode: 'Process' | 'History';
}

export const DocksOutboundView: React.FC<DocksOutboundViewProps> = ({
    jobs, sites, activeSite, employees, user, setSelectedJob, setIsDetailsOpen,
    formatJobId, refreshData, addNotification, viewMode
}) => {
    const { setActiveTab } = useFulfillment();
    const { t } = useLanguage();
    const workflow = useShipmentWorkflow(refreshData);
    const canManage = canManageDispatch(user?.role);
    const origin = activeSite?.id;
    const country = activeSite?.country || '';
    const history = useScopedJobHistory(origin, country, user, employees, 'DISPATCH');
    const loadHistory = useRef(history.loadHistoricalJobs);
    loadHistory.current = history.loadHistoricalJobs;
    const scoped = jobs.filter(job => isShipment(job) && Boolean(origin) && (job.sourceSiteId || job.siteId) === origin && (job.countryCode || job.country_code) === country);
    const staged = scoped.filter(job => getShipmentPhase(job) === 'ready');
    const inTransit = scoped.filter(job => getShipmentPhase(job) === 'in-transit');
    const drivers = employees.filter(employee => employee.role === 'driver' && employee.siteId === origin && employee.status?.toLowerCase() === 'active');
    useEffect(() => { if (viewMode === 'History' && origin && country) void loadHistory.current(); }, [viewMode, origin, country, user?.id, user?.role]);
    const open = (job: WMSJob) => { setSelectedJob(job); setIsDetailsOpen(true); };
    const run = async (job: WMSJob, action: ShipmentAction) => {
        try {
            await workflow.mutateAsync({ job, action });
            addNotification('success', action.type === 'depart' ? t('warehouse.docks.shipmentReleased') : t('warehouse.docks.dispatchUpdated'));
        } catch (error) {
            addNotification('alert', error instanceof Error ? error.message : t('warehouse.docks.dispatchFailed'));
        }
    };

    if (viewMode === 'History') return <DocksOutboundHistory jobs={history.historicalJobs} sites={sites} employees={employees}
        loading={history.historyLoading} error={history.historyError} hasMore={history.historyHasMore}
        onRetry={() => void history.loadHistoricalJobs()} onLoadMore={() => void history.loadMoreHistory()}
        setSelectedJob={setSelectedJob} setIsDetailsOpen={setIsDetailsOpen} formatJobId={formatJobId} />;

    return <div className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--theme-text-secondary)]">
            <p className="min-w-0 break-words">{t('warehouse.docks.dispatchSteps')}</p>
            {getVisibleFulfillmentTabs(user?.role).includes('DRIVER') && <button type="button" onClick={() => setActiveTab('DRIVER')} className="ui-action ui-action--secondary min-h-11">{t('warehouse.docks.driverDeliveries')} <ArrowRight size={16} aria-hidden="true" /></button>}
        </div>
        <section className="ui-panel min-w-0 p-4 sm:p-5" aria-label={t('warehouse.docks.dispatchQueue')}>
            <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">{t('warehouse.docks.readyForDispatch', { count: staged.length })}</h3>
            {staged.length === 0 && <p className="mt-4 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.noReadyShipments')}</p>}
            <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
                {staged.map(job => <OutboundDockCard key={job.id} dock={DOCK_BAYS.find(bay => job.location === `Dock ${bay}`) || 'Staging'} job={job}
                    destination={sites.find(site => site.id === job.destSiteId)?.name || t('warehouse.docks.customer')}
                    occupiedDocks={staged.filter(other => other.id !== job.id).map(other => other.location || '')}
                    drivers={drivers} canManage={canManage} busy={workflow.isPending} onOpen={open} onAction={run} />)}
            </div>
        </section>
        <section className="ui-panel min-w-0 p-4 sm:p-5">
            <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">{t('warehouse.docks.onTheRoad', { count: inTransit.length })}</h3>
            {inTransit.length === 0 && <p className="mt-4 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.noInTransit')}</p>}
            {inTransit.map(job => <button key={job.id} type="button" onClick={() => open(job)}
                className="flex min-h-14 w-full min-w-0 items-center gap-3 border-t border-[var(--theme-border)] py-3 text-left text-sm text-[var(--theme-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">
                <Truck size={18} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                <span className="flex-1 min-w-0 break-words"><span className="block font-mono font-semibold">#{formatJobId(job)}</span><span className="text-[var(--theme-text-secondary)]">{sites.find(site => site.id === job.destSiteId)?.name || t('warehouse.docks.customer')} · {job.deliveryMethod === 'External' ? job.externalCarrierName : employees.find(employee => employee.id === job.assignedTo)?.name || t('warehouse.docks.assignedDriver')}</span></span>
                <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
            </button>)}
        </section>
    </div>;
};
