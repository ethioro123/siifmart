import React from 'react';
import { WMSJob, Site, Employee } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { useLanguage } from '../../../contexts/LanguageContext';

interface AssignJobCardProps {
    job: WMSJob;
    isAssigned: boolean;
    isSelected: boolean;
    bestMatchEmployee?: { employee: Employee; workload: number };
    setSelectedJob: (job: WMSJob | null) => void;
    setIsDetailsOpen: (val: boolean) => void;
    sites: Site[];
    employees: Employee[];
    t?: (key: string) => string;
}

export const AssignJobCard: React.FC<AssignJobCardProps> = ({ job, isAssigned, isSelected, bestMatchEmployee, setSelectedJob, setIsDetailsOpen, sites, employees }) => {
    const { t } = useLanguage();
    const worker = employees.find(e => e.id === job.assignedTo);
    const destination = sites.find(site => site.id === job.destSiteId);
    const typeKey: Record<string, string> = {
        PICK: 'warehouse.tabs.pick', PACK: 'warehouse.tabs.pack', PUTAWAY: 'warehouse.tabs.putaway',
        RECEIVE: 'warehouse.tabs.receive', COUNT: 'warehouse.tabs.count',
        REPLENISH: 'warehouse.tabs.replenish', DISPATCH: 'warehouse.jobTypeDispatch',
    };
    const priorityKey: Record<string, string> = {
        Critical: 'warehouse.criticalStatus', High: 'warehouse.highStatus',
        Low: 'warehouse.lowStatus', Normal: 'warehouse.normalStatus',
    };
    const statusLabel = job.status === 'In-Progress' ? t('warehouse.inProgress')
        : job.status === 'Accepted' ? t('warehouse.acceptedStatus')
            : job.status === 'Assigned' || job.status === 'Pending' ? t('warehouse.assignedFilter') : job.status;
    return <article className={`min-w-0 border-b border-[var(--theme-border)] last:border-b-0 ${isSelected ? 'bg-[var(--theme-bg-subtle)]' : 'hover:bg-[var(--theme-bg-subtle)]'}`}>
        <div className="flex items-start gap-2 p-3">
            <button type="button" aria-pressed={isSelected} aria-label={t('warehouse.selectJobById', { id: formatJobId(job) })} onClick={() => { setSelectedJob(job); setIsDetailsOpen(false); }} className="min-h-11 min-w-0 flex-1 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-base text-[var(--theme-text-primary)] min-w-0 break-all">{formatJobId(job)}</span>
                    <span className="text-xs text-[var(--theme-text-secondary)] min-w-0 break-words">{typeKey[job.type] ? t(typeKey[job.type]) : job.type} · {t('warehouse.jobItemsCount', { count: job.items })}</span>
                    <span className={`ml-auto min-w-0 break-words text-xs font-medium ${isAssigned ? 'text-[var(--theme-text-secondary)]' : 'text-[var(--theme-status-warning-text)]'}`}>
                        {isAssigned ? statusLabel : t('warehouse.unassignedBadge')}
                    </span>
                </div>
                <p className="mt-1 text-xs text-[var(--theme-text-secondary)] break-words">
                    {destination?.name || sites.find(site => site.id === (job.sourceSiteId || job.siteId))?.name || t('warehouse.facilityUnavailable')}
                    {job.priority !== 'Normal' ? ` · ${t('warehouse.prioritySuffix', { priority: priorityKey[job.priority] ? t(priorityKey[job.priority]) : job.priority })}` : ''}
                </p>
                <p className="mt-2 text-xs text-[var(--theme-text-secondary)] break-words">
                    {isAssigned
                        ? t('warehouse.assignedToWorkerLabel', { name: worker?.name || job.assignedTo || t('warehouse.teamMemberFallback') })
                        : bestMatchEmployee
                            ? t('warehouse.suggestedWorkerWithWorkload', { name: bestMatchEmployee.employee.name, count: bestMatchEmployee.workload })
                            : t('warehouse.chooseTeamMemberPrompt')}
                </p>
            </button>
            <button type="button" aria-label={t('warehouse.jobDetailsById', { id: formatJobId(job) })} onClick={() => { setSelectedJob(job); setIsDetailsOpen(true); }} className="min-h-11 min-w-0 max-w-[40%] rounded-lg px-2 text-sm font-medium text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">
                {t('warehouse.detailsButton')}
            </button>
        </div>
        {isSelected && (
            <button type="button" onClick={() => document.getElementById('assignment-team')?.scrollIntoView({ block: 'start' })} className="flex min-h-11 items-center px-3 pb-2 text-sm font-medium text-[var(--theme-text-primary)] xl:hidden">
                {t('warehouse.chooseTeamMemberArrow')}
            </button>
        )}
    </article>;
};
