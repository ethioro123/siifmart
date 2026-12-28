import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Package, X, RefreshCw, AlertTriangle } from 'lucide-react';
import type { Product, PendingInventoryChange, Site, User } from '../../../types';
import { formatCompactNumber } from '../../../utils/formatting';
import { getCountryProfile } from '../../../utils/localization';
import { useCreateInventoryRequestMutation } from '../../../hooks/useInventoryRequestMutations';
import { useData } from '../../../contexts/DataContext';
import { resolveReceivingPolicy } from '../../../utils/receivingPolicy';
import { logger } from '../../../utils/logger';
import { useLanguage } from '../../../contexts/LanguageContext';

interface WasteBasketItem {
    productId: string;
    quantity: number;
    reason: string;
    notes?: string;
}

interface WasteLogProps {
    products: Product[];
    activeSite?: Partial<Site> | null;
    user: User | null;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
    inventoryRequestsService?: unknown;
}

export const WasteLog: React.FC<WasteLogProps> = ({
    products,
    activeSite,
    user,
    addNotification,
}) => {
    const { t } = useLanguage();
    const { settings, effectiveCountry } = useData();
    const activeCountry = activeSite?.country || effectiveCountry || settings?.country || 'ET';
    const currencySymbol = getCountryProfile(activeCountry).currencySymbol;
    const isBlindMode = resolveReceivingPolicy(settings, activeCountry).blind;
    const isManagerOrHQ = ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'country_operations_director', 'country_supply_chain_director', 'warehouse_manager', 'store_manager', 'inventory_manager'].includes((user?.role || '').toLowerCase());
    const hideSystemStock = isBlindMode && !isManagerOrHQ;
    const reasonLabels: Record<string, string> = {
        Expired: 'warehouse.reasonExpired', Damaged: 'warehouse.reasonDamaged',
        Spoiled: 'warehouse.reasonSpoiled', Theft: 'warehouse.reasonTheft', Other: 'warehouse.reasonOther',
    };

    const createRequestMutation = useCreateInventoryRequestMutation();
    const [wasteBasket, setWasteBasket] = useState<WasteBasketItem[]>([]);
    const [isDisposingWaste, setIsDisposingWaste] = useState(false);
    const [confirmDisposalOpen, setConfirmDisposalOpen] = useState(false);

    // Controlled Form State
    const [selectedProductId, setSelectedProductId] = useState('');
    const [wasteQuantity, setWasteQuantity] = useState('');
    const [wasteReason, setWasteReason] = useState('Expired');
    const [wasteNotes, setWasteNotes] = useState('');

    // Clear basket & form selection when switching active branch
    useEffect(() => {
        setWasteBasket([]);
        setSelectedProductId('');
        setConfirmDisposalOpen(false);
    }, [activeSite?.id]);

    const totalValue = wasteBasket.reduce((sum, item) => {
        const product = products.find(p => p.id === item.productId);
        return sum + ((product?.price || 0) * item.quantity);
    }, 0);

    const handleAddToBasket = () => {
        if (!selectedProductId || !wasteQuantity.trim()) {
            addNotification('alert', t('warehouse.selectProductAndQuantityPrompt'));
            return;
        }

        const qty = Number(wasteQuantity);
        if (!Number.isFinite(qty) || qty <= 0) {
            addNotification('alert', t('warehouse.validQuantityPrompt'));
            return;
        }
        if (!Number.isInteger(qty)) {
            addNotification('alert', t('warehouse.wasteWholeQuantityPrompt'));
            return;
        }

        setWasteBasket(prev => [...prev, {
            productId: selectedProductId,
            quantity: qty,
            reason: wasteReason,
            notes: wasteNotes.trim() || undefined
        }]);
        setConfirmDisposalOpen(false);

        // Reset form
        setSelectedProductId('');
        setWasteQuantity('');
        setWasteNotes('');
        setWasteReason('Expired');
        addNotification('success', t('warehouse.itemAddedToBasket'));
    };

    const handleConfirmDisposal = async () => {
        if (wasteBasket.length === 0) return;

        const fallbackSiteId = activeSite?.id || user?.siteId || '';
        const missingSite = wasteBasket.some(item => {
            const product = products.find(p => p.id === item.productId);
            return !(product?.siteId || fallbackSiteId);
        });
        if (missingSite) {
            addNotification('alert', t('warehouse.wasteSelectActiveSite'));
            setConfirmDisposalOpen(false);
            return;
        }

        setIsDisposingWaste(true);
        let submittedCount = 0;
        const remaining: WasteBasketItem[] = [...wasteBasket];

        try {
            while (remaining.length > 0) {
                const item = remaining[0];
                const product = products.find(p => p.id === item.productId);
                const resolvedSiteId = product?.siteId || fallbackSiteId;
                const productCountry = (product as (Product & { countryCode?: string; country_code?: string }) | undefined)?.countryCode
                    || (product as (Product & { country_code?: string }) | undefined)?.country_code;
                const resolvedCountry = productCountry || activeCountry;

                const request: Omit<PendingInventoryChange, 'id'> = {
                    productId: item.productId,
                    productName: product?.name || 'Unknown',
                    productSku: product?.sku || 'Unknown',
                    siteId: resolvedSiteId,
                    countryCode: resolvedCountry,
                    changeType: 'stock_adjustment',
                    requestedBy: user?.name || 'WMS',
                    requestedAt: new Date().toISOString(),
                    status: 'pending',
                    adjustmentType: 'OUT',
                    adjustmentQty: item.quantity,
                    adjustmentReason: `Waste: ${item.reason}${item.notes ? ` (${item.notes})` : ''}`
                };
                await createRequestMutation.mutateAsync(request);
                remaining.shift();
                submittedCount++;
            }

            setWasteBasket([]);
            setConfirmDisposalOpen(false);
            addNotification('success', t('warehouse.wasteRequestsSubmitted'));
        } catch (e) {
            setWasteBasket(remaining);
            setConfirmDisposalOpen(false);
            logger.error('WasteLog', 'Failed to submit waste disposal:', e);
            if (submittedCount > 0) {
                addNotification('alert', t('warehouse.wastePartialSubmitAlert', {
                    submitted: submittedCount,
                    remaining: remaining.length
                }));
            } else {
                addNotification('alert', t('warehouse.failedWasteSubmit'));
            }
        } finally {
            setIsDisposingWaste(false);
        }
    };

    return (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
            {/* Input Form */}
            <div className="min-w-0 lg:col-span-1">
                <div className="ui-panel min-w-0 space-y-4 p-4 sm:p-5">
                    <h4 className="text-base font-semibold text-[var(--theme-text-primary)]">
                        {t('warehouse.addItemToLog')}
                    </h4>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-[var(--theme-text-secondary)]">
                            {t('warehouse.productLabel')}
                        </label>
                        <select
                            value={selectedProductId}
                            onChange={(e) => setSelectedProductId(e.target.value)}
                            className="ui-input min-h-11 w-full min-w-0 text-sm"
                            aria-label={t('warehouse.productLabel')}
                        >
                            <option value="">{t('warehouse.selectProductPrompt')}</option>
                            {products.map(p => (
                                <option key={p.id} value={p.id}>
                                    {hideSystemStock ? `${p.name} (${p.sku})` : `${p.name} (${t('warehouse.wasteStockOption', { count: p.stock })})`}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3 min-w-0">
                        <div className="min-w-0">
                            <label className="mb-1.5 block text-sm font-medium text-[var(--theme-text-secondary)]">
                                {t('warehouse.quantityLabel')}
                            </label>
                            <input
                                title={t('warehouse.quantityLabel')}
                                type="number"
                                min="1"
                                step="1"
                                inputMode="numeric"
                                value={wasteQuantity}
                                onChange={(e) => setWasteQuantity(e.target.value)}
                                className="ui-input min-h-11 w-full min-w-0 font-mono tabular-nums"
                                placeholder="0"
                            />
                        </div>
                        <div className="min-w-0">
                            <label className="mb-1.5 block text-sm font-medium text-[var(--theme-text-secondary)]">
                                {t('warehouse.reasonLabel')}
                            </label>
                            <select
                                value={wasteReason}
                                onChange={(e) => setWasteReason(e.target.value)}
                                className="ui-input min-h-11 w-full min-w-0 text-sm"
                                aria-label={t('warehouse.reasonLabel')}
                            >
                                <option value="Expired">{t('warehouse.reasonExpired')}</option>
                                <option value="Damaged">{t('warehouse.reasonDamaged')}</option>
                                <option value="Spoiled">{t('warehouse.reasonSpoiled')}</option>
                                <option value="Theft">{t('warehouse.reasonTheft')}</option>
                                <option value="Other">{t('warehouse.reasonOther')}</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-[var(--theme-text-secondary)]">
                            {t('warehouse.notesEvidenceLabel')}
                        </label>
                        <textarea
                            value={wasteNotes}
                            onChange={(e) => setWasteNotes(e.target.value)}
                            className="ui-input min-h-24 w-full min-w-0 resize-y text-sm"
                            placeholder={t('warehouse.describeDamagePlaceholder')}
                        />
                    </div>

                    <button
                        type="button"
                        onClick={handleAddToBasket}
                        className="ui-btn ui-btn-primary flex min-h-11 w-full items-center justify-center gap-2 text-sm"
                    >
                        <Plus size={18} /> {t('warehouse.addToBasket')}
                    </button>
                </div>
            </div>

            {/* Basket & Summary */}
            <div className="flex min-w-0 flex-col lg:col-span-2">
                <div className="ui-panel flex min-w-0 flex-1 flex-col overflow-hidden">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--theme-border)] p-4 sm:p-5">
                        <h4 className="min-w-0 break-words text-base font-semibold text-[var(--theme-text-primary)]">
                            {t('warehouse.wasteBasketTitle', { count: wasteBasket.length })}
                        </h4>
                        {wasteBasket.length > 0 && (
                            <button
                                type="button"
                                onClick={() => {
                                    setWasteBasket([]);
                                    setConfirmDisposalOpen(false);
                                }}
                                className="min-h-11 rounded-xl px-3 text-sm font-medium text-[var(--theme-status-danger-text)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]"
                            >
                                {t('warehouse.clearAll')}
                            </button>
                        )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2 overflow-y-auto p-4 sm:p-5">
                        {wasteBasket.length === 0 ? (
                            <div className="py-12 text-center text-[var(--theme-text-secondary)]">
                                <Trash2 size={24} className="mx-auto" aria-hidden="true" />
                                <p className="mt-2 text-sm">{t('warehouse.basketIsEmpty')}</p>
                            </div>
                        ) : (
                            wasteBasket.map((item, idx) => {
                                const product = products.find(p => p.id === item.productId);
                                const cost = (product?.price || 0) * item.quantity;
                                return (
                                    <div key={`${item.productId}-${idx}`} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--theme-border)] py-3 last:border-b-0">
                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--theme-bg-subtle)]">
                                                {product?.image && !product.image.includes('placeholder.com') ? (
                                                    <img
                                                        src={product.image}
                                                        alt=""
                                                        className="w-full h-full object-cover"
                                                        onError={(e) => {
                                                            e.currentTarget.style.display = 'none';
                                                        }}
                                                    />
                                                ) : (
                                                    <Package size={16} className="text-[var(--theme-text-secondary)]" />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="break-words text-sm font-semibold text-[var(--theme-text-primary)]">{product?.name || t('warehouse.unknownItem')}</p>
                                                <p className="break-words text-xs text-[var(--theme-text-secondary)]">{t(reasonLabels[item.reason] || 'warehouse.reasonOther')} · {item.quantity} {t('warehouse.unitsWord')}</p>
                                            </div>
                                        </div>
                                        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
                                            <p className="break-all font-mono text-sm font-semibold tabular-nums text-[var(--theme-text-primary)]">{formatCompactNumber(cost, { currency: currencySymbol })}</p>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setWasteBasket(prev => prev.filter((_, i) => i !== idx));
                                                    setConfirmDisposalOpen(false);
                                                }}
                                                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-[var(--theme-status-danger-text)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]"
                                                aria-label={t('warehouse.removeItemAria')}
                                            >
                                                <X size={16} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    <div className="border-t border-[var(--theme-border)] p-4 sm:p-5">
                        <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
                            <span className="break-words text-sm font-medium text-[var(--theme-text-secondary)]">
                                {t('warehouse.estimatedRetailWasteValue')}
                            </span>
                            <span className="text-xl font-bold font-mono text-[var(--theme-text-primary)] tabular-nums break-all">
                                {formatCompactNumber(totalValue, { currency: currencySymbol })}
                            </span>
                        </div>
                        {confirmDisposalOpen ? (
                            <div className="space-y-3 rounded-xl border border-[var(--theme-status-warning-border)] bg-[var(--theme-status-warning-bg)] p-3.5">
                                <p className="text-sm font-medium text-[var(--theme-text-primary)]">
                                    {totalValue > 100
                                        ? t('warehouse.highValueWasteConfirm', { formattedValue: `${currencySymbol} ${totalValue.toFixed(2)}` })
                                        : t('warehouse.confirmDisposalPrompt')}
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        disabled={isDisposingWaste || wasteBasket.length === 0}
                                        onClick={() => void handleConfirmDisposal()}
                                        className="ui-btn ui-btn-primary flex min-h-11 flex-1 items-center justify-center gap-2 text-sm disabled:opacity-50"
                                    >
                                        {isDisposingWaste ? <RefreshCw size={16} className="animate-spin" /> : <AlertTriangle size={16} />}
                                        {isDisposingWaste ? t('warehouse.processingProgress') : t('warehouse.confirmDisposal')}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isDisposingWaste}
                                        onClick={() => setConfirmDisposalOpen(false)}
                                        className="ui-action ui-action--secondary min-h-11 px-4 text-sm disabled:opacity-50"
                                    >
                                        {t('warehouse.wasteCancelConfirm')}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                disabled={isDisposingWaste || wasteBasket.length === 0}
                                onClick={() => setConfirmDisposalOpen(true)}
                                className="ui-btn ui-btn-primary flex min-h-11 w-full items-center justify-center gap-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <AlertTriangle size={18} />
                                {t('warehouse.confirmDisposal')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
