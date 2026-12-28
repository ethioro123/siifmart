import React, { useState } from 'react';
import { useFulfillmentData } from '../FulfillmentDataProvider';
import { logger } from '../../../utils/logger';
import { useLanguage } from '../../../contexts/LanguageContext';

interface AssignHeaderProps {
    assignJobFilter: string;
    setAssignJobFilter: (val: string) => void;
    dispatchPriorityFilter: string;
    setDispatchPriorityFilter: (val: string) => void;
    assignSortBy: string;
    setAssignSortBy: (val: string) => void;
    dispatchSearch: string;
    setDispatchSearch: (val: string) => void;
    isAssignFilterDropdownOpen: boolean;
    setIsAssignFilterDropdownOpen: (val: boolean) => void;
    isAssignSortDropdownOpen: boolean;
    setIsAssignSortDropdownOpen: (val: boolean) => void;
    onWorkloadsChanged?: () => void;
}

export const AssignHeader: React.FC<AssignHeaderProps> = ({ assignJobFilter, setAssignJobFilter, dispatchPriorityFilter, setDispatchPriorityFilter, assignSortBy, setAssignSortBy, dispatchSearch, setDispatchSearch, onWorkloadsChanged }) => {
    const { t } = useLanguage();
    const { autoAssignJobs, autoUnassignJobs } = useFulfillmentData();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const run = async (undo: boolean) => {
        if (busy) return;
        setBusy(true); setError('');
        try {
            await (undo ? autoUnassignJobs() : autoAssignJobs());
            onWorkloadsChanged?.();
        }
        catch (cause) { logger.error('AssignHeader', 'Automatic assignment action failed', cause); setError(t('warehouse.assignmentActionFailed')); }
        finally { setBusy(false); }
    };
    const inputClass = 'ui-input min-h-11 min-w-0 text-sm';
    const jobTypeLabels: Record<string, string> = {
        PICK: 'warehouse.tabs.pick', PACK: 'warehouse.tabs.pack', PUTAWAY: 'warehouse.tabs.putaway',
        RECEIVE: 'warehouse.tabs.receive', COUNT: 'warehouse.tabs.count',
        REPLENISH: 'warehouse.tabs.replenish', DISPATCH: 'warehouse.jobTypeDispatch',
    };
    return <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
                <h2 className="text-xl font-semibold tracking-tight text-[var(--theme-text-primary)] break-words">{t('warehouse.taskAssignment')}</h2>
                <p className="mt-1 text-sm text-[var(--theme-text-secondary)] break-words">{t('warehouse.taskAssignmentDesc')}</p>
            </div>
            <div className="flex flex-wrap gap-2 min-w-0">
                <button type="button" disabled={busy} onClick={() => run(true)} className="ui-btn ui-btn-secondary min-h-11 min-w-0 max-w-full break-words text-sm disabled:opacity-50">
                    {t('warehouse.undoAutoAssignment')}
                </button>
                <button type="button" disabled={busy} onClick={() => run(false)} className="ui-btn ui-btn-primary min-h-11 min-w-0 max-w-full break-words text-sm disabled:opacity-50">
                    {busy ? t('warehouse.workingEllipsis') : t('warehouse.autoAssignJobs')}
                </button>
            </div>
        </div>
        {error && <p role="alert" className="text-sm text-[var(--theme-status-error-text)]">{error}</p>}
        <div className="flex min-w-0 flex-wrap gap-2">
            <input type="search" aria-label={t('warehouse.searchJobSkuOrderPlaceholder')} value={dispatchSearch} onChange={e => setDispatchSearch(e.target.value)} placeholder={t('warehouse.searchJobSkuOrderPlaceholder')} className={`${inputClass} min-w-0 basis-full sm:basis-auto flex-1`} />
            <select aria-label={t('warehouse.allJobTypes')} value={assignJobFilter} onChange={e => setAssignJobFilter(e.target.value)} className={`${inputClass} min-w-0 max-w-full flex-1 sm:flex-none cursor-pointer`}>
                <option value="ALL">{t('warehouse.allJobTypes')}</option>
                {Object.entries(jobTypeLabels).map(([type, key]) => <option key={type} value={type}>{t(key)}</option>)}
            </select>
            <select aria-label={t('warehouse.allPriorities')} value={dispatchPriorityFilter} onChange={e => setDispatchPriorityFilter(e.target.value)} className={`${inputClass} min-w-0 max-w-full flex-1 sm:flex-none cursor-pointer`}>
                <option value="ALL">{t('warehouse.allPriorities')}</option>
                <option value="Critical">{t('warehouse.criticalStatus')}</option>
                <option value="High">{t('warehouse.highStatus')}</option>
                <option value="Normal">{t('warehouse.normalStatus')}</option>
            </select>
            <select aria-label={t('warehouse.sortByPriorityFirst')} value={assignSortBy} onChange={e => setAssignSortBy(e.target.value)} className={`${inputClass} min-w-0 max-w-full flex-1 sm:flex-none cursor-pointer`}>
                <option value="priority">{t('warehouse.sortByPriorityFirst')}</option>
                <option value="date">{t('warehouse.sortByOldestFirst')}</option>
                <option value="items">{t('warehouse.sortByItemCount')}</option>
                <option value="eta">{t('warehouse.sortByEstimatedDuration')}</option>
            </select>
        </div>
    </header>;
};
