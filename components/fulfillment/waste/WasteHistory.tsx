import React, { useEffect, useMemo, useState } from 'react';
import { History as HistoryIcon, Search, UserCheck } from 'lucide-react';
import Pagination from '../../shared/Pagination';
import type { Employee, Product, StockMovement } from '../../../types';
import { formatDateTime } from '../../../utils/formatting';
import { resolveFulfillmentWorker } from '../../../utils/fulfillmentUserResolver';
import { useLanguage } from '../../../contexts/LanguageContext';

interface WasteHistoryProps {
    movements: StockMovement[];
    products: Product[];
    employees?: Employee[];
    setSelectedJob(job: StockMovement): void;
    setIsDetailsOpen: (isOpen: boolean) => void;
}

const WASTE_HISTORY_PER_PAGE = 12;

export const WasteHistory: React.FC<WasteHistoryProps> = ({
    movements,
    products,
    employees = [],
    setSelectedJob,
    setIsDetailsOpen
}) => {
    const { t } = useLanguage();
    const [search, setSearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);

    useEffect(() => {
        setCurrentPage(1);
    }, [search]);

    const filteredHistory = useMemo(() => {
        const q = search.trim().toLowerCase();
        const wasteMoves = movements.filter(m => {
            const reason = (m.reason || '').toLowerCase();
            return reason.includes('waste') || reason.includes('spoilage');
        });
        return wasteMoves.filter(m => {
            if (!q) return true;
            const product = products.find(p => p.id === m.productId);

            return (
                (m.productName || '').toLowerCase().includes(q) ||
                (product?.name || '').toLowerCase().includes(q) ||
                (product?.sku || '').toLowerCase().includes(q) ||
                m.id.toLowerCase().includes(q) ||
                (m.reason || '').toLowerCase().includes(q)
            );
        });
    }, [movements, products, search]);

    const totalPages = Math.ceil(filteredHistory.length / WASTE_HISTORY_PER_PAGE);
    const safePage = Math.min(Math.max(1, currentPage), Math.max(1, totalPages));

    const paginatedHistory = useMemo(() => {
        const start = (safePage - 1) * WASTE_HISTORY_PER_PAGE;
        return filteredHistory.slice(start, start + WASTE_HISTORY_PER_PAGE);
    }, [filteredHistory, safePage]);

    return (
        <div className="min-w-0 space-y-4 pb-8">
            <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                    <h4 className="flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]">
                        <HistoryIcon size={18} className="text-[var(--theme-text-secondary)]" aria-hidden="true" />
                        {t('warehouse.wasteLogsTitle')}
                    </h4>
                    <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">
                        {t('warehouse.wasteHistorySubtitle')}
                    </p>
                </div>

                {/* History Search */}
                <div className="relative w-full min-w-0 md:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)]" size={15} />
                    <input
                        type="text"
                        placeholder={t('warehouse.searchHistoryPlaceholder')}
                        aria-label={t('warehouse.searchHistoryPlaceholder')}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="ui-input min-h-11 w-full min-w-0 pl-10 pr-4 text-sm"
                    />
                </div>
            </div>

            {paginatedHistory.length > 0 ? (
                <>
                    <div className="grid min-w-0 grid-cols-1 gap-2 sm:gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {paginatedHistory.map((m) => {
                            const product = products.find(p => p.id === m.productId);
                            const rawReason = String(m.reason || '').replace(/^Waste:\s*/i, '');
                            const reasonName = /^(Expired|Damaged|Spoiled|Theft|Other)\b/i.exec(rawReason)?.[1];
                            const reasonKey = reasonName ? `warehouse.reason${reasonName[0].toUpperCase()}${reasonName.slice(1).toLowerCase()}` : '';
                            const reasonLabel = reasonKey ? `${t(reasonKey)}${rawReason.slice(reasonName?.length || 0)}` : rawReason;
                            const legacyMovement = m as StockMovement & { userId?: string; user_id?: string; userName?: string; user?: string; site_id?: string };
                            const rawUser = legacyMovement.userId || legacyMovement.user_id || legacyMovement.userName || legacyMovement.user || m.performedBy;
                            const resolved = resolveFulfillmentWorker({
                                userId: rawUser,
                                job: null,
                                employees,
                                sites: [],
                                siteId: m.siteId || legacyMovement.site_id
                            });
                            const workerName = resolved.code ? `${resolved.name} (${resolved.code})` : resolved.name;

                            return (
                                <button
                                    type="button"
                                    key={m.id}
                                    onClick={() => {
                                        setSelectedJob(m);
                                        setIsDetailsOpen(true);
                                    }}
                                    className="ui-card min-w-0 p-4 text-left transition-colors hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]"
                                >
                                    <div className="mb-2 flex min-w-0 flex-wrap items-start justify-between gap-2">
                                        <span className="break-all font-mono text-xs text-[var(--theme-text-secondary)]">{m.id.slice(0, 8)}</span>
                                        <span className="break-words text-xs font-medium text-[var(--theme-status-danger-text)]">
                                            {reasonLabel}
                                        </span>
                                    </div>
                                    <div className="mb-2 min-w-0 space-y-1">
                                        <p className="break-words text-sm font-semibold text-[var(--theme-text-primary)]">{product?.name || m.productName || t('warehouse.unknownItem')}</p>
                                        {product?.sku && <p className="break-all font-mono text-xs text-[var(--theme-text-secondary)]">{product.sku}</p>}
                                    </div>
                                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--theme-border)] pt-2 text-xs">
                                        <div className="flex min-w-0 items-center gap-1 text-[var(--theme-text-secondary)]">
                                            <UserCheck size={14} className="shrink-0" aria-hidden="true" />
                                            <span className="break-words leading-tight">{t('warehouse.byWorker', { name: workerName })}</span>
                                        </div>
                                        <div className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[var(--theme-text-primary)]">
                                            {m.quantity} <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t('warehouse.unitsWord')}</span>
                                        </div>
                                    </div>
                                    <p className="mt-1 text-xs text-[var(--theme-text-secondary)]">{formatDateTime(m.date)}</p>
                                </button>
                            );
                        })}
                    </div>
                    <Pagination
                        currentPage={safePage}
                        totalPages={totalPages}
                        totalItems={filteredHistory.length}
                        itemsPerPage={WASTE_HISTORY_PER_PAGE}
                        onPageChange={setCurrentPage}
                        itemName={t('warehouse.historyItemName')}
                    />
                </>
            ) : (
                <div className="ui-panel min-w-0 p-6 text-center sm:p-8">
                    <p className="text-sm text-[var(--theme-text-secondary)]">
                        {t('warehouse.noMatchingWasteHistory')}
                    </p>
                </div>
            )}
        </div>
    );
};
