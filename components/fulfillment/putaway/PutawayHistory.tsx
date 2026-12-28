import { useState, useEffect } from 'react';
import { Box, History as HistoryIcon, MapPin, Search } from 'lucide-react';
import Pagination from '../../shared/Pagination';
import type { Employee, Site, WMSJob } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { formatDateTime } from '../../../utils/formatting';
import { useStore } from '../../../contexts/CentralStore';
import { resolveFulfillmentWorker } from '../../../utils/fulfillmentUserResolver';

interface PutawayHistoryProps {
    historicalJobs: WMSJob[];
    resolveOrderRef: (ref?: string) => string;
    setSelectedJob: (job: WMSJob) => void;
    setIsDetailsOpen: (open: boolean) => void;
    employees: Employee[];
    sites?: Site[];
    loading?: boolean;
    error?: boolean;
    hasMore?: boolean;
    onRetry?: () => void;
    onLoadMore?: () => void;
    t: (key: string, params?: Record<string, string | number>) => string;
}

export function PutawayHistory({
    historicalJobs, resolveOrderRef, setSelectedJob, setIsDetailsOpen, employees, sites = [],
    loading, error, hasMore, onRetry, onLoadMore, t
}: PutawayHistoryProps) {
    const { user } = useStore();
    const [search, setSearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        const query = window.matchMedia('(max-width: 767px)');
        setIsMobile(query.matches);
        const handler = (event: MediaQueryListEvent) => {
            setIsMobile(event.matches);
            setCurrentPage(1);
        };
        query.addEventListener('change', handler);
        return () => query.removeEventListener('change', handler);
    }, []);

    const term = search.trim().toLowerCase();
    const perPage = isMobile ? 2 : 12;
    const records = historicalJobs.filter(job => job.type === 'PUTAWAY').map(job => {
        const completed = job.status === 'Completed';
        const worker = resolveFulfillmentWorker({
            userId: job.completedBy, recordedOnly: true, missingLabel: t('warehouse.unknownWorker'),
            job, employees, sites, currentUser: user, siteId: job.siteId
        });
        const summary = job.putawaySummary;
        const quantity = summary?.placedCount ?? null;
        const bins = summary?.bins ?? [];
        const reference = formatJobId(job);
        const orderRef = resolveOrderRef(job.orderRef);
        return { job, completed, worker, summary, quantity, bins, reference, orderRef };
    }).filter(({ job, worker, summary, bins, reference, orderRef }) => [
        reference, orderRef, job.orderRef, job.id, job.notes, job.status, worker.name, worker.code,
        ...bins, summary?.productSearch
    ].some(value => value?.toLowerCase().includes(term)));

    const totalPages = Math.ceil(records.length / perPage);
    const page = Math.max(1, Math.min(currentPage, totalPages));
    const visible = records.slice((page - 1) * perPage, page * perPage);

    return (
        <section className="space-y-4" aria-labelledby="putaway-history-title">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h3 id="putaway-history-title" className="flex items-center gap-2 text-lg font-semibold">
                    <HistoryIcon size={18} aria-hidden="true" /> {t('warehouse.putaway.history')}
                </h3>
                <div className="relative w-full sm:max-w-80">
                    <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-3.5" />
                    <input type="search" className="ui-input min-h-11 w-full ps-9"
                        aria-label={t('warehouse.searchHistoryPlaceholder')} placeholder={t('warehouse.searchHistoryPlaceholder')}
                        value={search} onChange={event => { setSearch(event.target.value); setCurrentPage(1); }}
                    />
                </div>
            </div>
            {loading && <p role="status">{t('warehouse.recoveryLoading')}</p>}
            {error && <div role="alert" className="ui-panel flex flex-wrap items-center gap-3 p-3">
                <p>{t('warehouse.putaway.historyUnavailable')}</p>
                <button type="button" className="ui-btn ui-btn-secondary min-h-11" onClick={onRetry}>{t('warehouse.recoveryRetry')}</button>
            </div>}
            {!loading && !error && records.length === 0 && <p className="ui-panel p-4">{t('warehouse.noHistoryFound')}</p>}
            {visible.length > 0 && <>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {visible.map(({ job, completed, worker, summary, quantity, bins, reference, orderRef }) => (
                        <li key={job.id} className="ui-card min-w-0">
                            <button type="button" className="flex min-h-11 w-full flex-col gap-2 rounded-xl p-4 text-start focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]"
                                onClick={() => { setSelectedJob(job); setIsDetailsOpen(true); }}>
                                <span className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
                                    <strong className="break-all">{reference}</strong>
                                    <span>{t(completed ? 'warehouse.completed' : 'warehouse.cancelled')}</span>
                                </span>
                                <span className="break-words text-sm">{summary?.productName || t('warehouse.putaway.putaway')}{job.items > 1 && ` +${job.items - 1}`}</span>
                                {orderRef && <span className="break-all text-sm text-[var(--theme-text-secondary)]">{orderRef}</span>}
                                {bins.length > 0 && <span className="flex items-start gap-2 text-sm"><MapPin size={16} aria-hidden="true" className="shrink-0" />{bins.join(', ')}</span>}
                                <span className="flex items-center gap-2 text-sm"><Box size={16} aria-hidden="true" />
                                    {quantity === null ? t('warehouse.putaway.quantityUnrecorded') : t('warehouse.putaway.placedUnits', { count: quantity })}
                                </span>
                                {completed && <span className="break-words text-sm text-[var(--theme-text-secondary)]">
                                    {t('warehouse.completedBy')} <strong>{worker.name}</strong>
                                    {(worker.code || worker.displayId) && ` (${worker.code || worker.displayId})`}
                                    <span className="block">{job.completedAt
                                        ? <time dateTime={job.completedAt}>{formatDateTime(job.completedAt, { showTime: true, includeYear: true })}</time>
                                        : t('warehouse.completionTimeUnrecorded')}</span>
                                </span>}
                            </button>
                        </li>
                    ))}
                </ul>
                {totalPages > 1 && <Pagination currentPage={page} totalPages={totalPages} totalItems={records.length}
                    itemsPerPage={perPage} onPageChange={setCurrentPage} itemName={t('warehouse.records')} />}
            </>}
            {hasMore && !error && <button type="button" className="ui-btn ui-btn-secondary min-h-11" onClick={onLoadMore} disabled={loading}>
                {t('warehouse.historyMore')}
            </button>}
        </section>
    );
}
