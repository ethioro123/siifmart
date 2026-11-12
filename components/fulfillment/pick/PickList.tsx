import React from 'react';
import { AlertTriangle, Clock, List, MapPin, Package, ArrowRight } from 'lucide-react';
import Pagination from '../../shared/Pagination';
import { SortDropdown } from '../FulfillmentShared';
import type { Employee, Site, WMSJob } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';

interface PickListProps {
    filteredPickJobs: WMSJob[];
    paginatedPickJobs: WMSJob[];
    pickSortBy: 'priority' | 'date' | 'items' | 'site';
    setPickSortBy: (val: 'priority' | 'date' | 'items' | 'site') => void;
    isPickSortDropdownOpen: boolean;
    setIsPickSortDropdownOpen: (val: boolean) => void;
    pickCurrentPage: number;
    setPickCurrentPage: (val: number) => void;
    pickJobsTotalPages: number;
    PICK_ITEMS_PER_PAGE: number;
    handleStartJob: (job: WMSJob) => void;
    sites: Site[];
    employees: Employee[];
    t: (key: string) => string;
}

export const PickList: React.FC<PickListProps> = ({
    filteredPickJobs, paginatedPickJobs, pickSortBy, setPickSortBy,
    isPickSortDropdownOpen, setIsPickSortDropdownOpen, pickCurrentPage,
    setPickCurrentPage, pickJobsTotalPages, PICK_ITEMS_PER_PAGE,
    handleStartJob, sites, employees, t,
}) => {
    const priorityRank: Record<string, number> = { Critical: 4, High: 3, Medium: 2, Normal: 1, Low: 0 };
    const displayedJobs = [...paginatedPickJobs].sort((a, b) => {
        const inProgress = Number(b.status === 'In-Progress') - Number(a.status === 'In-Progress');
        if (inProgress) return inProgress;
        if (pickSortBy === 'priority') return (priorityRank[b.priority] || 0) - (priorityRank[a.priority] || 0);
        if (pickSortBy === 'date') return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        if (pickSortBy === 'items') return (b.lineItems?.length || 0) - (a.lineItems?.length || 0);
        const siteName = (job: WMSJob) => sites.find(site => site.id === job.destSiteId)?.name || '';
        return siteName(a).localeCompare(siteName(b));
    });

    return <section className="min-w-0 flex-1 space-y-4 overflow-y-auto" aria-label={t('warehouse.tabs.pick')}>
        <div className="flex justify-end">
            <SortDropdown label={t('warehouse.sortByLabel')} options={[
                { id: 'priority' as const, label: t('warehouse.prioritySort'), icon: <AlertTriangle size={16} /> },
                { id: 'site' as const, label: t('warehouse.storeSort'), icon: <MapPin size={16} /> },
                { id: 'date' as const, label: t('warehouse.timeSort'), icon: <Clock size={16} /> },
                { id: 'items' as const, label: t('warehouse.sizeSort'), icon: <List size={16} /> },
            ]} value={pickSortBy} onChange={setPickSortBy} isOpen={isPickSortDropdownOpen} setIsOpen={setIsPickSortDropdownOpen} />
        </div>
        {filteredPickJobs.length === 0 ? <div className="ui-panel min-w-0 p-6 sm:p-8 text-center">
            <Package size={24} className="mx-auto text-[var(--theme-text-secondary)]" aria-hidden="true" />
            <p className="mt-3 text-base font-semibold">{t('warehouse.noPendingJobs')}</p>
            <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.jobsAppearAfterReceive')}</p>
        </div> : <>
            <ul className="grid min-w-0 grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-2 xl:grid-cols-3">
                {displayedJobs.map(job => {
                    const items = job.lineItems || [];
                    const picked = items.filter(item => item.status === 'Picked').length;
                    const assigned = employees.find(employee => employee.id === job.assignedTo);
                    const site = sites.find(candidate => candidate.id === job.destSiteId);
                    const urgent = job.priority === 'Critical';
                    return <li key={job.id} className="min-w-0">
                        <button type="button" onClick={() => handleStartJob(job)} className={`ui-card flex min-h-24 w-full min-w-0 flex-col justify-between gap-3 p-4 text-left transition-colors hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] ${urgent ? 'border-[var(--theme-status-danger-border)]' : ''}`}>
                            <span className="flex w-full min-w-0 flex-wrap items-start justify-between gap-2">
                                <span className="min-w-0 break-all font-mono text-sm font-semibold">{formatJobId(job)}</span>
                                {(urgent || job.status === 'In-Progress' || job.priority === 'High') && <span className={`shrink-0 text-xs font-medium ${urgent ? 'text-[var(--theme-status-danger-text)]' : 'text-[var(--theme-text-secondary)]'}`}>
                                    {urgent ? t('warehouse.urgentLabel') : job.status === 'In-Progress' ? t('warehouse.activeLabel') : t('warehouse.picking.highPriority')}
                                </span>}
                            </span>
                            <span className="flex w-full min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--theme-text-secondary)]">
                                <span>{t('warehouse.items')}: <strong className="font-medium text-[var(--theme-text-primary)] tabular-nums">{picked}/{items.length}</strong></span>
                                {site?.name && <span className="min-w-0 break-words">{site.name}</span>}
                                {assigned?.name && <span className="min-w-0 break-words">{assigned.name}</span>}
                            </span>
                            <span className="flex w-full items-center justify-between gap-2 border-t border-[var(--theme-border)] pt-3 text-sm font-semibold">
                                <span>{job.status === 'In-Progress' ? t('warehouse.continue') : t('warehouse.startJob')}</span>
                                <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
                            </span>
                        </button>
                    </li>;
                })}
            </ul>
            <Pagination currentPage={pickCurrentPage} totalPages={pickJobsTotalPages} totalItems={filteredPickJobs.length} itemsPerPage={PICK_ITEMS_PER_PAGE} onPageChange={setPickCurrentPage} itemName={t('warehouse.jobs')} />
        </>}
    </section>;
};
