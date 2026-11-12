import React from 'react';
import { RefreshCw, AlertTriangle, Plus, Loader2, CheckCircle, Package, ChevronDown } from 'lucide-react';
import Pagination from '../../shared/Pagination';
import { Product, WMSJob } from '../../../types';
import { useLanguage } from '../../../contexts/LanguageContext';

interface ReplenishListProps {
    sortedReplenishItems: Product[];
    paginatedReplenishItems: Product[];
    replenishCurrentPage: number;
    replenishTotalPages: number;
    REPLENISH_ITEMS_PER_PAGE: number;
    setReplenishCurrentPage: (page: number) => void;
    selectedReplenishItems: Set<string>;
    setSelectedReplenishItems: (val: Set<string>) => void;
    expandedReplenishItem: string | null;
    setExpandedReplenishItem: (val: string | null) => void;
    creatingReplenishTask: string | null;
    setCreatingReplenishTask: (val: string | null) => void;
    sales: any[];
    wmsJobsService: any;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
    activeSite: any;
}

export const ReplenishList: React.FC<ReplenishListProps> = ({
    sortedReplenishItems,
    paginatedReplenishItems,
    replenishCurrentPage,
    replenishTotalPages,
    REPLENISH_ITEMS_PER_PAGE,
    setReplenishCurrentPage,
    selectedReplenishItems,
    setSelectedReplenishItems,
    expandedReplenishItem,
    setExpandedReplenishItem,
    creatingReplenishTask,
    setCreatingReplenishTask,
    sales,
    wmsJobsService,
    addNotification,
    activeSite
}) => {
    const { t } = useLanguage();

    const getUrgencyDisplay = (urgency: string) => {
        switch (urgency) {
            case 'Critical':
                return t('warehouse.criticalStatus');
            case 'High':
                return t('warehouse.highStatus');
            case 'Low':
                return t('warehouse.lowStatus');
            case 'Stable':
            default:
                return t('warehouse.stableStatus');
        }
    };

    return (
        <div className="min-w-0 flex-1 space-y-3 overflow-y-auto">
            {paginatedReplenishItems.map(p => {
                const isExpanded = expandedReplenishItem === p.id;
                const isChecked = selectedReplenishItems.has(p.id);
                const minStock = p.minStock ?? 0;
                const maxStock = p.maxStock ?? 0;
                const restockQty = Math.min(Math.max(maxStock - p.stock, 0), 50);

                let urgencyLabel = 'Stable';
                let urgencyBadgeClass = 'text-[var(--theme-status-success-text)]';

                if (p.stock === 0) {
                    urgencyLabel = 'Critical';
                    urgencyBadgeClass = 'text-[var(--theme-status-danger-text)]';
                } else if (p.stock < minStock / 2) {
                    urgencyLabel = 'High';
                    urgencyBadgeClass = 'text-[var(--theme-status-warning-text)]';
                } else if (p.stock < minStock) {
                    urgencyLabel = 'Low';
                    urgencyBadgeClass = 'text-[var(--theme-status-warning-text)]';
                }

                return (
                    <div
                        key={p.id}
                        className="ui-card min-w-0 overflow-hidden"
                    >
                        {/* Header Row */}
                        <div className="flex min-w-0 items-start gap-3 p-4">
                            <label className="flex h-11 w-11 shrink-0 items-center justify-center">
                                <input type="checkbox" checked={isChecked} onChange={() => {
                                    const next = new Set(selectedReplenishItems);
                                    if (isChecked) next.delete(p.id); else next.add(p.id);
                                    setSelectedReplenishItems(next);
                                }} aria-label={`${t('warehouse.selectItem')}: ${p.name}`} className="h-5 w-5 accent-[var(--theme-accent)]" />
                            </label>
                            <button type="button" aria-expanded={isExpanded} onClick={() => setExpandedReplenishItem(isExpanded ? null : p.id)} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                                {/* Thumbnail */}
                                <div className="w-12 h-12 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0">
                                    {p.image && !p.image.includes('placeholder.com') ? (
                                        <img
                                            src={p.image}
                                            alt=""
                                            className="w-full h-full object-cover"
                                            onError={(e) => {
                                                e.currentTarget.style.display = 'none';
                                            }}
                                        />
                                    ) : (
                                        <Package size={22} className="text-[var(--theme-text-secondary)]/50" />
                                    )}
                                </div>

                                {/* Title & Details */}
                                <div className="min-w-0">
                                    <p className="mb-1 break-words text-sm font-semibold leading-snug text-[var(--theme-text-primary)]">
                                        {p.name}
                                    </p>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="break-all font-mono text-xs tabular-nums text-[var(--theme-text-secondary)]">
                                            {p.sku}
                                        </span>
                                        {p.location && <span className="break-all font-mono text-xs text-[var(--theme-text-secondary)]">{p.location}</span>}
                                    </div>
                                </div>
                            </div>

                            {/* Right side indicators */}
                            <div className="flex items-center justify-between gap-4 sm:gap-6 min-w-0 w-full sm:w-auto sm:shrink-0">
                                <div className="flex min-w-0 flex-col items-start sm:items-end">
                                    <p className="mb-1 text-xs text-[var(--theme-text-secondary)]">
                                        {t('warehouse.statusLabel')}
                                    </p>
                                    <span className={`text-xs font-semibold ${urgencyBadgeClass}`}>
                                        {getUrgencyDisplay(urgencyLabel)}
                                    </span>
                                </div>

                                <div className="text-right">
                                    <p className="mb-1 text-xs text-[var(--theme-text-secondary)]">
                                        {t('warehouse.stockLevel')}
                                    </p>
                                    <div className="flex items-baseline gap-1 justify-end font-mono tabular-nums">
                                        <span className={`text-lg sm:text-xl font-bold ${p.stock < minStock ? 'text-[var(--theme-status-warning-text)]' : 'text-[var(--theme-text-primary)]'}`}>
                                            {p.stock}
                                        </span>
                                        <span className="text-xs text-[var(--theme-text-secondary)] font-medium">/ {minStock}</span>
                                    </div>
                                </div>

                                <div className={`flex h-8 w-8 shrink-0 items-center justify-center text-[var(--theme-text-secondary)] transition-transform ${isExpanded ? 'rotate-180' : ''}`}>
                                    <ChevronDown size={16} />
                                </div>
                            </div>
                            </button>
                        </div>

                        {/* Details Intelligence Dashboard */}
                        {isExpanded && (
                            <div className="border-t border-[var(--theme-border)] px-4 pb-4 pt-3">
                                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    <div className="min-w-0 rounded-xl bg-[var(--theme-bg-subtle)] p-4">
                                        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-text-secondary)]">
                                            <RefreshCw size={12} className="text-[var(--theme-accent)]" /> {t('warehouse.optimizationStrategy')}
                                        </p>
                                        {restockQty > 0 && <p className="mb-1 break-words text-sm font-semibold text-[var(--theme-text-primary)]">
                                            {t('warehouse.targetRestock')} <span className="font-mono tabular-nums text-[var(--theme-accent)]">{t('warehouse.targetRestockUnits', { units: restockQty })}</span>
                                        </p>}
                                        <p className="text-xs text-[var(--theme-text-secondary)]">{maxStock > 0 ? t('warehouse.autoCalculatedCeiling', { maxStock }) : t('warehouse.replenishStockCeilingMissing')}</p>
                                    </div>

                                    <div className="min-w-0 rounded-xl bg-[var(--theme-bg-subtle)] p-4">
                                        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--theme-text-secondary)]">
                                            <AlertTriangle size={12} className="text-[var(--theme-status-warning-text)]" /> {t('warehouse.velocityAlerts')}
                                        </p>
                                        {(() => {
                                            const pendingOrders = sales.filter(s =>
                                                s.status !== 'Completed' &&
                                                s.items?.some((item: any) => item.productId === p.id)
                                            ).length;
                                            return (
                                                <>
                                                    <p className="mb-1 text-sm font-semibold text-[var(--theme-text-primary)]">
                                                        {t('warehouse.statusLabel')}: <span className={pendingOrders > 0 ? 'text-[var(--theme-status-warning-text)]' : 'text-[var(--theme-status-success-text)]'}>{pendingOrders > 0 ? t('warehouse.backlogged') : t('warehouse.stable')}</span>
                                                    </p>
                                                    <p className="font-mono text-xs tabular-nums text-[var(--theme-text-secondary)]">{t('warehouse.ordersAwaitingResupply', { count: pendingOrders })}</p>
                                                </>
                                            );
                                        })()}
                                    </div>

                                    <div className="flex min-w-0 items-center">
                                        <button
                                            type="button"
                                            onClick={async (e) => {
                                                e.stopPropagation();
                                                setCreatingReplenishTask(p.id);
                                                try {
                                                    const job: WMSJob = {
                                                        id: `REP-${Date.now()}`,
                                                        siteId: activeSite?.id || '',
                                                        site_id: activeSite?.id,
                                                        sourceSiteId: activeSite?.id || '',
                                                        source_site_id: activeSite?.id,
                                                        destSiteId: activeSite?.id || '',
                                                        dest_site_id: activeSite?.id,
                                                        type: 'REPLENISH',
                                                        status: 'Pending',
                                                        priority: urgencyLabel as any,
                                                        location: p.location || '',
                                                        assignedTo: '',
                                                        items: 1,
                                                        lineItems: [{
                                                            productId: p.id,
                                                            sku: p.sku,
                                                            name: p.name,
                                                            image: p.image,
                                                            expectedQty: restockQty,
                                                            pickedQty: 0,
                                                            status: 'Pending'
                                                        }],
                                                        jobNumber: String(p.sku || '').toUpperCase(),
                                                        orderRef: `REPLENISH-${p.sku}`
                                                    };
                                                    await wmsJobsService.create(job);
                                                    addNotification('success', t('warehouse.sequenceInitializedFor', { sku: p.sku }));
                                                } finally {
                                                    setCreatingReplenishTask(null);
                                                }
                                            }}
                                            disabled={creatingReplenishTask !== null || restockQty <= 0 || !activeSite?.id || !p.sku}
                                            className="ui-btn ui-btn-primary flex min-h-11 w-full min-w-0 items-center justify-center gap-2 text-sm disabled:opacity-50"
                                        >
                                            {creatingReplenishTask === p.id ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                                            <span>{t('warehouse.initializeOptimization')}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                );
            })}

            {sortedReplenishItems.length > 0 && (
                <div className="pt-2">
                    <Pagination
                        currentPage={replenishCurrentPage}
                        totalPages={replenishTotalPages}
                        totalItems={sortedReplenishItems.length}
                        itemsPerPage={REPLENISH_ITEMS_PER_PAGE}
                        onPageChange={setReplenishCurrentPage}
                        isLoading={false}
                        itemName={t('warehouse.itemsWord')}
                    />
                </div>
            )}

            {sortedReplenishItems.length === 0 && (
                <div className="ui-panel min-w-0 p-6 text-center sm:p-8">
                    <CheckCircle size={24} className="mx-auto text-[var(--theme-status-success-text)]" aria-hidden="true" />
                    <h3 className="mt-3 text-base font-semibold text-[var(--theme-text-primary)]">
                        {t('warehouse.systemOptimized')}
                    </h3>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--theme-text-secondary)]">
                        {t('warehouse.noReplenishRequired')}
                    </p>
                </div>
            )}
        </div>
    );
};
