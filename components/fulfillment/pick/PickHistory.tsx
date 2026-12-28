import { useState } from 'react';
import { History, Search } from 'lucide-react';
import type { Employee, User, WMSJob } from '../../../types';
import { formatDateTime } from '../../../utils/formatting';
import { resolveFulfillmentWorker } from '../../../utils/fulfillmentUserResolver';
import { formatJobId } from '../../../utils/jobIdFormatter';
import Pagination from '../../shared/Pagination';

interface Props {
    historicalJobs: WMSJob[];
    resolveOrderRef: (ref?: string) => string;
    openJob: (job: WMSJob) => void;
    employees: Employee[];
    user: User | null;
    loading: boolean;
    error: boolean;
    hasMore: boolean;
    onRetry: () => void;
    onLoadMore: () => void;
    t: (key: string) => string;
}

export function PickHistory({ historicalJobs, resolveOrderRef, openJob, employees, user, loading, error, hasMore, onRetry, onLoadMore, t }: Props) {
    const [search, setSearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const perPage = 12;
    const term = search.trim().toLowerCase();
    const records = historicalJobs.map(job => {
        const completed = job.status === 'Completed';
        const worker = resolveFulfillmentWorker({
            userId: completed ? job.completedBy : undefined, recordedOnly: true,
            missingLabel: t('warehouse.unknownWorker'), job, employees, currentUser: user, siteId: job.siteId
        });
        return { job, completed, worker, reference: formatJobId(job), orderRef: resolveOrderRef(job.orderRef) };
    }).filter(({ job, worker, reference, orderRef }) =>
        [job.id, job.status, job.notes, job.orderRef, reference, orderRef, worker.name, worker.code, job.pickSummary?.productSearch]
            .some(value => value?.toLowerCase().includes(term))
    );
    const pages = Math.ceil(records.length / perPage);
    const page = Math.min(currentPage, Math.max(pages, 1));

    return <section className="space-y-4" aria-labelledby="pick-history-title">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 id="pick-history-title" className="flex items-center gap-2 text-lg font-semibold">
                <History size={18} aria-hidden="true" /> {t('warehouse.pickHistory')}
            </h3>
            <div className="relative w-full sm:max-w-80">
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-3.5" />
                <input type="search" className="ui-input min-h-11 w-full ps-9"
                    aria-label={t('warehouse.picking.searchPickHistory')} placeholder={t('warehouse.picking.searchPickHistory')}
                    value={search} onChange={event => { setSearch(event.target.value); setCurrentPage(1); }} />
            </div>
        </div>
        {loading && <p role="status">{t('warehouse.recoveryLoading')}</p>}
        {error && <div role="alert" className="ui-panel flex flex-wrap items-center gap-3 p-3">
            <p>{t('warehouse.picking.pickHistoryUnavailable')}</p>
            <button type="button" className="ui-btn ui-btn-secondary min-h-11" onClick={onRetry}>{t('warehouse.recoveryRetry')}</button>
        </div>}
        {!loading && !error && !records.length && <p className="ui-panel p-4">{t('warehouse.noHistoryFound')}</p>}
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {records.slice((page - 1) * perPage, page * perPage).map(({ job, completed, worker, reference, orderRef }) =>
                <li key={job.id} className="ui-card min-w-0">
                    <button type="button" className="flex min-h-11 w-full flex-col gap-2 rounded-xl p-4 text-start focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]" onClick={() => openJob(job)}>
                        <span className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
                            <strong className="break-all">{reference}</strong>
                            {t(completed ? 'warehouse.completed' : 'warehouse.cancelled')}
                        </span>
                        {orderRef && <span className="break-all text-sm text-[var(--theme-text-secondary)]">{orderRef}</span>}
                        {job.pickSummary?.productName && <span className="break-words text-sm">{job.pickSummary.productName}</span>}
                        {completed && <span className="break-words text-sm text-[var(--theme-text-secondary)]">
                            {t('warehouse.completedBy')} <strong>{worker.name}</strong>{worker.code && ` (${worker.code})`}
                            <span className="block">{job.completedAt
                                ? <time dateTime={job.completedAt}>{formatDateTime(job.completedAt, { showTime: true, includeYear: true })}</time>
                                : t('warehouse.completionTimeUnrecorded')}</span>
                        </span>}
                    </button>
                </li>)}
        </ul>
        {pages > 1 && <Pagination currentPage={page} totalPages={pages} totalItems={records.length}
            itemsPerPage={perPage} onPageChange={setCurrentPage} itemName={t('warehouse.records')} />}
        {hasMore && !error && <button type="button" className="ui-btn ui-btn-secondary min-h-11" disabled={loading} onClick={onLoadMore}>
            {t('warehouse.historyMore')}
        </button>}
    </section>;
}
