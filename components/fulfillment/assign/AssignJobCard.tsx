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
    return <article className={`rounded-xl border transition-colors ${isSelected ? 'border-[var(--theme-accent)] bg-[var(--theme-bg-subtle)] ring-1 ring-[var(--theme-accent)]' : 'border-[var(--theme-border)] bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)]'}`}>
        <div className="flex items-start gap-2 p-3">
            <button type="button" aria-pressed={isSelected} aria-label={`Select job ${formatJobId(job)}`} onClick={() => { setSelectedJob(job); setIsDetailsOpen(false); }} className="min-h-[44px] min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] rounded-lg cursor-pointer">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-base text-[var(--theme-text-primary)] min-w-0 break-all">{formatJobId(job)}</span>
                    <span className="text-xs text-[var(--theme-text-secondary)] min-w-0 break-words">{job.type} · {t('warehouse.jobItemsCount', { count: job.items })}</span>
                    <span className={`ml-auto rounded-full px-2 py-1 text-[11px] min-w-0 break-words ${isAssigned ? 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)]' : 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]'}`}>
                        {isAssigned ? (job.status === 'Pending' ? t('warehouse.assignedFilter') : job.status) : t('warehouse.unassignedBadge')}
                    </span>
                </div>
                <p className="mt-1 text-xs text-[var(--theme-text-secondary)] break-words">
                    {destination?.name || sites.find(site => site.id === (job.sourceSiteId || job.siteId))?.name || t('warehouse.facilityUnavailable')}
                    {job.priority !== 'Normal' ? ` · ${t('warehouse.prioritySuffix', { priority: job.priority })}` : ''}
                </p>
                <p className="mt-2 text-xs text-[var(--theme-text-secondary)] break-words">
                    {isAssigned
                        ? t('warehouse.assignedToWorkerLabel', { name: worker?.name || job.assignedTo || 'a team member' })
                        : bestMatchEmployee
                            ? t('warehouse.suggestedWorkerWithWorkload', { name: bestMatchEmployee.employee.name, count: bestMatchEmployee.workload })
                            : t('warehouse.chooseTeamMemberPrompt')}
                </p>
            </button>
            <button type="button" aria-label={`Details for job ${formatJobId(job)}`} onClick={() => { setSelectedJob(job); setIsDetailsOpen(true); }} className="min-h-[44px] min-w-0 max-w-[40%] rounded-lg px-2 text-xs font-medium text-[var(--theme-text-secondary)] break-words hover:bg-[var(--theme-bg-subtle)] focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] cursor-pointer">
                {t('warehouse.detailsButton')}
            </button>
        </div>
        {isSelected && (
            <button type="button" onClick={() => document.getElementById('assignment-team')?.scrollIntoView({ block: 'start' })} className="xl:hidden flex min-h-[44px] items-center px-3 pb-2 text-xs font-semibold text-[var(--theme-accent)] cursor-pointer">
                {t('warehouse.chooseTeamMemberArrow')}
            </button>
        )}
    </article>;
};
