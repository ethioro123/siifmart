import React from 'react';
import { usePOSCommand } from '../POSCommandContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useStore } from '../../../contexts/CentralStore';
import { hasPermission } from '../../../utils/permissions';
import { useNavigate } from 'react-router-dom';
import { CURRENCY_SYMBOL } from '../../../constants';
import { Receipt } from 'lucide-react';
import { posCommandSurfaceClass } from '../presentation';

export const RecentTransactions: React.FC = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { user } = useStore();
    const { filteredSales, txPage, setTxPage, TX_PER_PAGE } = usePOSCommand();
    const canAccessSalesHistory = hasPermission(user?.role, 'ACCESS_SALES');

    return (
        <div className={`${posCommandSurfaceClass} isolate flex h-full flex-col justify-between overflow-hidden p-0`}>
            <div>
                {/* Header */}
                <div className="px-3.5 sm:px-4 py-2.5 flex justify-between items-center bg-[var(--theme-bg-subtle)] border-b border-[var(--theme-border)]">
                    <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                            <Receipt className="w-3.5 h-3.5" />
                        </div>
                        <h3 className="font-semibold text-[var(--theme-text-primary)] tracking-tight text-sm">{t('posCommand.recentTransactions')}</h3>
                    </div>
                    {canAccessSalesHistory && (
                        <button
                            type="button"
                            onClick={() => navigate('/sales')}
                            className="min-h-11 inline-flex items-center px-3 rounded-xl text-xs font-semibold text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors hover:underline underline-offset-2 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                        >
                            {t('posCommand.viewAllHistory')}
                        </button>
                    )}
                </div>

                {/* Mobile Card View (Small screens) */}
                <div className="block sm:hidden divide-y divide-[var(--theme-border)]">
                    {(() => {
                        if (filteredSales.length === 0) {
                            return (
                                <div className="px-4 py-6 text-center text-xs text-[var(--theme-text-muted)] font-medium">
                                    {t('posCommand.noTransactionsFound') || 'No transactions found in this period.'}
                                </div>
                            );
                        }

                        const startIndex = (txPage - 1) * TX_PER_PAGE;
                        const paginatedTx = filteredSales.slice(startIndex, startIndex + TX_PER_PAGE);

                        return paginatedTx.map((sale) => (
                            <div key={sale.id} className="p-4 space-y-2 hover:bg-[var(--theme-bg-card-hover)] transition-colors">
                                <div className="flex items-center justify-between">
                                    <span className="font-mono text-xs font-bold text-[var(--theme-text-primary)]">
                                        {sale.id.substring(0, 8).toUpperCase()}
                                    </span>
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                        sale.status === 'Completed'
                                            ? 'text-[var(--theme-status-success-text)] bg-[var(--theme-status-success-bg)] border-[var(--theme-status-success-border)]'
                                            : sale.status === 'Pending'
                                                ? 'text-[var(--theme-status-warning-text)] bg-[var(--theme-status-warning-bg)] border-[var(--theme-status-warning-border)]'
                                                : 'text-[var(--theme-status-danger-text)] bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)]'
                                    }`}>
                                        {sale.status === 'Completed'
                                            ? t('common.completed')
                                            : sale.status === 'Pending'
                                                ? t('common.pending')
                                                : sale.status === 'Partially Refunded'
                                                    ? t('posCommand.partiallyRefunded') || 'Partially refunded'
                                                    : t('posCommand.refunded') || 'Refunded'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-[var(--theme-text-secondary)]">
                                        {sale.method === 'Cash' ? t('pos.cashSales') :
                                            sale.method === 'Card' ? t('pos.cardSales') :
                                                sale.method === 'Mobile Money' ? t('pos.mobileSales') : sale.method}
                                    </span>
                                    <span className="font-mono font-bold text-[var(--theme-text-primary)] tabular-nums">
                                        {CURRENCY_SYMBOL} {sale.total.toLocaleString()}
                                    </span>
                                </div>
                            </div>
                        ));
                    })()}
                </div>

                {/* Desktop Table View */}
                <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-[var(--theme-bg-subtle)]/60 border-b border-[var(--theme-border)]">
                            <tr>
                                <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--theme-text-secondary)]">{t('posCommand.receiptId')}</th>
                                <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--theme-text-secondary)]">{t('posCommand.method')}</th>
                                <th className="px-4 py-3 text-right text-xs font-semibold text-[var(--theme-text-secondary)]">{t('inventory.price')}</th>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-[var(--theme-text-secondary)]">{t('common.status')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--theme-border)]">
                            {(() => {
                                if (filteredSales.length === 0) {
                                    return (
                                        <tr>
                                            <td colSpan={4} className="px-4 py-10 text-center text-xs text-[var(--theme-text-muted)] font-medium">
                                                {t('posCommand.noTransactionsFound') || 'No transactions found in this period.'}
                                            </td>
                                        </tr>
                                    );
                                }

                                const startIndex = (txPage - 1) * TX_PER_PAGE;
                                const paginatedTx = filteredSales.slice(startIndex, startIndex + TX_PER_PAGE);

                                return paginatedTx.map((sale) => (
                                    <tr key={sale.id} className="hover:bg-[var(--theme-bg-card-hover)] transition-colors">
                                        <td className="px-4 py-3 text-sm font-mono font-bold text-[var(--theme-text-primary)]">{sale.id.substring(0, 8).toUpperCase()}</td>
                                        <td className="px-4 py-3 text-sm text-[var(--theme-text-secondary)]">
                                            {sale.method === 'Cash' ? t('pos.cashSales') :
                                                sale.method === 'Card' ? t('pos.cardSales') :
                                                    sale.method === 'Mobile Money' ? t('pos.mobileSales') : sale.method}
                                        </td>
                                        <td className="px-4 py-3 text-sm font-mono font-bold text-[var(--theme-text-primary)] text-right tabular-nums">{CURRENCY_SYMBOL} {sale.total.toLocaleString()}</td>
                                        <td className="px-4 py-3 text-center">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                                sale.status === 'Completed'
                                                    ? 'text-[var(--theme-status-success-text)] bg-[var(--theme-status-success-bg)] border-[var(--theme-status-success-border)]'
                                                    : sale.status === 'Pending'
                                                        ? 'text-[var(--theme-status-warning-text)] bg-[var(--theme-status-warning-bg)] border-[var(--theme-status-warning-border)]'
                                                        : 'text-[var(--theme-status-danger-text)] bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)]'
                                            }`}>
                                                {sale.status === 'Completed'
                                                    ? t('common.completed')
                                                    : sale.status === 'Pending'
                                                        ? t('common.pending')
                                                        : sale.status === 'Partially Refunded'
                                                            ? t('posCommand.partiallyRefunded') || 'Partially refunded'
                                                            : t('posCommand.refunded') || 'Refunded'}
                                            </span>
                                        </td>
                                    </tr>
                                ));
                            })()}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Pagination footer */}
            <div className="px-4 sm:px-5 py-3 bg-[var(--theme-bg-subtle)] border-t border-[var(--theme-border)] flex items-center justify-between">
                <div className="text-xs text-[var(--theme-text-secondary)] font-medium select-none">
                    {t('common.page')} {txPage} {t('common.of')} {Math.max(1, Math.ceil(filteredSales.length / TX_PER_PAGE))}
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => setTxPage(p => Math.max(1, p - 1))}
                        disabled={txPage <= 1}
                        aria-label="Previous transaction page"
                        className="min-h-11 px-4 bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-card-hover)] text-xs font-semibold rounded-xl border border-[var(--theme-border)] disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer active:scale-[0.98] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-border-focus)]"
                    >
                        {t('common.previous')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setTxPage(p => Math.min(Math.max(1, Math.ceil(filteredSales.length / TX_PER_PAGE)), p + 1))}
                        disabled={txPage >= Math.max(1, Math.ceil(filteredSales.length / TX_PER_PAGE))}
                        aria-label="Next transaction page"
                        className="min-h-11 px-4 bg-[var(--theme-primary)] hover:opacity-90 text-xs font-semibold rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer active:scale-[0.98] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-border-focus)]"
                    >
                        {t('common.next')}
                    </button>
                </div>
            </div>
        </div>
    );
};
