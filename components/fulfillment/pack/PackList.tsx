import React from 'react';
import { AlertTriangle, ArrowRight, Box, Clock, List } from 'lucide-react';
import { Pagination } from '../../shared';
import { SortDropdown } from '../FulfillmentShared';
import type { Site, WMSJob } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';

interface PackListProps {
    filteredPackJobs: WMSJob[];
    paginatedPackJobs: WMSJob[];
    sites: Site[];
    setSelectedPackJob: (job: WMSJob) => void;
    packCurrentPage: number;
    setPackCurrentPage: (page: number) => void;
    packJobsTotalPages: number;
    PACK_ITEMS_PER_PAGE: number;
    packSortBy: 'priority' | 'date' | 'items';
    setPackSortBy: (val: 'priority' | 'date' | 'items') => void;
    isPackSortDropdownOpen: boolean;
    setIsPackSortDropdownOpen: (val: boolean) => void;
    t: (key: string) => string;
}

export const PackList: React.FC<PackListProps> = ({
    filteredPackJobs, paginatedPackJobs, sites, setSelectedPackJob,
    packCurrentPage, setPackCurrentPage, packJobsTotalPages, PACK_ITEMS_PER_PAGE,
    packSortBy, setPackSortBy, isPackSortDropdownOpen, setIsPackSortDropdownOpen, t,
}) => <section className="min-w-0 flex-1 space-y-4 overflow-y-auto" aria-label={t('warehouse.tabs.pack')}>
    <div className="flex justify-end">
        <SortDropdown label={t('warehouse.sortByLabel')} options={[
            { id: 'priority' as const, label: t('warehouse.prioritySort'), icon: <AlertTriangle size={16} /> },
            { id: 'date' as const, label: t('warehouse.timeSort'), icon: <Clock size={16} /> },
            { id: 'items' as const, label: t('warehouse.sizeSort'), icon: <List size={16} /> },
        ]} value={packSortBy} onChange={setPackSortBy} isOpen={isPackSortDropdownOpen} setIsOpen={setIsPackSortDropdownOpen} />
    </div>
    {filteredPackJobs.length === 0 ? <div className="ui-panel min-w-0 p-6 sm:p-8 text-center">
        <Box size={24} className="mx-auto text-[var(--theme-text-secondary)]" aria-hidden="true" />
        <p className="mt-3 text-base font-semibold">{t('warehouse.noRecords')}</p>
        <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.packing.noMatchingPackingMissions')}</p>
    </div> : <>
        <ul className="min-w-0 space-y-2 sm:space-y-3">
            {paginatedPackJobs.map(job => {
                const items = job.lineItems || [];
                const packed = items.filter(item => job.status === 'Completed' || item.packed === true ||
                    (item.packedQty !== undefined && item.packedQty >= (item.expectedQty || 1) - 0.001)).length;
                const destination = sites.find(site => site.id === job.destSiteId)?.name;
                const urgent = job.priority === 'Critical';
                return <li key={job.id} className="min-w-0">
                    <button type="button" onClick={() => setSelectedPackJob(job)} className={`ui-card flex min-h-20 w-full min-w-0 flex-wrap items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] ${urgent ? 'border-[var(--theme-status-danger-border)]' : ''}`}>
                        <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 flex-wrap items-center gap-2">
                                <span className="min-w-0 break-all font-mono text-sm font-semibold">{formatJobId(job)}</span>
                                {urgent && <span className="text-xs font-semibold text-[var(--theme-status-danger-text)]">{t('warehouse.urgent')}</span>}
                                {!urgent && job.status === 'In-Progress' && <span className="text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.activeLabel')}</span>}
                            </span>
                            <span className="mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--theme-text-secondary)]">
                                <span>{t('warehouse.items')}: <strong className="font-medium tabular-nums text-[var(--theme-text-primary)]">{packed}/{items.length}</strong></span>
                                {destination && <span className="min-w-0 break-words">{destination}</span>}
                            </span>
                        </span>
                        <ArrowRight size={16} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                    </button>
                </li>;
            })}
        </ul>
        <Pagination currentPage={packCurrentPage} totalPages={packJobsTotalPages} totalItems={filteredPackJobs.length} itemsPerPage={PACK_ITEMS_PER_PAGE} onPageChange={setPackCurrentPage} isLoading={false} itemName={t('warehouse.allMissions')} />
    </>}
</section>;
