import { logger } from '../../../utils/logger';
import { matchesReceivingJob } from '../../../utils/purchaseOrderReceiving';
import React, { useState, useMemo, useEffect } from 'react';
import { History as HistoryIcon, Search, ChevronRight, User, Calendar, Clock, PackageCheck, Box, ReceiptText, Undo2 } from 'lucide-react';
import Pagination from '../../shared/Pagination';
import { WMSJob, PurchaseOrder, Product } from '../../../types';
import { formatDateTime } from '../../../utils/formatting';
import { formatDisplayEmployeeId } from '../../../utils/employeeIdGenerator';
import { resolveFulfillmentWorker } from '../../../utils/fulfillmentUserResolver';

import { ReturnToWarehouseModal } from '../returns/ReturnToWarehouseModal';
import { getSellUnit } from '../../../utils/units';
import { convertToSellableUnits } from '../useReceiving';
import { buildPartialReceiveEntries, canViewReceiveVariance } from './partialReceiveHistory';

interface ReceiveHistoryProps {
    orders: PurchaseOrder[];
    fetchManifest?: (po: PurchaseOrder) => Promise<PurchaseOrder>;
    historicalJobs: WMSJob[];
    resolveOrderRef: (ref: string) => string;
    setSelectedJob: (job: any) => void;
    setIsDetailsOpen: (isOpen: boolean) => void;
    employees: any[];
    products: Product[];
    user: any;
    addNotification: (type: string, message: string) => void;
    inventoryRequestsService: any;
    wmsJobsService?: any;
    jobs?: WMSJob[];
    sites: any[];
    t: (key: string, params?: Record<string, string | number>) => string;
}

const RECEIVE_HISTORY_PER_PAGE = 12;
const RECEIVE_HISTORY_PER_PAGE_MOBILE = 2;

export const ReceiveHistory: React.FC<ReceiveHistoryProps> = ({
    orders,
    fetchManifest,
    historicalJobs,
    resolveOrderRef,
    setSelectedJob,
    setIsDetailsOpen,
    employees,
    products,
    user,
    addNotification,
    inventoryRequestsService,
    wmsJobsService,
    jobs = [],
    sites,
    t
}) => {
    const [search, setSearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [returnJob, setReturnJob] = useState<WMSJob | null>(null);
    const [loadingReturn, setLoadingReturn] = useState(false);
    const [returnType, setReturnType] = useState<'warehouse' | 'procurement'>('warehouse');
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        const mq = window.matchMedia('(max-width: 767px)');
        setIsMobile(mq.matches);
        const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
        mq.addEventListener('change', handler);
        return () => mq.removeEventListener('change', handler);
    }, []);

    const perPage = isMobile ? RECEIVE_HISTORY_PER_PAGE_MOBILE : RECEIVE_HISTORY_PER_PAGE;

    const filteredHistory = useMemo(() => {
        const employeeId = user?.employeeId || employees.find(e => e.id === user?.id || (user?.email && e.email === user.email))?.id || user?.id;
        const isStaffWithLimitedAccess = !['country_managing_director', 'warehouse_manager', 'group_ceo', 'dispatcher', 'inventory_specialist'].includes(user?.role || '');

        const receivedOrders = orders.filter(o => {
            return o.status === 'Received' || (o.status as string) === 'Closed';
        }).flatMap(o => {
            const matchingJob = [...historicalJobs, ...jobs].filter(j => matchesReceivingJob(o, j) && j.status === 'Completed')
                .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))[0];
            if (isStaffWithLimitedAccess && matchingJob?.completedBy !== employeeId) return [];
            if (matchingJob && historicalJobs.some(j => j.id === matchingJob.id)) return [];
            const resolvedWorker = resolveFulfillmentWorker({
                userId: matchingJob?.completedBy || o.receivedBy, recordedOnly: true,
                missingLabel: t('warehouse.unknownWorker'), employees, currentUser: user
            });
            const resolvedUser = {
                name: resolvedWorker.name,
                displayId: resolvedWorker.code || resolvedWorker.displayId
            };

            let displayQty = '';
            let qtyItems = o.lineItems || [];
            if (qtyItems.length === 1) {
                const li = qtyItems[0];
                const baseQty = li.receivedQty ?? li.quantity_received ?? 0;
                const unitDef = getSellUnit(li.unit);
                const sizeNum = parseFloat(li.size || '') || 0;
                if ((unitDef.category === 'weight' || unitDef.category === 'volume') && sizeNum > 0) {
                    displayQty = `${baseQty} × ${sizeNum}${unitDef.shortLabel.toLowerCase()}`;
                } else {
                    displayQty = `${baseQty}${unitDef.code !== 'UNIT' ? ' ' + unitDef.shortLabel.toUpperCase() : ''}`;
                }
            } else if (qtyItems.length > 0) {
                displayQty = `${qtyItems.length} ${t('warehouse.itemPlural')}`;
            }

            return {
                id: o.id,
                reference: o.poNumber || o.po_number || o.id.slice(0, 8),
                type: 'PO',
                actionType: t('warehouse.manifestFinalized'),
                status: o.status,
                subtitle: (o.lineItems || []).length === 1
                    ? (o.lineItems[0].productName || (o.lineItems[0] as any).name || o.supplierName)
                    : (o.lineItems || []).length > 1
                        ? `${o.lineItems[0].productName || (o.lineItems[0] as any).name} + ${(o.lineItems || []).length - 1} ${t('warehouse.more')}`
                        : o.supplierName,
                date: matchingJob?.completedAt || '',
                resolvedUser,
                items: (o.lineItems || []).length,
                rawData: o,
                // Only show SKU if it's a single-item PO to avoid ambiguity
                sku: (o.lineItems || []).length === 1 ? o.lineItems?.[0]?.sku : undefined,
                displayQty
            };
        });

        // Only show RECEIVE jobs here — PUTAWAY has its own history tab
        const relevantJobs = historicalJobs.filter(j => {
            if (j.type !== 'RECEIVE') return false;
            if (isStaffWithLimitedAccess && j.completedBy !== employeeId) return false;
            return true;
        }).map(j => {
            const worker = resolveFulfillmentWorker({
                userId: j.completedBy, recordedOnly: true, missingLabel: t('warehouse.unknownWorker'),
                employees, currentUser: user
            });
            const resolvedUser = { name: worker.name, displayId: worker.code };

            let displayQty = '';
            let qtyItems = j.lineItems || [];
            if (qtyItems.length === 1) {
                const li = qtyItems[0];
                const baseQty = li.expectedQty || li.quantity || 0;
                const unitDef = getSellUnit(li.unit);
                const sizeNum = parseFloat((li as any).size || '') || 0;
                if ((unitDef.category === 'weight' || unitDef.category === 'volume') && sizeNum > 0) {
                    displayQty = `${baseQty} × ${sizeNum}${unitDef.shortLabel.toLowerCase()}`;
                } else {
                    displayQty = `${baseQty}${unitDef.code !== 'UNIT' ? ' ' + unitDef.shortLabel.toUpperCase() : ''}`;
                }
            } else if (j.items || qtyItems.length > 0) {
                displayQty = `${j.items || qtyItems.length} ${t('warehouse.itemPlural')}`;
            }

            return {
                id: j.id,
                reference: resolveOrderRef(j.orderRef) || j.jobNumber || j.id.slice(0, 8),
                type: 'JOB',
                actionType: j.type === 'PUTAWAY' ? (t('warehouse.stockPutaway') || 'Stock Putaway') : t('warehouse.itemsReceived'),
                status: j.status,
                subtitle: j.lineItems?.[0]?.name || j.notes || 'Inbound Receipt',
                date: j.completedAt || '',
                resolvedUser,
                items: j.items || j.lineItems?.length || 0,
                rawData: j,
                sku: j.lineItems?.[0]?.sku,
                displayQty
            };
        });

        // One entry per receive batch for POs still open; ordered qty/variance only for review roles
        const showVariance = canViewReceiveVariance(user?.role);
        const partialEntries = buildPartialReceiveEntries(orders, [jobs, historicalJobs], showVariance)
            .filter(e => !isStaffWithLimitedAccess || [user?.id, user?.email, user?.name].filter(Boolean).includes((e.job as any).createdBy))
            .map(e => {
                const w = resolveFulfillmentWorker({
                    userId: e.job.createdBy, recordedOnly: true, missingLabel: t('warehouse.unknownWorker'), employees, currentUser: user
                });
                return {
                    id: e.job.id,
                    reference: e.po.poNumber || e.po.po_number || e.po.id.slice(0, 8),
                    type: 'JOB',
                    actionType: 'Partial receive',
                    status: e.job.status,
                    subtitle: e.job.lineItems?.[0]?.name || 'Inbound Receipt',
                    date: e.job.createdAt || '',
                    resolvedUser: { name: w.name, displayId: w.code || w.displayId },
                    items: e.job.items || 1,
                    rawData: e.job,
                    sku: e.job.lineItems?.[0]?.sku,
                    displayQty: `${e.countedQty} counted`,
                    isPartial: true,
                    varianceText: showVariance && e.orderedQty !== undefined
                        ? `Ordered ${e.orderedQty} · ${e.variance && e.variance > 0 ? `${e.variance} outstanding` : 'no shortfall'}`
                        : undefined
                };
            });

        const combined = [...receivedOrders, ...relevantJobs, ...partialEntries].sort((a, b) =>
            new Date(b.date).getTime() - new Date(a.date).getTime()
        );

        return combined.filter(item => {
            if (!search) return true;
            const q = search.toLowerCase();
            const raw = item.rawData;

            let matchesItems = false;
            if (raw) {
                const itemsList = (raw as any).lineItems || (raw as any).line_items || [];
                matchesItems = itemsList.some((li: any) =>
                    (li.name || '').toLowerCase().includes(q) ||
                    (li.productName || '').toLowerCase().includes(q) ||
                    (li.sku || '').toLowerCase().includes(q)
                );
            }

            return (
                item.reference.toLowerCase().includes(q) ||
                (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
                (item.resolvedUser && item.resolvedUser.name.toLowerCase().includes(q)) ||
                (item.resolvedUser && item.resolvedUser.displayId && item.resolvedUser.displayId.toLowerCase().includes(q)) ||
                (raw && raw.id && raw.id.toLowerCase().includes(q)) ||
                (raw && raw.status && raw.status.toLowerCase().includes(q)) ||
                (raw && (raw as any).notes && (raw as any).notes.toLowerCase().includes(q)) ||
                (raw && ((raw as any).jobNumber || (raw as any).job_number) && ((raw as any).jobNumber || (raw as any).job_number).toLowerCase().includes(q)) ||
                (raw && ((raw as any).poNumber || (raw as any).po_number) && ((raw as any).poNumber || (raw as any).po_number).toLowerCase().includes(q)) ||
                matchesItems
            );
        });
    }, [orders, historicalJobs, search, resolveOrderRef, employees, user, jobs, t]);

    const totalPages = Math.ceil(filteredHistory.length / perPage);
    const paginatedHistory = useMemo(() => {
        const start = (currentPage - 1) * perPage;
        return filteredHistory.slice(start, start + perPage);
    }, [filteredHistory, currentPage, perPage]);

    // Helper to format relative time
    const getRelativeTime = (dateString: string) => {
        if (!dateString) return t('warehouse.completionTimeUnrecorded');
        const date = new Date(dateString);
        const now = new Date();
        const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

        // Check if it is literally "Today" (same calendar day)
        const isToday = date.getDate() === now.getDate() &&
            date.getMonth() === now.getMonth() &&
            date.getFullYear() === now.getFullYear();

        if (isToday) {
            if (diffInSeconds < 60) return t('warehouse.justNow') || 'Just now';
            if (diffInSeconds < 3600) return t('warehouse.minutesAgo', { count: Math.floor(diffInSeconds / 60) }) || `${Math.floor(diffInSeconds / 60)}m ago`;
            return t('warehouse.hoursAgo', { count: Math.floor(diffInSeconds / 3600) }) || `${Math.floor(diffInSeconds / 3600)}h ago`;
        }

        // For older dates: Show Date AND Time as requested
        return date.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    };

    return (
        <div className="mt-4 md:mt-6 relative">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 md:gap-4 p-4 md:p-5 ui-card shadow-[var(--shadow-sm)] mb-4 md:mb-6">
                <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] border border-[var(--theme-accent)]/20 flex items-center justify-center shrink-0">
                        <HistoryIcon size={18} />
                    </div>
                    <h4 className="text-base md:text-lg font-semibold text-[var(--theme-text-primary)] tracking-tight">
                        {t('warehouse.receivingJobHistory')}
                    </h4>
                </div>
                <div className="relative w-full sm:w-72">
                    <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-[var(--theme-text-secondary)]">
                        <Search size={16} />
                    </div>
                    <input
                        type="text"
                        placeholder={t('warehouse.searchHistoryPlaceholder')}
                        aria-label={t('warehouse.searchHistoryPlaceholder')}
                        title={t('warehouse.searchHistoryPlaceholder')}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] hover:border-[var(--theme-border-strong)] rounded-xl py-2 pl-9 pr-4 text-xs text-[var(--theme-text-primary)] placeholder:[var(--theme-text-secondary)]/60 focus:outline-none focus:border-[var(--theme-accent)] focus:ring-2 focus:ring-[var(--theme-accent-muted)] transition-colors"
                    />
                </div>
            </div>

            {paginatedHistory.length > 0 ? (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-4 mb-4">
                        {paginatedHistory.map((item: any) => (
                            <div
                                key={`${item.type}-${item.id}`}
                                className="group bg-[var(--theme-bg-card)] border border-[var(--theme-border)] hover:border-[var(--theme-border-strong)] rounded-2xl p-4 md:p-5 shadow-[var(--shadow-sm)] flex flex-col justify-between"
                            >
                                <div>
                                    {/* Top Row: Type & Status */}
                                    <div className="flex justify-between items-center mb-3">
                                        <div className="flex items-center gap-2">
                                            <div className="w-7 h-7 rounded-lg bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] flex items-center justify-center">
                                                {item.type === 'PO' ? <ReceiptText size={14} /> : <PackageCheck size={14} />}
                                            </div>
                                            <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider">
                                                {item.actionType}
                                            </span>
                                        </div>
                                        <span className="text-[11px] font-mono tabular-nums text-[var(--theme-text-secondary)]">
                                            {getRelativeTime(item.date)}
                                        </span>
                                    </div>

                                    {/* Main Content */}
                                    <div className="mb-4">
                                        <h5 className="text-sm font-semibold text-[var(--theme-text-primary)] break-words tracking-tight">
                                            {item.subtitle}
                                        </h5>
                                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                            <span className="text-[11px] font-mono text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)] px-2 py-0.5 rounded-md border border-[var(--theme-border)]">
                                                #{item.reference}
                                            </span>
                                            {item.sku && (
                                                <span className="text-[11px] font-mono text-[var(--theme-text-secondary)]">
                                                    {item.sku}
                                                </span>
                                            )}
                                            {item.isPartial && (
                                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] border border-[var(--theme-status-warning-border)]">
                                                    {t('warehouse.partial') || 'Partial'}
                                                </span>
                                            )}
                                            {item.varianceText && (
                                                <span className="text-[11px] text-[var(--theme-text-secondary)]">{item.varianceText}</span>
                                            )}
                                            {item.type === 'JOB' && ((item.rawData as any)?.lineItems || (item.rawData as any)?.line_items || []).some((li: any) => (li.returnedQty || li.returned_qty) > 0) && (
                                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)]">
                                                    {t('warehouse.returned') || 'Returned'}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Footer: User & Details */}
                                <div className="flex items-center justify-between border-t border-[var(--theme-border)] pt-3 mt-auto">
                                    <div className="flex flex-col min-w-0 pr-2">
                                        <span className="text-[11px] text-[var(--theme-text-secondary)] font-medium">{t('warehouse.by') || 'By'}</span>
                                        <span className="text-xs font-semibold text-[var(--theme-text-primary)] break-words leading-tight">
                                            {item.resolvedUser?.name} {item.resolvedUser?.displayId && <span className="font-mono text-[var(--theme-text-secondary)] font-normal">({item.resolvedUser.displayId})</span>}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2 flex-wrap justify-end">
                                        <button type="button" className="ui-btn ui-btn-secondary min-h-11" onClick={() => {
                                            setSelectedJob(item.rawData);
                                            setIsDetailsOpen(true);
                                        }}>{t('warehouse.receivingOpenDetails')}</button>
                                        {item.displayQty ? (
                                            <div className="flex items-center gap-1.5 bg-[var(--theme-bg-subtle)] px-2.5 py-1 rounded-lg border border-[var(--theme-border)]">
                                                <Box size={12} className="text-[var(--theme-text-secondary)]" />
                                                <span className="text-xs font-mono font-semibold tabular-nums text-[var(--theme-text-primary)]">{item.displayQty}</span>
                                            </div>
                                        ) : (
                                            <span className="text-[11px] font-mono text-[var(--theme-text-secondary)]">{item.items} {t('warehouse.unitsLabel')}</span>
                                        )}

                                        {item.type === 'JOB' && (item.rawData as any)?.status === 'Completed' && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setReturnType('warehouse');
                                                    setReturnJob(item.rawData as WMSJob);
                                                }}
                                                className="flex items-center gap-1 bg-[var(--theme-status-warning-bg)] bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] px-2 py-1 rounded-lg border border-[var(--theme-status-warning-border)] text-[11px] font-semibold transition-all cursor-pointer"
                                                title={t('warehouse.returnToWarehouse')}
                                            >
                                                <Undo2 size={12} />
                                                <span>{t('warehouse.undoAction')}</span>
                                            </button>
                                        )}
                                        {item.type === 'PO' && (
                                            <button
                                                type="button"
                                                disabled={loadingReturn}
                                                onClick={async () => {
                                                    if (loadingReturn) return;
                                                    setLoadingReturn(true);
                                                    try {
                                                        const order = item.rawData as PurchaseOrder;
                                                        const po = fetchManifest ? await fetchManifest(order) : order;
                                                        const lineItems = (po.lineItems || []).flatMap<WMSJob['lineItems'][number]>(li => {
                                                            const receivedQty = li.receivedQty ?? li.quantity_received ?? 0;
                                                            if (!li.productId || receivedQty <= 0) return [];
                                                            return [{
                                                                productId: li.productId, name: li.productName, sku: li.sku || '',
                                                                receivedQty, expectedQty: receivedQty, quantity: receivedQty, pickedQty: 0, status: 'Completed'
                                                            }];
                                                        });
                                                        setReturnType('procurement');
                                                        setReturnJob({
                                                            ...po, type: 'RECEIVE', status: 'Completed', priority: 'Normal', lineItems,
                                                            items: lineItems.length, location: '', orderRef: po.id
                                                        });
                                                    } catch (error) {
                                                        logger.error('ReceiveHistory', 'Could not open the received PO for return', error);
                                                        addNotification('error', t('warehouse.receivingManifestRetry'));
                                                    } finally {
                                                        setLoadingReturn(false);
                                                    }
                                                }}
                                                className="flex items-center gap-1 bg-[var(--theme-status-warning-bg)] bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] px-2 py-1 rounded-lg border border-[var(--theme-status-warning-border)] text-[11px] font-semibold transition-all cursor-pointer"
                                                title={t('warehouse.returnToWarehouse')}
                                            >
                                                <Undo2 size={12} />
                                                <span>{t('warehouse.undoAction')}</span>
                                            </button>
                                        )}
                                        <ChevronRight size={14} className="text-[var(--theme-text-secondary)] group-hover:translate-x-0.5 transition-transform" />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={filteredHistory.length}
                        itemsPerPage={perPage}
                        onPageChange={setCurrentPage}
                        itemName="records"
                    />
                </>
            ) : (
                <div className="flex flex-col items-center justify-center py-16 bg-[var(--theme-bg-card)] rounded-2xl border border-dashed border-[var(--theme-border)] text-center">
                    <div className="w-14 h-14 rounded-2xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] flex items-center justify-center text-[var(--theme-text-secondary)] mb-3">
                        <HistoryIcon size={28} />
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] mb-1">
                        {t('warehouse.noHistoryFound')}
                    </h3>
                    <p className="text-xs text-[var(--theme-text-secondary)] font-medium">
                        {t('warehouse.completedAndFinalizedShipments')}
                    </p>
                </div>
            )}

            {/* Return to Warehouse Modal */}
            {returnJob && (
                <ReturnToWarehouseModal
                    job={returnJob}
                    fromReceiving
                    products={products}
                    user={user}
                    onClose={() => setReturnJob(null)}
                    addNotification={addNotification}
                    inventoryRequestsService={inventoryRequestsService}
                    wmsJobsService={wmsJobsService}
                    jobs={jobs}
                    returnType={returnType}
                />
            )}
        </div>
    );
};
