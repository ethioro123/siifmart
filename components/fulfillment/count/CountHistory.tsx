import React, { useMemo, useState } from 'react';
import { History as HistoryIcon, Search } from 'lucide-react';
import type { Product, StockMovement } from '../../../types';
import { formatDateTime } from '../../../utils/formatting';
import Pagination from '../../shared/Pagination';
import { useLanguage } from '../../../contexts/LanguageContext';

interface CountHistoryProps {
    movements: StockMovement[];
    products: Product[];
    setSelectedJob: (job: StockMovement) => void;
    setIsDetailsOpen: (open: boolean) => void;
}

const COUNT_HISTORY_PER_PAGE = 20;

export const CountHistory: React.FC<CountHistoryProps> = ({ movements, products, setSelectedJob, setIsDetailsOpen }) => {
    const { t } = useLanguage();
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase();
        return movements.filter(movement => {
            const reason = (movement.reason || '').toLowerCase();
            if (!reason.includes('count') && !reason.includes('adjustment')) return false;
            if (!query) return true;
            const product = products.find(candidate => candidate.id === movement.productId);
            return [movement.id, movement.reason, movement.productName, product?.name, product?.sku]
                .some(value => (value || '').toLowerCase().includes(query));
        });
    }, [movements, products, search]);
    const pages = Math.max(1, Math.ceil(filtered.length / COUNT_HISTORY_PER_PAGE));
    const safePage = Math.min(page, pages);
    const visible = filtered.slice((safePage - 1) * COUNT_HISTORY_PER_PAGE, safePage * COUNT_HISTORY_PER_PAGE);
    const movementTypeKey: Record<StockMovement['type'], string> = {
        IN: 'warehouse.countMovementIn', OUT: 'warehouse.countMovementOut',
        TRANSFER: 'warehouse.countMovementTransfer', ADJUSTMENT: 'warehouse.countMovementAdjustment',
    };

    return <section className="min-w-0 space-y-4" aria-label={t('warehouse.countHistory')}>
        <header className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
                <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]">
                    <HistoryIcon size={18} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                    {t('warehouse.countHistory')}
                </h3>
                <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.recentVarianceAdjustments')}</p>
            </div>
            <div className="relative min-w-0 md:w-72">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                <input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}
                    aria-label={t('warehouse.searchHistory')} placeholder={t('warehouse.searchHistory')}
                    className="ui-input min-h-11 w-full min-w-0 pl-10 pr-3 text-sm" />
            </div>
        </header>
        {visible.length ? <>
            <ul className="grid min-w-0 grid-cols-1 gap-2 sm:gap-3 md:grid-cols-2 xl:grid-cols-3">
                {visible.map(movement => {
                    const product = products.find(candidate => candidate.id === movement.productId);
                    return <li key={movement.id} className="min-w-0">
                        <button type="button" onClick={() => { setSelectedJob(movement); setIsDetailsOpen(true); }}
                            className="ui-card flex h-full min-w-0 w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">
                            <span className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                                <span className="min-w-0 break-all font-mono text-xs text-[var(--theme-text-secondary)]">{movement.id}</span>
                                <span className="text-xs font-medium text-[var(--theme-text-secondary)]">{t(movementTypeKey[movement.type])}</span>
                            </span>
                            <span className="min-w-0 break-words text-sm font-semibold text-[var(--theme-text-primary)]">
                                {product?.name || movement.productName || t('warehouse.unknownItem')}
                            </span>
                            {product?.sku && <span className="min-w-0 break-all font-mono text-xs text-[var(--theme-text-secondary)]">{product.sku}</span>}
                            <span className="mt-auto flex min-w-0 flex-wrap items-end justify-between gap-2 border-t border-[var(--theme-border)] pt-2">
                                <time dateTime={movement.date} className="text-xs text-[var(--theme-text-secondary)]">{formatDateTime(movement.date)}</time>
                                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--theme-text-primary)]">{movement.quantity} <span className="font-sans text-xs font-normal text-[var(--theme-text-secondary)]">{t('warehouse.units')}</span></span>
                            </span>
                        </button>
                    </li>;
                })}
            </ul>
            <Pagination currentPage={safePage} totalPages={pages} totalItems={filtered.length} itemsPerPage={COUNT_HISTORY_PER_PAGE} onPageChange={setPage} itemName={t('warehouse.historyItemName')} />
        </> : <div className="ui-panel min-w-0 p-6 text-center sm:p-8">
            <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.noMatchingHistory')}</p>
        </div>}
    </section>;
};

export default CountHistory;
