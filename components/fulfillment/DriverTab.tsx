import React, { useState, useEffect, useRef } from 'react';
import {
    Activity, ChevronDown, Search, X
} from 'lucide-react';
import { WMSJob, User, Site, Product } from '../../types';
import { useSearchParams } from 'react-router-dom';
import { getVisibleFulfillmentTabs } from '../../utils/fulfillmentTabPermissions';
import { useScopedJobHistory } from '../../hooks/useScopedJobHistory';
import { wmsJobsService as scopedJobs } from '../../services/wms-jobs.service';
import { DriversHistory } from './drivers/DriversHistory';
import { DriverHeader } from './drivers/DriverHeader';
import { DriverActiveMission } from './drivers/DriverActiveMission';
import { DriverTools } from './drivers/DriverTools';
import { DriverMetrics } from './drivers/DriverMetrics';
import { DriverJobBoard } from './drivers/DriverJobBoard';
import { DriverScanner } from './drivers/DriverScanner';
import { OutboundJobModal } from '../OutboundJobModal';
import { IncidentReportModal } from './drivers/IncidentReportModal';
import { authService } from '../../services/auth.service';
import { useDriverIncident } from '../../hooks/useDriverIncident';
import { logger } from '../../utils/logger';
import { canManageDispatch, getDriverMissions, isShipment } from '../../utils/shipmentWorkflow';


interface DriverTabProps {
    filteredJobs: WMSJob[];
    historicalJobs: WMSJob[];
    employees: any[];
    user: User | null;
    sites: Site[];
    products: Product[];
    activeSite: Site | null;
    isSubmitting: boolean;
    setIsSubmitting: (val: boolean) => void;
    refreshData: () => Promise<void>;
    refreshJobs?: () => void;
    setSelectedJob: (job: WMSJob | null) => void;
    setIsDetailsOpen: (isOpen: boolean) => void;
    isDetailsOpen: boolean;
    selectedJob: WMSJob | null;
    resolveOrderRef: (ref: string | undefined) => string;
    addNotification: (type: any, message: string) => void;
    wmsJobsService: any;
    addProduct: any;
    jobs: WMSJob[];
    t: (key: string, params?: Record<string, string | number>) => string;
    loadHistoricalJobs?: (limit?: number) => Promise<void>;
}

export const DriverTab: React.FC<DriverTabProps> = ({
    jobs,
    employees,
    user,
    sites,
    products,
    activeSite,
    isSubmitting,
    refreshData,
    refreshJobs,
    setSelectedJob,
    setIsDetailsOpen,
    isDetailsOpen,
    selectedJob,
    resolveOrderRef,
    addNotification,
    t
}) => {
    // --- DRIVER TAB STATES ---
    const [viewMode, setViewMode] = useState<'Active' | 'History'>('Active');

    const [processingJobIds, setProcessingJobIds] = useState<Set<string>>(new Set());
    const [driverScannerOpen, setDriverScannerOpen] = useState(false);
    const [chooseFromDocs, setChooseFromDocs] = useState(false);
    const [isIncidentModalOpen, setIsIncidentModalOpen] = useState(false);
    const [confirmEndShift, setConfirmEndShift] = useState(false);
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [globalSearch, setGlobalSearch] = useState('');
    const [showControlCenter, setShowControlCenter] = useState(false);

    const [, setParams] = useSearchParams();

    const currentEmployee = employees.find(employee => employee.id === user?.id ||
        (user?.email && employee.email?.toLowerCase() === user.email.toLowerCase()));
    const origin = activeSite?.id || user?.siteId;
    const country = activeSite?.country || user?.country || user?.country_code || '';
    const filteredJobs = origin && country ? getDriverMissions(jobs, user, user?.employeeId || currentEmployee?.id, origin, country) : [];
    const history = useScopedJobHistory(origin, country, user, employees, 'DRIVER');
    const loadHistory = useRef(history.loadHistoricalJobs);
    loadHistory.current = history.loadHistoricalJobs;
    useEffect(() => {
        if (viewMode === 'History' && origin && country) void loadHistory.current();
    }, [viewMode, origin, country, user?.id, user?.employeeId, user?.role]);

    const incident = useDriverIncident();
    const incidentAttempt = useRef<{signature: string; id: string} | null>(null);
    const handleReportIssue = async (data: { type: string; description: string; jobId?: string }) => {
        const signature = JSON.stringify([user?.id, data.type, data.description, data.jobId]);
        if (incidentAttempt.current?.signature !== signature) {
            incidentAttempt.current = { signature, id: crypto.randomUUID() };
        }
        const saved = await incident.mutateAsync({ requestId: incidentAttempt.current.id, ...data });
        incidentAttempt.current = null;
        addNotification('success', t(saved.routed ? 'warehouse.driverHub.incidentAssigned' : 'warehouse.driverHub.incidentQueued'));
    };

    const openShipment = (job: WMSJob) => {
        setSelectedJob(job);
        setDriverScannerOpen(false);
        setIsDetailsOpen(true);
    };
    const handleViewDocs = () => {
        if (filteredJobs.length === 1) openShipment(filteredJobs[0]);
        else if (filteredJobs.length > 1) { setChooseFromDocs(true); setDriverScannerOpen(true); }
        else addNotification('info', t('warehouse.driverHub.noActiveJob'));
    };
    const detailCandidate = selectedJob && (jobs.find(job => job.id === selectedJob.id)
        || history.historicalJobs.find(job => job.id === selectedJob.id) || selectedJob);
    const visibleDetails = detailCandidate && isShipment(detailCandidate) && (detailCandidate.sourceSiteId || detailCandidate.siteId) === origin &&
        (detailCandidate.countryCode || detailCandidate.country_code) === country &&
        (canManageDispatch(user?.role) || [user?.employeeId, currentEmployee?.id, user?.id]
            .some(id => id && (id === detailCandidate.assignedTo || id === detailCandidate.completedBy))) ? detailCandidate : null;

    const handleEndShift = () => {
        setConfirmEndShift(true);
    };

    const confirmAndSignOut = async () => {
        setIsSigningOut(true);
        try {
            await authService.signOut();
            window.location.reload();
        } catch (err) {
            logger.error('DriverTab', 'Failed to sign out at end of shift', err);
            addNotification('alert', t('warehouse.driverHub.signOutFailed'));
            setIsSigningOut(false);
            setConfirmEndShift(false);
        }
    };

    const activeJobsCount = filteredJobs.filter(j => j.status !== 'Completed').length;

    return (
        <div className="min-w-0 w-full space-y-4 sm:space-y-5 pb-4">
            {/* COMPACT DRIVER HEADER */}
            <DriverHeader
                t={t}
                user={user}
                employees={employees}
                activeSite={activeSite}
                viewMode={viewMode}
                setViewMode={setViewMode}
                isSubmitting={isSubmitting}
                refreshData={refreshData}
                activeCount={activeJobsCount}
                onDispatch={canManageDispatch(user?.role) && getVisibleFulfillmentTabs(user?.role).includes('DOCKS') ? () => setParams(previous => {
                    const next = new URLSearchParams(previous);
                    next.set('tab', 'DOCKS'); next.set('dock', 'outbound');
                    return next;
                }) : undefined}
            />

            {/* HYPER-OPTIMIZED MOBILE DASHBOARD */}
            {viewMode === 'Active' ? (
                <div className="flex flex-col gap-2 sm:gap-4">
                    {/* MOBILE COLLAPSIBLE TOGGLE */}
                    <button
                        onClick={() => setShowControlCenter(!showControlCenter)}
                        className="flex md:hidden items-center justify-between w-full p-2.5 sm:p-3.5 ui-card shadow-xs hover:bg-[var(--theme-bg-subtle)] transition-colors text-xs font-semibold text-[var(--theme-text-primary)] min-h-[44px] touch-manipulation"
                    >
                        <div className="flex items-center gap-2">
                            <Activity size={14} className="text-[var(--theme-primary)]" />
                            <span>{t('warehouse.driverHub.shiftSummaryActions')}</span>
                        </div>
                        <ChevronDown size={14} className={`text-[var(--theme-text-muted)] transition-transform duration-300 ${showControlCenter ? 'rotate-180' : ''}`} />
                    </button>

                    {/* METRICS, TOOLS & SEARCH CONTAINER */}
                    <div className={`md:flex flex-col gap-4 ${showControlCenter ? 'flex' : 'hidden md:flex'}`}>
                        {/* TOP: INLINE METRICS (Hyper-compact) */}
                        <DriverMetrics
                            t={t}
                            filteredJobs={filteredJobs}
                            historicalJobs={history.historicalJobs}
                            employees={employees}
                            user={user}
                        />

                        {/* MIDDLE: ACTION CENTER (Tight horizontal tools) */}
                        <DriverTools
                            t={t}
                            setDriverScannerOpen={open => { setChooseFromDocs(false); setDriverScannerOpen(open); }}
                            onIssue={() => setIsIncidentModalOpen(true)}
                            onDocs={handleViewDocs}
                            onEnd={handleEndShift}
                            addNotification={addNotification}
                        />

                        {confirmEndShift && (
                            <div role="alertdialog" aria-label={t('warehouse.driverHub.confirmSignOut')} className="ui-card flex flex-wrap items-center justify-between gap-3 border-[var(--theme-status-danger-border)] bg-[var(--theme-status-danger-bg)] p-3.5">
                                <p className="text-xs font-semibold text-[var(--theme-text-primary)]">{t('warehouse.driverHub.endShiftConfirmPrompt')}</p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        disabled={isSigningOut}
                                        onClick={() => void confirmAndSignOut()}
                                        className="ui-action min-h-11 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] text-xs font-semibold disabled:opacity-50"
                                    >
                                        {t('warehouse.driverHub.confirmSignOut')}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isSigningOut}
                                        onClick={() => setConfirmEndShift(false)}
                                        className="ui-action ui-action--secondary min-h-11 text-xs font-semibold disabled:opacity-50"
                                    >
                                        {t('warehouse.driverHub.cancel')}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* GLOBAL SEARCH */}
                        <div className="relative w-full">
                            <div className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none">
                                <Search className="h-4 w-4 text-[var(--theme-primary)]" />
                            </div>
                            <input
                                type="text"
                                placeholder={t('warehouse.driverHub.searchMissionsPlaceholder')}
                                aria-label={t('warehouse.driverHub.searchMissions')}
                                title={t('warehouse.driverHub.searchMissions')}
                                value={globalSearch}
                                onChange={(e) => setGlobalSearch(e.target.value)}
                                className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl pl-10 pr-10 py-2.5 text-xs text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-primary)] focus:ring-1 focus:ring-[var(--theme-primary)]/20 shadow-xs transition-colors min-h-[44px]"
                            />
                            {globalSearch && (
                                <button 
                                    onClick={() => setGlobalSearch('')}
                                    aria-label={t('warehouse.driverHub.clearSearch')}
                                    title={t('warehouse.driverHub.clearSearch')}
                                    className="absolute inset-y-0 right-3 flex items-center text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] transition-colors p-1"
                                >
                                    <X size={15} />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* BOTTOM: ACTIVE MISSION (The main focus, dense layout) */}
                    <div className="w-full">
                        <DriverActiveMission
                            t={t}
                            filteredJobs={filteredJobs}
                            employees={employees}
                            user={user}
                            sites={sites}
                            products={products}
                            setSelectedJob={setSelectedJob}
                            setIsDetailsOpen={setIsDetailsOpen}
                            processingJobIds={processingJobIds}
                            setProcessingJobIds={setProcessingJobIds}
                            refreshData={refreshData}
                            refreshJobs={refreshJobs}
                            addNotification={addNotification}
                            globalSearch={globalSearch}
                        />
                    </div>

                    {/* COLLAPSED JOB BOARD */}
                    <div className="mt-4 border-t border-[var(--theme-border)] pt-4">
                        <DriverJobBoard
                            filteredJobs={filteredJobs} sites={sites} setSelectedJob={setSelectedJob}
                            setIsDetailsOpen={setIsDetailsOpen} globalSearch={globalSearch}
                        />
                    </div>
                </div>
            ) : (
                /* FULL WIDTH SECTION: MISSION LOG (History) */
                <DriversHistory
                    t={t}
                    historicalJobs={history.historicalJobs}
                    sites={sites}
                    employees={employees}
                    resolveOrderRef={resolveOrderRef}
                    setSelectedJob={setSelectedJob}
                    setIsDetailsOpen={setIsDetailsOpen}
                    products={products}
                    user={user}
                    addNotification={addNotification}
                    loading={history.historyLoading}
                    error={history.historyError}
                    hasMore={history.historyHasMore}
                    onRetry={() => void history.loadHistoricalJobs()}
                    onLoadMore={() => void history.loadMoreHistory()}
                    loadShipment={async job => {
                        const siteId = job.sourceSiteId || job.siteId;
                        if (siteId !== origin || !country || country !== (job.countryCode || job.country_code)) return null;
                        return scopedJobs.getById(job.id, { siteId, country, type: job.type, origin: true });
                    }}
                />
            )}

            {/* DRIVER SCANNER OVERLAY */}
            {driverScannerOpen && (
                <DriverScanner jobs={filteredJobs} showChoices={chooseFromDocs} resolveOrderRef={resolveOrderRef} onClose={() => setDriverScannerOpen(false)}
                    onSelect={openShipment}
                />
            )}

            {/* SHIPMENT DETAILS MODAL */}
            {visibleDetails && (
                <OutboundJobModal
                    key={visibleDetails.id}
                    isOpen={isDetailsOpen}
                    onClose={() => {
                        setIsDetailsOpen(false);
                        setSelectedJob(null);
                    }}
                    job={visibleDetails}
                    user={user}
                    sites={sites}
                    products={products}
                    onRefresh={refreshData}
                    activeTab="driver"
                />
            )}

            {/* INCIDENT REPORT MODAL */}
            <IncidentReportModal
                t={t}
                isOpen={isIncidentModalOpen}
                onClose={() => setIsIncidentModalOpen(false)}
                user={user}
                activeJob={filteredJobs.find(job => job.id === selectedJob?.id) || (filteredJobs.length === 1 ? filteredJobs[0] : null)}
                shipments={filteredJobs}
                onReport={handleReportIssue}
            />
        </div>
    );
};
