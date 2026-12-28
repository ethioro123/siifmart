import React, { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useStoreInventoryClosing } from '../../../hooks/useStoreInventoryClosing';
import type { ClosingCommand, ClosingItem, ClosingResult } from '../../../types/store-inventory-closing';

const getCountryTimeZone = (country: string) =>
    country === 'ET' ? 'Africa/Addis_Ababa' : 'Africa/Nairobi';
const actionClass = 'ui-action min-h-11 disabled:opacity-50';

function CountEntry({ item, pending, onSave }: { item: ClosingItem; pending: boolean; onSave: (quantity: number) => void }) {
    const { t } = useLanguage();
    const [quantity, setQuantity] = useState('');
    return <li className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center border-b border-[var(--theme-border)] py-3">
        <div className="min-w-0 break-words"><strong>{item.name}</strong><span className="block text-sm text-[var(--theme-text-secondary)]">{item.sku}</span></div>
        {item.countState === 'first' || item.countState === 'recount' ? (
            <form className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" onSubmit={(event) => {
                event.preventDefault();
                if (quantity.trim() && Number.isFinite(Number(quantity))) onSave(Number(quantity));
            }}>
                <input type="number" min="0" max="1000000000" step="0.0001" inputMode="decimal" required value={quantity}
                    aria-label={t('warehouse.closingQuantityFor', { item: item.sku || item.name })}
                    className="ui-input min-h-12 w-full sm:w-28" onChange={(event) => setQuantity(event.target.value)} disabled={pending} />
                <button type="submit" className={`${actionClass} ui-action--primary min-h-12`} disabled={pending || !quantity.trim()}>
                    {t(item.countState === 'recount' ? 'warehouse.recountWord' : 'warehouse.recordWord')}
                </button>
            </form>
        ) : <span className="text-sm text-[var(--theme-text-secondary)]">
            {t(item.countState === 'waiting' ? 'warehouse.waitingForAnotherWorker' : 'warehouse.countRecorded')}
        </span>}
    </li>;
}

function ClosingTable({ items }: { items: ClosingItem[] }) {
    const { t, language } = useLanguage();
    const formatQuantity = new Intl.NumberFormat(language, { maximumFractionDigits: 4 });
    const columns = ['closingSold', 'closingExpected', 'closingCounted', 'closingShortage'];
    return <div className="min-w-0 md:overflow-x-auto" role="region" aria-label={t('warehouse.storeClosing')}>
        <table role="table" className="block w-full text-sm md:table md:min-w-[34rem]">
            <thead role="rowgroup" className="sr-only text-[var(--theme-text-secondary)] md:not-sr-only md:table-header-group"><tr role="row">
                <th scope="col" role="columnheader" className="p-3 text-start">{t('warehouse.closingProduct')}</th>
                {columns.map((label) =>
                    <th key={label} scope="col" role="columnheader" className="p-3 text-end">{t(`warehouse.${label}`)}</th>)}
            </tr></thead>
            <tbody role="rowgroup" className="block space-y-3 md:table-row-group md:space-y-0">
                {items.map((item) => <tr key={item.id} role="row" className="grid min-w-0 grid-cols-2 gap-2 rounded-xl border border-[var(--theme-border)] p-3 md:table-row md:rounded-none md:border-x-0 md:border-b-0 md:p-0">
                    <th scope="row" role="rowheader" className="col-span-2 min-w-0 break-words text-start font-semibold md:p-3 md:font-medium">{item.name}
                        <span className="block text-xs text-[var(--theme-text-secondary)]">{item.sku || t('warehouse.closingWithoutSku')}</span>
                    </th>
                    {[item.sold, item.expected, item.counted, item.shortage].map((quantity, index) =>
                        <td key={columns[index]} role="cell" className={`min-w-0 break-words tabular-nums md:p-3 md:text-end ${index === 3 && quantity !== null && quantity > 0 ? 'font-semibold text-[var(--theme-status-danger-text)]' : ''}`}>
                            <span aria-hidden="true" className="block text-xs font-normal text-[var(--theme-text-secondary)] md:hidden">{t(`warehouse.${columns[index]}`)}</span>
                            {quantity === null ? '—' : formatQuantity.format(quantity)}
                        </td>)}
                </tr>)}
            </tbody>
        </table>
    </div>;
}

export function StoreInventoryClosing({ siteId, country, viewerId }: { siteId: string; country: string; viewerId: string }) {
    const { t } = useLanguage();
    const timeZone = getCountryTimeZone(country);
    const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone });
    const closingTime = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
    const today = localDay.format(new Date());
    const [date, setDate] = useState(today);
    const [page, setPage] = useState(0);
    const [shortages, setShortages] = useState(false);
    const [error, setError] = useState<Exclude<ClosingResult, 'saved'> | 'failed' | null>(null);
    const [confirmCancel, setConfirmCancel] = useState(false);
    const { closing, command } = useStoreInventoryClosing({ siteId, country, date }, viewerId, page, shortages);
    const report = closing.data;
    const activeDate = report?.status === 'none' ? report.activeDate : null;
    const active = report?.status === 'counting';
    const complete = report?.status === 'completed';
    const pending = command.isPending;

    const selectDate = (selected: string) => {
        setDate(selected);
        setPage(0);
        setShortages(false);
        setConfirmCancel(false);
        setError(null);
    };
    const run = async (action: ClosingCommand) => {
        setError(null);
        try {
            const result = await command.mutateAsync(action);
            if (result !== 'saved') setError(result);
            else if (action.action !== 'count') {
                setPage(0);
                setConfirmCancel(false);
            }
        } catch {
            setError('failed');
        }
    };

    return <section className="ui-panel min-w-0 space-y-4 p-4 sm:p-5" aria-label={t('warehouse.storeClosing')}>
        <header className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="flex items-center gap-2 font-semibold"><ClipboardCheck size={20} aria-hidden="true" />{t('warehouse.storeClosing')}</h2>
            <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm">{t('warehouse.closingDate')}
                    <input type="date" value={date} max={today} disabled={pending} onChange={(event) => selectDate(event.target.value)}
                        className="ui-input mt-1 block min-h-11" />
                </label>
                <button type="button" className={actionClass} disabled={!date || pending || closing.isFetching} onClick={() => void closing.refetch()}>{t('warehouse.closingRefresh')}</button>
            </div>
        </header>
        {closing.isLoading && <p role="status">{t('warehouse.closingLoading')}</p>}
        {closing.isError && <p role="alert">{t('warehouse.closingReadFailed')}</p>}
        {error && <p role="alert" className="text-[var(--theme-status-danger-text)]">{t(`warehouse.closingResult_${error}`)}</p>}
        {report?.status === 'none' && <div className="space-y-3 text-sm">
            <p>{t('warehouse.closingNone')}</p>
            {activeDate && <button type="button" className={actionClass} onClick={() => selectDate(activeDate)}>{t('warehouse.closingResume', { date: activeDate })}</button>}
            {!activeDate && report.canManage && date === today && <>
                <p className="text-[var(--theme-text-secondary)]">{t('warehouse.closingBeforeStart')}</p>
                <button type="button" className={actionClass} disabled={pending || closing.isError} onClick={() => void run({ action: 'start' })}>{t('warehouse.closingStart')}</button>
            </>}
        </div>}
        {report?.status === 'restricted' && <p>{t('warehouse.closingRestricted')}</p>}
        {(active || complete) && <>
            <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.closingSnapshot', { time: closingTime.format(new Date(report.startedAt)) })}</p>
            {active ? <>
                <p role="status" className="text-sm">{t('warehouse.closingRemaining', { count: report.remaining })}</p>
                <ul>{report.items.map((item) => <CountEntry key={item.id} item={item} pending={pending || closing.isError}
                    onSave={(quantity) => void run({ action: 'count', closingId: report.id, itemId: item.id, quantity })} />)}</ul>
                {report.canManage && <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={actionClass} disabled={pending || closing.isError || report.remaining > 0}
                        onClick={() => void run({ action: 'finish', closingId: report.id })}>{t('warehouse.closingFinish')}</button>
                    {confirmCancel ? <>
                        <span className="text-sm">{t('warehouse.closingCancelQuestion')}</span>
                        <button type="button" className={actionClass} disabled={pending}
                            onClick={() => void run({ action: 'cancel', closingId: report.id })}>{t('warehouse.cancelSession')}</button>
                        <button type="button" className={actionClass} disabled={pending} onClick={() => setConfirmCancel(false)}>{t('warehouse.closingKeep')}</button>
                    </> : <button type="button" className={actionClass} disabled={pending} onClick={() => setConfirmCancel(true)}>{t('warehouse.cancelSession')}</button>}
                </div>}
            </> : <>
                <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.closingReportHint')}</p>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" checked={shortages} onChange={(event) => { setShortages(event.target.checked); setPage(0); }} />{t('warehouse.closingShortagesOnly')}
                </label>
                {report.items.length > 0 ? <ClosingTable items={report.items} /> : <p>{t(shortages ? 'warehouse.closingNoShortages' : 'warehouse.closingNoItems')}</p>}
            </>}
            {(page > 0 || report.hasMore) && <nav aria-label={t('warehouse.closingPages')} className="flex flex-wrap items-center gap-2">
                <button type="button" className={actionClass} disabled={page === 0 || pending} onClick={() => setPage(page - 1)}>{t('warehouse.closingPrevious')}</button>
                <span className="text-sm">{t('warehouse.closingPage', { page: page + 1 })}</span>
                <button type="button" className={actionClass} disabled={!report.hasMore || pending} onClick={() => setPage(page + 1)}>{t('warehouse.closingNext')}</button>
            </nav>}
        </>}
    </section>;
}
