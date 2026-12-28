import React from 'react';
import { ArrowRight, Box } from 'lucide-react';

import type { Employee, WMSJob } from '../../../types';
import Pagination from '../../shared/Pagination';
import { formatJobId } from '../../../utils/jobIdFormatter';

interface PutawayListProps {
    sortedPutawayJobs: WMSJob[];
    paginatedPutawayJobs: WMSJob[];
    putawayCurrentPage: number;
    putawayTotalPages: number;
    setPutawayCurrentPage: (page: number) => void;
    putawayItemsPerPage: number;
    resolveOrderRef: (ref?: string) => string;
    employees: Employee[];
    isSubmitting: boolean;
    onShowDetails: (job: WMSJob) => void;
    t: (key: string, params?: Record<string, string | number>) => string;
}

export const PutawayList: React.FC<PutawayListProps> = ({
    sortedPutawayJobs, paginatedPutawayJobs, putawayCurrentPage, putawayTotalPages,
    setPutawayCurrentPage, putawayItemsPerPage, resolveOrderRef, employees,
    isSubmitting, onShowDetails, t,
}) => {
    if (sortedPutawayJobs.length === 0) {
        return <div className="ui-panel col-span-full min-w-0 p-6 text-center sm:p-8">
            <Box size={24} className="mx-auto text-[var(--theme-text-secondary)]" aria-hidden="true" />
            <p className="mt-3 text-base font-semibold">{t('warehouse.putaway.noJobsFound')}</p>
            <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.putaway.noJobsMatchingFilters')}</p>
        </div>;
    }

    return <>
        <ul className="col-span-full grid min-w-0 grid-cols-1 gap-2 sm:gap-3 md:grid-cols-2 xl:grid-cols-3">
            {paginatedPutawayJobs.map(job => {
                const items = job.lineItems || [];
                const completed = items.filter(item => ['Picked', 'Completed', 'Short'].includes(item.status)).length;
                const progress = items.length ? Math.round(completed / items.length * 100) : 0;
                const workerId = job.status === 'Completed' ? job.completedBy || job.assignedTo : job.assignedTo;
                const worker = employees.find(employee => employee.id === workerId || employee.name === workerId || employee.email === workerId);
                const workerName = worker?.name || (workerId ? String(workerId) : t('warehouse.putaway.unassigned'));
                const location = (job as WMSJob & { zone?: string }).zone || job.location;
                const critical = job.priority === 'Critical';

                return <li key={job.id} className="min-w-0">
                    <div className={`ui-card flex h-full min-w-0 flex-col gap-3 p-4 ${critical ? 'border-[var(--theme-status-danger-border)]' : ''}`}>
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                            <span className="min-w-0 break-all font-mono text-sm font-semibold">{formatJobId(job)}</span>
                            {critical ? <span className="text-xs font-semibold text-[var(--theme-status-danger-text)]">{t('warehouse.urgentLabel')}</span>
                                : job.status === 'In-Progress' ? <span className="text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.putaway.active')}</span> : null}
                        </div>
                        {job.orderRef && <p className="min-w-0 break-all text-xs text-[var(--theme-text-secondary)]">
                            {t('warehouse.ref')}: {resolveOrderRef(job.orderRef)}
                        </p>}
                        <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--theme-text-secondary)]">
                            <span>{t('warehouse.items')}: <strong className="font-medium tabular-nums text-[var(--theme-text-primary)]">{completed}/{items.length}</strong></span>
                            {location && <span className="min-w-0 break-words">{t('warehouse.putaway.zone')}: {location}</span>}
                        </div>
                        <div>
                            <div className="flex min-w-0 flex-wrap justify-between gap-x-2 text-xs text-[var(--theme-text-secondary)]">
                                <span>{t('warehouse.putaway.putawayProgress')}</span>
                                <span className="tabular-nums">{progress}%</span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--theme-bg-subtle)]" role="progressbar" aria-label={t('warehouse.putaway.putawayProgress')} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                                <div className="h-full rounded-full bg-[var(--theme-accent)]" style={{ width: `${progress}%` }} />
                            </div>
                        </div>
                        <p className="min-w-0 break-words text-xs text-[var(--theme-text-secondary)]">
                            {t(job.status === 'Completed' ? 'warehouse.completedBy' : 'warehouse.assignedTo')}: <span className="font-medium text-[var(--theme-text-primary)]">{workerName}</span>
                        </p>
                        <button type="button" onClick={() => onShowDetails(job)} disabled={isSubmitting} className="ui-btn ui-btn-secondary mt-auto flex min-h-11 w-full min-w-0 items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">
                            <span className="min-w-0 break-words">{t('warehouse.putaway.jobDetails')}</span>
                            <ArrowRight size={16} className="shrink-0" aria-hidden="true" />
                        </button>
                    </div>
                </li>;
            })}
        </ul>
        <div className="col-span-full min-w-0 pt-2">
            <Pagination currentPage={putawayCurrentPage} totalPages={putawayTotalPages} totalItems={sortedPutawayJobs.length} itemsPerPage={putawayItemsPerPage} onPageChange={setPutawayCurrentPage} itemName={t('warehouse.putawayJobs')} />
        </div>
    </>;
};
