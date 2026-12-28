import React, { useState, useMemo, useEffect } from 'react';
import { History as HistoryIcon, Search, Package, Archive, Undo2, UserCheck } from 'lucide-react';
import Pagination from '../../shared/Pagination';
import { WMSJob, Site, Product } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { formatDateTime } from '../../../utils/formatting';
import { formatDisplayEmployeeId } from '../../../utils/employeeIdGenerator';
import { ReturnToWarehouseModal } from '../returns/ReturnToWarehouseModal';
import { canManageDispatch, isShipment, getShipmentPhase, remainingUndeliveredReturnQuantity } from '../../../utils/shipmentWorkflow';
import { resolveFulfillmentWorker } from '../../../utils/fulfillmentUserResolver';

interface DriversHistoryProps {
    t: (key: string) => string;
    historicalJobs: WMSJob[]; sites: Site[]; employees: any[]; resolveOrderRef: (ref: string | undefined) => string;
    setSelectedJob: (job: WMSJob) => void; setIsDetailsOpen: (isOpen: boolean) => void;
    products: Product[]; user: any; addNotification: (type: string, message: string) => void;
    loading?: boolean; error?: boolean; hasMore?: boolean;
    onRetry?: () => void; onLoadMore?: () => void;
    loadShipment?: (job: WMSJob) => Promise<WMSJob | null>;
}

const ITEMS_PER_PAGE = 20;

export const DriversHistory: React.FC<DriversHistoryProps> = ({
    t,
    historicalJobs, sites, employees = [], resolveOrderRef, setSelectedJob, setIsDetailsOpen, products, user, addNotification, loading, error, hasMore, onRetry, onLoadMore, loadShipment
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    useEffect(() => setCurrentPage(1), [searchQuery]);
    const [returnJob, setReturnJob] = useState<WMSJob | null>(null);
    const [loadingReturn, setLoadingReturn] = useState(false);
    const openReturn = async (job: WMSJob) => {
        setLoadingReturn(true);
        try {
            const detail = loadShipment ? await loadShipment(job) : job;
            if (!detail) throw new Error('Shipment unavailable');
            setReturnJob(detail);
        } catch {
            addNotification('alert', t('warehouse.docks.historyUnavailable'));
        } finally {
            setLoadingReturn(false);
        }
    };

    const currentEmployee = useMemo(() => employees.find(e => (user?.email && e.email === user.email) || (user?.name && e.name?.toLowerCase() === user.name.toLowerCase()) || ((user as any)?.employeeId && e.id === (user as any).employeeId) || e.id === user?.id), [employees, user]);
    const filteredHistory = useMemo(() => {
        const canSeeGlobalQueue = canManageDispatch(user?.role);
        const employeeId = user?.employeeId || currentEmployee?.id || user?.id;

        const filteredByTypeAndRole = historicalJobs.filter((j: WMSJob) => {
            if (!isShipment(j) || j.deliveryMethod === 'External' || !['awaiting-receipt','closed'].includes(getShipmentPhase(j))) return false;
            if (j.status === 'Cancelled' || j.transferStatus === 'Cancelled' || j.transferStatus === 'Rejected') return false;
            const isRoleMatch = canSeeGlobalQueue || Boolean(employeeId && (j.assignedTo === employeeId || j.completedBy === employeeId));
            return isRoleMatch;
        });

        const mapped = filteredByTypeAndRole.map(j => {
            const rawUserId = j.completedBy;
            const resolvedWorker = resolveFulfillmentWorker({
                userId: rawUserId,
                recordedOnly: true, missingLabel: t('warehouse.unknownWorker'),
                job: j,
                employees,
                sites,
                currentUser: user,
                siteId: j.siteId || (j as any).site_id
            });

            return {
                ...j,
                resolvedUser: {
                    name: resolvedWorker.name,
                    displayId: resolvedWorker.code || resolvedWorker.displayId
                }
            };
        });

        if (!searchQuery) {
            return mapped;
        }

        const q = searchQuery.trim().toLowerCase();
        return mapped.filter(j => {
            const cleanJobId = formatJobId(j).toLowerCase();
            const orderRefStr = (j.orderRef || '').toLowerCase();
            const orderRefResolvedStr = resolveOrderRef ? (resolveOrderRef(j.orderRef) || '').toLowerCase() : '';
            const workerName = (j.resolvedUser?.name || '').toLowerCase();
            const workerId = (j.resolvedUser?.displayId || '').toLowerCase();
            const noteStr = (j.notes || '').toLowerCase();
            const statusStr = (j.status || '').toLowerCase();
            const jobNum = (j.jobNumber || (j as any).job_number || '').toLowerCase();

            // Search product names and SKUs
            const items = j.lineItems || (j as any).line_items || [];
            const matchesItems = j.dispatchSummary?.productSearch.toLowerCase().includes(q) || items.some((item: any) =>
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
                workerId.includes(q) ||
                noteStr.includes(q) ||
                statusStr.includes(q) ||
                jobNum.includes(q) ||
                j.trackingNumber?.toLowerCase().includes(q) ||
                matchesItems
            );
        });
    }, [historicalJobs, searchQuery, resolveOrderRef, currentEmployee, employees, user, sites, t]);

    const totalPages = Math.ceil(filteredHistory.length / ITEMS_PER_PAGE);
    const page = Math.min(currentPage, Math.max(1, totalPages));
    const paginatedHistory = filteredHistory.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

    return (
        <div className="ui-card p-4 sm:p-6 mb-6 shadow-xs">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[var(--theme-primary)]/10 text-[var(--theme-primary)] border border-[var(--theme-primary)]/20 flex items-center justify-center shrink-0">
                        <HistoryIcon size={18} />
                    </div>
                    <div>
                        <h4 className="text-base sm:text-lg font-bold text-[var(--theme-text-primary)] tracking-tight">{t('warehouse.driverHub.jobHistory')}</h4>
                        <div className="flex items-center gap-2 mt-0.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-[var(--theme-primary)]" />
                            <p className="text-xs text-[var(--theme-text-secondary)] font-medium">{t('warehouse.driverHub.pastAssignments')}</p>
                        </div>
                    </div>
                </div>
                <div className="relative w-full sm:w-80">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)] pointer-events-none">
                        <Search size={16} />
                    </div>
                    <input
                        type="text"
                        placeholder={t('warehouse.driverHub.searchHistory')}
                        aria-label={t('warehouse.driverHub.searchHistory')}
                        title={t('warehouse.driverHub.searchHistory')}
                        value={searchQuery}
                        onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                        className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl pl-10 pr-3.5 py-2.5 text-xs text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-primary)] focus:ring-1 focus:ring-[var(--theme-primary)]/20 transition-colors placeholder:text-[var(--theme-text-muted)] min-h-[44px]"
                    />
                </div>
            </div>

            <div className="space-y-3">
                {loading && <p role="status">{t('warehouse.recoveryLoading')}</p>}
                {error && <div role="alert">{t('warehouse.docks.historyUnavailable')} <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={onRetry}>{t('warehouse.recoveryRetry')}</button></div>}
                {paginatedHistory.length > 0 ? (
                    <div className="space-y-3">
                        {paginatedHistory.map((job) => {
                            const destSite = sites.find(s => s.id === job.destSiteId);
                            return (
                                <div
                                    key={job.id}
                                    className="flex flex-col md:flex-row items-start md:items-center gap-3 md:gap-6 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card)] border border-[var(--theme-border)] hover:border-[var(--theme-primary)]/30 rounded-2xl p-4 transition-colors cursor-pointer shadow-xs w-full min-h-[52px] touch-manipulation"
                                >
                                    <div className="w-full md:w-44 flex flex-col justify-center shrink-0">
                                        <button type="button" className="min-h-11 text-start text-xs font-mono font-semibold text-[var(--theme-primary)] break-all"
                                            onClick={() => { setSelectedJob(job); setIsDetailsOpen(true); }}>#{formatJobId(job)}</button>
                                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">{job.completedAt || job.deliveredAt
                                            ? <time dateTime={job.completedAt || job.deliveredAt}>{formatDateTime(job.completedAt || job.deliveredAt, { showTime: true, includeYear: true })}</time>
                                            : t('warehouse.completionTimeUnrecorded')}</p>
                                    </div>

                                    <div className="hidden md:block h-10 w-px bg-[var(--theme-border)]" />

                                    <div className="flex-1 flex items-center gap-3 min-w-0 w-full">
                                        <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] flex items-center justify-center shrink-0">
                                            <Package size={16} className="text-[var(--theme-text-muted)]" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-[11px] text-[var(--theme-text-secondary)] font-medium mb-0.5">{t('warehouse.driverHub.destination')}</p>
                                            <h6 className="text-sm font-semibold text-[var(--theme-text-primary)] tracking-tight break-words">{destSite?.name || t('warehouse.driverHub.customer')}</h6>
                                            <div className="flex items-center gap-1.5 mt-1 text-xs text-[var(--theme-text-secondary)]">
                                                <UserCheck size={13} className="text-[var(--theme-primary)] shrink-0" />
                                                <span className="min-w-0 break-words">
                                                    {t('warehouse.driverHub.arrivalRecordedBy')}: {job.resolvedUser?.name || t('warehouse.unknownWorker')}{job.resolvedUser?.displayId ? ` (${job.resolvedUser.displayId})` : ''}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-3 sm:gap-4 w-full md:w-auto justify-between md:justify-end border-t md:border-t-0 border-[var(--theme-border)] pt-2.5 md:pt-0 mt-1 md:mt-0">
                                        <div className="text-left md:text-right">
                                            <p className="text-[11px] text-[var(--theme-text-secondary)] font-medium mb-0.5">{t('warehouse.driverHub.totalItems')}</p>
                                            <div className="flex items-center gap-1.5 justify-start md:justify-end">
                                                <span className="text-base font-bold font-mono tabular-nums text-[var(--theme-text-primary)]">{job.items || 0}</span>
                                                <span className="text-xs text-[var(--theme-text-secondary)]">{t('warehouse.driverHub.units')}</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] px-2.5 py-1 rounded-full">
                                            <div className="w-1.5 h-1.5 rounded-full bg-[var(--theme-status-success-bg)]" />
                                            <span className="text-xs text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] font-semibold">{t(job.transferStatus === 'Partially Delivered' ? 'warehouse.docks.statusPartialArrival' : 'warehouse.docks.statusFullArrival')}</span>
                                        </div>

                                        {job.status === 'Completed' && job.transferStatus === 'Partially Delivered' && job.completedBy && job.completedAt &&
                                            (job.dispatchSummary?.hasUndelivered ?? job.lineItems.some(item => remainingUndeliveredReturnQuantity(item) > 0)) && (
                                            <button
                                                disabled={loadingReturn}
                                                onClick={() => void openReturn(job)}
                                                className="flex items-center gap-1.5 bg-[var(--theme-status-warning-bg)] bg-[var(--theme-status-warning-bg)] px-3.5 py-2 rounded-xl border border-[var(--theme-status-warning-border)] transition-all text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] shadow-xs active:scale-[0.98] min-h-[44px] touch-manipulation font-semibold text-xs"
                                            >
                                                <Undo2 size={14} />
                                                <span>{t('warehouse.driverHub.return')}</span>
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : !loading && !error && (
                    <div className="text-center py-16 bg-[var(--theme-bg-subtle)] rounded-2xl border border-dashed border-[var(--theme-border)]">
                        <div className="p-4 bg-[var(--theme-bg-card)] rounded-2xl w-fit mx-auto mb-3 border border-[var(--theme-border)]">
                            <Archive className="text-[var(--theme-text-muted)]" size={32} />
                        </div>
                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider">{t('warehouse.driverHub.logEmpty')}</h3>
                        <p className="text-[11px] text-[var(--theme-text-muted)] uppercase tracking-wider mt-1">{t('warehouse.driverHub.archiveEmpty')}</p>
                    </div>
                )}
                {filteredHistory.length > ITEMS_PER_PAGE && (
                    <div className="pt-4">
                        <Pagination currentPage={page} totalPages={totalPages} totalItems={filteredHistory.length} itemsPerPage={ITEMS_PER_PAGE} onPageChange={setCurrentPage} isLoading={false} itemName="records" />
                    </div>
                )}
            </div>
            {hasMore && !error && <button type="button" disabled={loading} className="ui-action ui-action--secondary min-h-11" onClick={onLoadMore}>{t('warehouse.historyMore')}</button>}
            {returnJob && <ReturnToWarehouseModal job={returnJob} products={products} user={user} onClose={() => setReturnJob(null)} addNotification={addNotification} />}
        </div>
    );
};
