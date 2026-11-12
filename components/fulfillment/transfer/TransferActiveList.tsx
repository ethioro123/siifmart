import React, { useState, useMemo } from 'react';
import { Truck, Clock, AlertTriangle, MapPin, List, FileText, ChevronRight } from 'lucide-react';
import { WMSJob, Site } from '../../../types';
import { TransferStatusBadge } from '../../shared/TransferStatusBadge';
import { effectiveTransferStatus } from '../../../utils/transferPresentation';
import Pagination from '../../shared/Pagination';
import { SortDropdown } from '../FulfillmentShared';
import { formatJobId } from '../../../utils/jobIdFormatter';

interface TransferActiveListProps {
    filteredJobs: WMSJob[];
    sites: Site[];
    setSelectedJob: (job: WMSJob | null) => void;
    setIsDetailsOpen: (val: boolean) => void;
    setShowTransferArchive?: (val: boolean) => void;
    t: (key: string) => string;
}

export const TransferActiveList: React.FC<TransferActiveListProps> = ({
    filteredJobs,
    sites,
    setSelectedJob,
    setIsDetailsOpen,
    setShowTransferArchive,
    t
}) => {
    // Local State filters
    const [transferStatusFilter, setTransferStatusFilter] = useState<'ALL' | 'Draft' | 'Requested' | 'Picking' | 'Picked' | 'Packed' | 'Shipped' | 'In-Transit' | 'Delivered' | 'Received'>('ALL');
    const [transferSortBy, setTransferSortBy] = useState<'date' | 'items' | 'site' | 'priority'>('date');
    const [transferCurrentPage, setTransferCurrentPage] = useState(1);
    const TRANSFER_ITEMS_PER_PAGE = 10;
    const [isTransferSortDropdownOpen, setIsTransferSortDropdownOpen] = useState(false);

    // Filter Logic
    const filteredOngoingTransfers = useMemo(() => {
        return filteredJobs
            .filter(j => j.type === 'TRANSFER' && j.status !== 'Cancelled' && (j.status as string) !== 'Rejected' && j.transferStatus !== 'Received' && j.transferStatus !== 'Rejected' && j.transferStatus !== 'Cancelled' && (j.status !== 'Completed' || j.transferStatus === 'Delivered' || j.transferStatus === 'Partially Delivered'))
            .filter(j => {
                let effStatus: string = j.transferStatus || 'Requested';
                const child = filteredJobs.find(d => d.type === 'DISPATCH' && (d.orderRef === j.id || d.orderRef === j.jobNumber) && d.status !== 'Cancelled');
                if (child) {
                    effStatus = effectiveTransferStatus(effStatus, child.transferStatus);
                }

                if (effStatus === 'Received') return false;

                if (typeof transferStatusFilter === 'undefined' || transferStatusFilter === 'ALL') return true;
                if (transferStatusFilter === 'Draft') return effStatus === 'Draft' || (j.status as any) === 'Draft';
                if (transferStatusFilter === 'Picking') return effStatus === 'Picking' || effStatus === 'Picked';
                if (transferStatusFilter === 'In-Transit') return effStatus === 'In-Transit' || effStatus === 'Shipped';
                return effStatus === transferStatusFilter;
            })
            .sort((a, b) => {
                switch (transferSortBy) {
                    case 'priority':
                        const p: Record<string, number> = { 'Critical': 4, 'High': 3, 'Medium': 2, 'Normal': 1, 'Low': 0 };
                        return (p[b.priority] || 1) - (p[a.priority] || 1);
                    case 'date':
                        return new Date(b.createdAt || b.orderRef).getTime() - new Date(a.createdAt || a.orderRef).getTime();
                    case 'items':
                        return (b.lineItems?.length || 0) - (a.lineItems?.length || 0);
                    case 'site':
                        return (sites.find(s => s.id === a.destSiteId)?.name || '').localeCompare(sites.find(s => s.id === b.destSiteId)?.name || '');
                    default:
                        return 0;
                }
            });
    }, [filteredJobs, transferStatusFilter, transferSortBy, sites]);

    const transferTotalPages = Math.ceil(filteredOngoingTransfers.length / TRANSFER_ITEMS_PER_PAGE);
    const paginatedOngoingTransfers = useMemo(() => {
        const start = (transferCurrentPage - 1) * TRANSFER_ITEMS_PER_PAGE;
        return filteredOngoingTransfers.slice(start, start + TRANSFER_ITEMS_PER_PAGE);
    }, [filteredOngoingTransfers, transferCurrentPage]);

    const renderRow = (transfer: any) => {
        const hasDisc = ['Received', 'Delivered', 'Completed'].some(s => s === transfer.transferStatus || s === transfer.status) &&
            (transfer.lineItems || []).some((item: any) =>
                item.receivedQty !== undefined &&
                item.receivedQty !== (item.requestedMeasureQty !== undefined ? item.requestedMeasureQty : item.expectedQty) &&
                !['Resolved', 'Completed'].includes(item.status)
            );

        const childDispatch = filteredJobs.find(j =>
            j.type === 'DISPATCH' &&
            (j.orderRef === transfer.id || j.orderRef === transfer.jobNumber) &&
            j.status !== 'Cancelled'
        );
        const effectiveStatus = effectiveTransferStatus(transfer.transferStatus || 'Requested', childDispatch?.transferStatus);

        return (
            <button
                key={transfer.id}
                type="button"
                onClick={() => {
                    setSelectedJob(transfer);
                    setIsDetailsOpen(true);
                }}
                className={`flex min-h-14 w-full min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] ${
                    hasDisc
                        ? 'bg-[var(--theme-status-danger-bg)]'
                        : 'bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)]'
                }`}
            >
                {/* Left: ID + Discrepancy indicator */}
                <div className="flex items-center gap-2.5 min-w-0">
                    {hasDisc && <div className="w-2 h-2 rounded-full bg-[var(--theme-status-danger)] shrink-0" aria-hidden="true" />}
                    <span className="font-mono tabular-nums font-semibold text-[var(--theme-text-primary)] text-sm break-all">
                        {formatJobId(transfer)}
                    </span>
                    {(transfer.isInterRegion || (transfer.sourceRegionCode && transfer.destRegionCode && transfer.sourceRegionCode !== transfer.destRegionCode)) && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] border border-[var(--theme-accent)]/20 shrink-0">
                            {t('warehouse.interRegionBadge')}
                        </span>
                    )}
                </div>
                {/* Right: Status badge + Chevron */}
                <div className="flex items-center gap-3 shrink-0">
                    <TransferStatusBadge status={effectiveStatus} />
                    <ChevronRight size={16} className="text-[var(--theme-text-secondary)]" aria-hidden="true" />
                </div>
            </button>
        );
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                    <select
                        aria-label={t('warehouse.filterTransferStatus')}
                        value={transferStatusFilter}
                        onChange={(e) => setTransferStatusFilter(e.target.value as any)}
                        className="ui-input min-h-11 min-w-0 max-w-full text-sm"
                    >
                        <option value="ALL">{t('warehouse.allTransfers')}</option>
                        <option value="Draft">{t('warehouse.draft')}</option>
                        <option value="Requested">{t('warehouse.requested')}</option>
                        <option value="Picking">{t('warehouse.picking')}</option>
                        <option value="Packed">{t('warehouse.packed')}</option>
                        <option value="Shipped">{t('warehouse.shipped')}</option>
                        <option value="In-Transit">{t('warehouse.inTransit')}</option>
                        <option value="Delivered">{t('warehouse.delivered')}</option>
                        <option value="Received">{t('warehouse.received')}</option>
                    </select>
                    <SortDropdown
                        label={t('warehouse.sort')}
                        options={[
                            { id: 'date', label: t('warehouse.newest'), icon: <Clock size={12} /> },
                            { id: 'priority', label: t('warehouse.priority'), icon: <AlertTriangle size={12} /> },
                            { id: 'site', label: t('warehouse.store'), icon: <MapPin size={12} /> },
                            { id: 'items', label: t('warehouse.size'), icon: <List size={12} /> }
                        ]}
                        value={transferSortBy}
                        onChange={(val) => setTransferSortBy(val)}
                        isOpen={isTransferSortDropdownOpen}
                        setIsOpen={setIsTransferSortDropdownOpen}
                    />
                </div>
                {setShowTransferArchive && (
                    <button
                        onClick={() => setShowTransferArchive(true)}
                        className="ui-action ui-action--secondary min-h-11 text-sm"
                    >
                        <FileText size={14} />
                        <span>{t('warehouse.archive')}</span>
                    </button>
                )}
            </div>

            <div className="space-y-4">
                {/* ONGOING Section */}
                <div>
                    <div className="flex items-center gap-2 mb-3">
                        <h4 className="text-base font-semibold text-[var(--theme-text-primary)]">
                            {t('warehouse.ongoing')}
                        </h4>
                        <span className="text-xs font-mono tabular-nums text-[var(--theme-text-secondary)]">
                            ({filteredOngoingTransfers.length})
                        </span>
                    </div>
                    {filteredOngoingTransfers.length > 0 ? (
                        <>
                            <div className="space-y-2">
                                {paginatedOngoingTransfers.map(renderRow)}
                            </div>
                            <div className="pt-2">
                                <Pagination
                                    currentPage={transferCurrentPage}
                                    totalPages={transferTotalPages}
                                    totalItems={filteredOngoingTransfers.length}
                                    itemsPerPage={TRANSFER_ITEMS_PER_PAGE}
                                    onPageChange={setTransferCurrentPage}
                                    isLoading={false}
                                    itemName="transfers"
                                />
                            </div>
                        </>
                    ) : (
                        <div className="py-10 px-4 text-center">
                            <Truck size={28} className="mx-auto mb-2 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                            <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.noOngoingTransfers')}</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default TransferActiveList;
