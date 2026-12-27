import { useInfiniteQuery } from '@tanstack/react-query';
import { formatDateTime } from '../../../utils/formatting';
import { receivingWorkbenchService } from '../../../services/receiving-workbench.service';

interface Props {
    site: string;
    country: string;
    actor: string;
    role: string;
    t: (key: string) => string;
}

export function ReceivingReceiptHistory({ site, country, actor, role, t }: Props) {
    const history = useInfiniteQuery({
        queryKey: ['receiving-receipts', country, site, actor, role],
        initialPageParam: undefined as { created_at: string; id: string } | undefined,
        queryFn: ({ pageParam }) => receivingWorkbenchService.history(site, country, pageParam),
        getNextPageParam: page => page.length === 25 ? page[page.length - 1] : undefined
    });
    const receipts = history.data?.pages.flat() ?? [];
    const action = 'ui-btn ui-btn-secondary min-h-11';
    return (
        <section className="ui-card space-y-3 p-4" aria-labelledby="receiving-recorded-receipts">
            <h3 id="receiving-recorded-receipts" className="font-semibold">{t('warehouse.receivingRecordedReceipts')}</h3>
            {history.isPending && <p role="status">{t('warehouse.receiptLoading')}</p>}
            {history.isError && <div role="alert">
                <p>{t('warehouse.receiptLoadFailed')}</p>
                <button type="button" className={action} onClick={() => void history.refetch()}>{t('warehouse.receiptRefresh')}</button>
            </div>}
            {!history.isPending && !history.isError && receipts.length === 0 && <p>{t('warehouse.receiptNoCounts')}</p>}
            <ul className="divide-y divide-[var(--theme-border)]">
                {receipts.map(receipt => (
                    <li key={receipt.id} className="grid gap-1 py-3 sm:grid-cols-2">
                        <span className="break-words"><strong>{receipt.po_number || '—'}</strong> · {receipt.product_name || receipt.sku || '—'}</span>
                        <span className="break-words text-sm text-[var(--theme-text-secondary)] sm:text-end">
                            {receipt.employee_name || t('warehouse.unknownWorker')} · <time dateTime={receipt.created_at}>{formatDateTime(receipt.created_at, { showTime: true, includeYear: true })}</time>
                        </span>
                    </li>
                ))}
            </ul>
            {history.hasNextPage && <button type="button" className={action} disabled={history.isFetching} onClick={() => void history.fetchNextPage()}>{t('warehouse.historyMore')}</button>}
        </section>
    );
}
