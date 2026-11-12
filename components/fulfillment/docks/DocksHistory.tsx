import React, { useState, useMemo, useEffect } from 'react';
import { History as HistoryIcon, Search, Clock, User as UserIcon } from 'lucide-react';
import Pagination from '../../shared/Pagination';
import { PurchaseOrder } from '../../../types';
import { resolveFulfillmentWorker } from '../../../utils/fulfillmentUserResolver';

interface DocksHistoryProps {
    orders: PurchaseOrder[];
    t: (key: string) => string;
}

import { hasRecordedDockReceipt } from '../../../utils/dockHistory';

const DOCK_HISTORY_PER_PAGE = 12;

export const DocksHistory: React.FC<DocksHistoryProps> = ({ orders, t }) => {
    const [search, setSearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);

    // Receipt history uses recorded receipt status, never procurement approval.
    const filteredHistory = useMemo(() => {
        return orders.filter((po: any) => {
            // Approval does not establish that goods arrived.
            const isUnloaded = hasRecordedDockReceipt(po);
            if (!isUnloaded) return false;

            if (!search) return true;
            const q = search.toLowerCase();

            // Search product names and SKUs inside order items
            const items = po.lineItems || po.line_items || [];
            const matchesItems = items.some((item: any) =>
                (item.name || item.productName || '').toLowerCase().includes(q) ||
                (item.sku || '').toLowerCase().includes(q)
            );

            const matchesSearch =
                po.poNumber?.toLowerCase().includes(q) ||
                po.id?.toLowerCase().includes(q) ||
                po.supplierName?.toLowerCase().includes(q) ||
                po.status?.toLowerCase().includes(q) ||
                (po.approvedBy && po.approvedBy.toLowerCase().includes(q)) ||
                matchesItems;

            return matchesSearch;
        }).sort((a: any, b: any) => new Date(b.receivedAt || b.updatedAt || 0).getTime() - new Date(a.receivedAt || a.updatedAt || 0).getTime());
    }, [orders, search]);

    useEffect(() => setCurrentPage(1), [search]);

    const totalPages = Math.ceil(filteredHistory.length / DOCK_HISTORY_PER_PAGE);
    const paginatedHistory = useMemo(() => {
        const start = (currentPage - 1) * DOCK_HISTORY_PER_PAGE;
        return filteredHistory.slice(start, start + DOCK_HISTORY_PER_PAGE);
    }, [filteredHistory, currentPage]);

    return (
        <div className="ui-panel min-w-0 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <h3 className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)] flex items-center gap-2">
                    <HistoryIcon className="shrink-0 text-[var(--theme-text-secondary)]" size={18} aria-hidden="true" />
                    {t('warehouse.docks.inboundHistory')}
                </h3>

                <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)] pointer-events-none" size={16} />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                        placeholder={t('warehouse.docks.searchInboundHistory')}
                        aria-label={t('warehouse.docks.searchInboundHistory')}
                        className="ui-input w-full min-h-11 pl-10 pr-3.5 text-sm"
                    />
                </div>
            </div>

            <div className="overflow-x-auto -mx-4 sm:mx-0" role="region" aria-label={t('warehouse.docks.inboundHistory')} tabIndex={0}>
                <table className="w-full min-w-[640px]">
                    <thead>
                        <tr className="border-b border-[var(--theme-border)]">
                            <th className="px-4 py-3 text-left text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.docks.receiptRecordedAt')}</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.docks.poNumber')}</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.docks.supplierName')}</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.docks.receivedBy')}</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.docks.items')}</th>
                            <th className="px-4 py-3 text-right text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.docks.status')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--theme-border)]">
                        {paginatedHistory.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="px-4 py-10 text-center text-[var(--theme-text-muted)] text-xs font-semibold">
                                    {t('warehouse.docks.noRecordedReceipts')}
                                </td>
                            </tr>
                        ) : (
                            paginatedHistory.map((po: any) => (
                                <tr key={po.id} className="hover:bg-[var(--theme-bg-subtle)] transition-colors group">
                                    <td className="px-4 py-3.5">
                                        <div className="flex items-center gap-1.5 text-[var(--theme-text-muted)]">
                                            <Clock size={12} />
                                            <span className="text-[11px] font-mono tabular-nums">
                                                {po.receivedAt ? new Date(po.receivedAt).toLocaleString() : t('warehouse.docks.notRecorded')}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <span className="text-xs font-mono font-semibold text-[var(--theme-text-primary)]">{po.poNumber || po.id.slice(0, 8)}</span>
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <span className="text-xs font-medium text-[var(--theme-text-secondary)]">{po.supplierName}</span>
                                    </td>
                                    <td className="px-4 py-3.5">
                                        {(() => {
                                            const receiver = resolveFulfillmentWorker({
                                                userId: po.receivedBy,
                                                job: null,
                                                employees: [],
                                                sites: [],
                                                siteId: po.siteId
                                            });
                                            return (
                                                <div className="flex items-center gap-2">
                                                    <div className="w-5 h-5 rounded-full bg-[var(--theme-bg-subtle)] flex items-center justify-center shrink-0">
                                                        <UserIcon size={11} className="text-[var(--theme-text-secondary)]" aria-hidden="true" />
                                                    </div>
                                                    <span className="text-xs font-medium text-[var(--theme-text-secondary)] break-words leading-tight">
                                                        {po.receivedBy ? receiver.name : t('warehouse.docks.notRecorded')}
                                                    </span>
                                                </div>
                                            );
                                        })()}
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <span className="text-xs tabular-nums text-[var(--theme-text-secondary)]">{po.lineItems?.length || 0}</span>
                                    </td>
                                    <td className="px-4 py-3.5 text-right">
                                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider ${
                                            po.status === 'Approved' ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]' :
                                            po.status === 'Received' ? 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)]' :
                                            'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-muted)] border border-[var(--theme-border)]'
                                        }`}>
                                            {po.status === 'Approved' ? t('warehouse.docks.statusApproved') : po.status === 'Received' ? t('warehouse.docks.statusReceived') : po.status === 'Partially Received' ? t('warehouse.docks.statusPartial') : po.status}
                                        </span>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
                <div className="mt-4 flex justify-center">
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={filteredHistory.length}
                        itemsPerPage={DOCK_HISTORY_PER_PAGE}
                        onPageChange={setCurrentPage}
                        itemName="history"
                    />
                </div>
            )}
        </div>
    );
};
