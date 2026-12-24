import React, { useState } from 'react';
import { WeightEntryModal } from './modals/WeightEntryModal';
import { usePOS } from './POSContext';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { Protected } from '../Protected';
import { CURRENCY_SYMBOL } from '../../constants';
import { formatPriceValue } from '../../utils/formatting';
import { getSellUnit, formatQuantityWithUnit } from '../../utils/units';
import { native } from '../../utils/native';
import {
    ArrowLeft, ArrowRight, User, CreditCard, Minus, Plus, Trash2,
    Tag, PlayCircle, PauseCircle, RotateCcw, Box, Lock, Printer,
    DollarSign, Settings, Scale, X, ChevronDown, ChevronUp, ArrowDownCircle,
    ScanBarcode, Search
} from 'lucide-react';
import { CashDropModal } from './modals/CashDropModal';
import { NoSaleKickModal } from './modals/NoSaleKickModal';
import { VoidAuthorizationModal } from './modals/VoidAuthorizationModal';
import { POSCartActionsMenu } from './components/POSCartActionsMenu';

export const POSCartPanel: React.FC = () => {
    const { t } = useLanguage();
    const {
        showCart,
        setShowCart,
        setIsCustomerModalOpen,
        selectedCustomer,
        cart,
        updateQuantity,
        setCartItemQuantity,
        updateCartItemPrice,
        removeFromCart,
        weightPromptProduct,
        setWeightPromptProduct,
        confirmWeightEntry,
        subtotal,
        appliedDiscountCodeDetails,
        setIsDiscountModalOpen,
        cartDiscount,
        taxBreakdown,
        tax,
        isRoundingEnabled,
        setIsRoundingEnabled,
        roundingAdjustment,
        total,
        rawTotal,
        setIsRecallModalOpen,
        handleHoldOrder,
        clearCart,
        setIsReturnModalOpen,
        handleCloseShift,
        handleReprintLast,
        staleCartPriceChanges,
        handleInitiatePayment,
        setIsMiscItemModalOpen,
    } = usePOS();

    const { heldOrders, activeSite } = useData();
    const [showActions, setShowActions] = useState(false);
    const [showDetails, setShowDetails] = useState(false);
    const [isNoSaleKickModalOpen, setIsNoSaleKickModalOpen] = useState(false);
    const [isCashDropModalOpen, setIsCashDropModalOpen] = useState(false);
    const [isVoidAuthModalOpen, setIsVoidAuthModalOpen] = useState(false);

    const totalItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

    return (
        <>
            {/* Cart Panel: Desktop Side Panel / Mobile Full-Screen Sheet */}
            <div className={`
                fixed inset-0 z-[200] bg-[var(--theme-bg-app)] flex flex-col transition-transform duration-300 ease-out motion-reduce:transition-none
                lg:static lg:w-[420px] xl:w-[440px] lg:bg-[var(--theme-bg-panel)] lg:rounded-3xl lg:h-full lg:z-auto lg:transform-none overflow-hidden isolate
                ${showCart ? 'visible translate-y-0' : 'invisible translate-y-full lg:visible lg:translate-y-0'}
            `}>
                {/* Header */}
                <div className="py-3 px-5 sm:px-6 bg-[var(--theme-bg-card)] flex items-center justify-between shrink-0">
                    <button
                        type="button"
                        onClick={() => {
                            setShowCart(false);
                            native.haptic();
                        }}
                        className="min-h-11 min-w-11 px-2.5 -ml-2 rounded-xl text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] transition-colors lg:hidden flex items-center gap-1.5 font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                        aria-label={t('pos.backToProducts')}
                    >
                        <ArrowLeft size={18} />
                        <span>{t('pos.products')}</span>
                    </button>

                    <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-[var(--theme-text-primary)] tracking-tight">
                            {t('pos.cart')} <span className="text-sm font-semibold text-[var(--theme-text-secondary)]">({totalItemCount})</span>
                        </span>
                    </div>

                    <button
                        type="button"
                        onClick={() => setIsCustomerModalOpen(true)}
                        className="min-h-11 flex items-center gap-2 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] border border-[var(--theme-border-subtle)] px-3 py-2 rounded-xl transition-colors group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                        aria-label={`Customer: ${selectedCustomer ? selectedCustomer.name : t('pos.walkIn')}. Change customer`}
                    >
                        <div className="w-5 h-5 rounded-md text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                            <User size={13} aria-hidden="true" />
                        </div>
                        <span className="text-sm font-semibold text-[var(--theme-text-primary)] max-w-[110px] truncate">
                            {selectedCustomer ? selectedCustomer.name : t('pos.walkIn')}
                        </span>
                    </button>
                </div>

                {/* Cart Items List */}
                <div className="flex-1 overflow-y-auto px-2.5 sm:px-3 custom-scrollbar">
                    {cart.length === 0 ? (
                        <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center p-8 select-none animate-in fade-in duration-300">
                            <div className="w-14 h-14 rounded-2xl bg-[var(--theme-bg-subtle)] flex items-center justify-center mb-3">
                                <CreditCard size={24} className="text-[var(--theme-text-secondary)]" />
                            </div>
                            <h4 className="text-sm font-bold text-[var(--theme-text-primary)] mb-1">{t('pos.cartEmpty')}</h4>
                            <p className="text-sm text-[var(--theme-text-secondary)]">{t('pos.tapItemsToStart')}</p>
                        </div>
                    ) : (
                        cart.map(item => {
                            const unit = getSellUnit(item.unit);
                            const stalePrice = staleCartPriceChanges.find(change => change.itemId === item.id);
                            return (
                                <div
                                    key={item.id}
                                    className={`px-2.5 py-3 sm:px-3 border-b border-[var(--theme-border)] ${stalePrice ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]' : 'hover:bg-[var(--theme-bg-subtle)]'} flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 min-h-11 transition-colors`}
                                >
                                    <div className="flex-1 min-w-0 w-full sm:w-auto pr-1">
                                        <h4 className="text-[var(--theme-text-primary)] text-sm font-semibold leading-snug whitespace-normal break-words" title={item.name}>
                                            {item.name}
                                        </h4>
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                            <p className="text-[var(--theme-text-secondary)] font-medium text-sm leading-snug whitespace-normal break-words tabular-nums">
                                                {CURRENCY_SYMBOL} {formatPriceValue(item.price)}{unit.code !== 'UNIT' ? `/${unit.shortLabel}` : ''}
                                            </p>
                                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium border ${item.entryMethod === 'scanned' ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]' : 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]'}`}>
                                                {item.entryMethod === 'scanned' ? <ScanBarcode size={11} aria-hidden="true" /> : <Search size={11} aria-hidden="true" />}
                                                {item.entryMethod === 'scanned' ? t('pos.entryScanned') : t('pos.entryManualLookup')}
                                            </span>
                                        </div>
                                        {stalePrice && (
                                            <div role="status" className="mt-2 text-[var(--theme-status-warning-text)] flex flex-wrap items-center justify-between gap-1.5">
                                                <span className="text-sm font-semibold leading-snug whitespace-normal break-words">
                                                    {t('pos.catalogPriceChangedTo', { price: `${CURRENCY_SYMBOL} ${formatPriceValue(stalePrice.currentPrice)}` })}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => updateCartItemPrice(item.id, stalePrice.currentPrice)}
                                                    className="min-h-11 px-3 rounded-xl bg-[var(--theme-bg-card)] text-sm font-semibold hover:bg-[var(--theme-bg-card-hover)] shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)] transition-colors"
                                                >
                                                    {t('pos.useCurrentPrice')}
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* Stepper / Quantity Controls */}
                                    <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto">
                                        {unit.allowDecimal ? (
                                            <div className="flex min-h-11 items-center bg-[var(--theme-input-bg)] rounded-xl px-1.5 border border-[var(--theme-input-border)] gap-1">
                                                <input
                                                    type="number"
                                                    aria-label={`Quantity of ${item.name} in ${unit.shortLabel}`}
                                                    step={unit.step}
                                                    min={unit.step}
                                                    value={item.quantity}
                                                    onChange={e => {
                                                        const val = parseFloat(e.target.value);
                                                        if (!isNaN(val) && val > 0) setCartItemQuantity(item.id, val);
                                                    }}
                                                    className="w-11 bg-transparent text-[var(--theme-text-primary)] font-semibold text-sm text-center outline-none tabular-nums"
                                                />
                                                <span className="text-xs text-[var(--theme-text-secondary)] font-medium select-none">{unit.shortLabel}</span>
                                            </div>
                                        ) : (
                                            <div className="flex items-center bg-[var(--theme-input-bg)] rounded-xl p-0.5 border border-[var(--theme-input-border)]">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        updateQuantity(item.id, -1);
                                                        native.haptic();
                                                    }}
                                                    className="w-11 h-11 rounded-lg flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                                                    aria-label={`Decrease ${item.name} quantity`}
                                                >
                                                    <Minus size={12} />
                                                </button>
                                                <span className="text-[var(--theme-text-primary)] font-semibold text-sm min-w-11 text-center tabular-nums select-none">
                                                    {item.quantity}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        updateQuantity(item.id, 1);
                                                        native.haptic();
                                                    }}
                                                    className="w-11 h-11 rounded-lg flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                                                    aria-label={`Increase ${item.name} quantity`}
                                                >
                                                    <Plus size={12} />
                                                </button>
                                            </div>
                                        )}

                                        <div className="min-w-[3.25rem] sm:min-w-[3.75rem] text-right font-semibold text-sm text-[var(--theme-text-primary)] tabular-nums whitespace-nowrap">
                                            {CURRENCY_SYMBOL} {formatPriceValue(item.price * item.quantity)}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                removeFromCart(item.id);
                                                native.haptic();
                                            }}
                                            className="w-11 h-11 flex items-center justify-center text-[var(--theme-text-muted)] hover:text-[var(--theme-status-danger-text)] hover:bg-[var(--theme-status-danger-bg)] rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                                            aria-label={`Remove ${item.name} from cart`}
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Bottom Summary & Payment Section */}
                <div className="p-4 sm:p-5 bg-[var(--theme-bg-panel)] border-t border-[var(--theme-border-subtle)] lg:rounded-b-3xl shrink-0 space-y-3">
                    {/* Collapsible Tax / Discount Details Toggle */}
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-[var(--theme-text-secondary)]">
                                    {t('pos.subtotal')} ({totalItemCount} {totalItemCount === 1 ? t('pos.item') : t('pos.items')}):
                                </span>
                                <span className="font-semibold text-sm text-[var(--theme-text-primary)] tabular-nums">
                                    {CURRENCY_SYMBOL} {subtotal.toLocaleString()}
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowDetails(!showDetails)}
                                aria-expanded={showDetails}
                                className="min-h-11 px-2 text-sm font-semibold text-[var(--theme-text-primary)] flex items-center gap-1 hover:bg-[var(--theme-bg-subtle)] rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)] transition-colors"
                            >
                                <span>{showDetails ? t('pos.hideBreakdown') : t('pos.viewBreakdown')}</span>
                                {showDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                        </div>

                        {/* Breakdown Panel */}
                        {showDetails && (
                            <div className="p-3.5 rounded-2xl bg-[var(--theme-bg-subtle)] space-y-2 text-sm animate-in fade-in duration-200">
                                <div className="flex justify-between items-center text-[var(--theme-text-secondary)]">
                                    <div className="flex items-center gap-1.5">
                                        <span>{t('pos.discount')}</span>
                                        <Protected permission="APPLY_DISCOUNT">
                                            <button
                                                type="button"
                                                onClick={() => setIsDiscountModalOpen(true)}
                                                className="min-h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border-subtle)] px-2.5 rounded-lg font-semibold text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] transition-colors  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                                            >
                                                <Tag size={11} className="inline mr-1 text-[var(--theme-accent)]" />
                                                {appliedDiscountCodeDetails ? appliedDiscountCodeDetails.code : t('pos.applyCode')}
                                            </button>
                                        </Protected>
                                    </div>
                                    <span className={cartDiscount > 0 ? "text-[var(--theme-text-primary)] font-bold tabular-nums" : "tabular-nums"}>
                                        {cartDiscount > 0 ? `- ${CURRENCY_SYMBOL} ${cartDiscount.toLocaleString()}` : `${CURRENCY_SYMBOL} 0`}
                                    </span>
                                </div>

                                {taxBreakdown.length > 0 && (
                                    <div className="flex justify-between items-center text-[var(--theme-text-secondary)]">
                                        <span>{t('pos.tax')} ({taxBreakdown.map(t => t.name).join(', ')})</span>
                                        <span className="tabular-nums font-semibold text-[var(--theme-text-primary)]">{CURRENCY_SYMBOL} {tax.toFixed(2)}</span>
                                    </div>
                                )}

                                <div className="flex justify-between items-center text-[var(--theme-text-secondary)]">
                                    <div className="flex items-center gap-2">
                                        <span>{t('pos.cashRounding')}</span>
                                        <button
                                            type="button"
                                            role="switch"
                                            aria-checked={isRoundingEnabled}
                                            aria-label={t('pos.cashRounding')}
                                            title={t('pos.cashRounding')}
                                            onClick={() => {
                                                setIsRoundingEnabled(!isRoundingEnabled);
                                                native.haptic();
                                            }}
                                            className={`w-10 h-6 rounded-full transition-colors relative shrink-0 p-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
                                                isRoundingEnabled ? 'bg-[var(--theme-accent)]' : 'bg-[var(--theme-border-strong)]'
                                            }`}
                                        >
                                            <span
                                                className={`block w-5 h-5 rounded-full bg-[var(--theme-bg-card)] shadow-xs transition-transform duration-200 ease-out ${
                                                    isRoundingEnabled ? 'translate-x-4' : 'translate-x-0'
                                                }`}
                                            />
                                        </button>
                                    </div>
                                    <span className="tabular-nums font-semibold text-[var(--theme-text-primary)]">+{CURRENCY_SYMBOL} {roundingAdjustment.toFixed(2)}</span>
                                </div>
                            </div>
                        )}

                        {/* Grand Total Row */}
                        <div className="flex justify-between items-baseline pt-1">
                            <span className="text-sm font-medium text-[var(--theme-text-secondary)]">
                                {t('pos.totalAmount')}
                            </span>
                            <span className="text-2xl sm:text-3xl font-semibold  text-[var(--theme-text-primary)] tracking-tight tabular-nums">
                                {CURRENCY_SYMBOL} {total.toLocaleString()}
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            handleInitiatePayment();
                            native.haptic();
                        }}
                        disabled={cart.length === 0}
                        className="pos-terminal-control w-full min-h-[52px] sm:min-h-[56px] py-3 bg-[var(--theme-primary)] enabled:hover:bg-[var(--theme-primary-hover)] text-[var(--theme-primary-text)] rounded-xl flex items-center justify-center gap-2.5 transition-colors font-semibold text-base select-none border border-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                    >
                        <CreditCard size={20} />
                        <span className="min-w-0 break-words">{t('pos.charge')} {CURRENCY_SYMBOL} {total.toLocaleString()}</span>
                    </button>

                    {/* Quick Functions Bar: Hold, Clear, More */}
                    <div className="grid grid-cols-3 gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                handleHoldOrder();
                                native.haptic();
                            }}
                            disabled={cart.length === 0}
                            className="pos-terminal-control min-h-11 py-2 px-2 bg-[var(--theme-bg-subtle)] enabled:hover:bg-[var(--theme-bg-card-hover)] border border-[var(--theme-border-strong)] rounded-xl text-sm font-semibold text-[var(--theme-text-primary)] flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                        >
                            <div className="w-5 h-5 rounded-md text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                                <PauseCircle size={15} />
                            </div>
                            <span>{t('pos.hold')}</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                if (cart.length > 0) {
                                    setIsVoidAuthModalOpen(true);
                                }
                                native.haptic();
                            }}
                            disabled={cart.length === 0}
                            className="pos-terminal-control min-h-11 py-2 px-2 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-xl text-sm font-semibold text-[var(--theme-status-danger-text)] flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                            title={t('pos.void')}
                        >
                            <div className="w-5 h-5 rounded-md text-[var(--theme-status-danger-text)] flex items-center justify-center shrink-0">
                                <Trash2 size={15} />
                            </div>
                            <span>{t('pos.void')}</span>
                        </button>

                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setShowActions(!showActions)}
                                aria-expanded={showActions}
                                className="w-full min-h-11 py-2 px-2 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] border border-[var(--theme-border-strong)] rounded-xl text-sm font-semibold text-[var(--theme-text-primary)] flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-accent)]"
                            >
                                <div className="w-5 h-5 rounded-md text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                                    <Settings size={15} />
                                </div>
                                <span>{t('pos.more')}</span>
                            </button>

                            <POSCartActionsMenu
                                showActions={showActions}
                                setShowActions={setShowActions}
                                heldOrdersCount={heldOrders.length}
                                onOpenRecall={() => setIsRecallModalOpen(true)}
                                onOpenReturn={() => setIsReturnModalOpen(true)}
                                onOpenCashDrop={() => setIsCashDropModalOpen(true)}
                                onOpenNoSaleKick={() => setIsNoSaleKickModalOpen(true)}
                                onReprintLast={() => handleReprintLast()}
                                onCloseShift={() => handleCloseShift()}
                                onOpenMiscItem={() => setIsMiscItemModalOpen(true)}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Mobile Floating Checkout Bar - Visible when cart is closed and has items */}
            {!showCart && cart.length > 0 && (
                <div className="lg:hidden fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-4 right-4 z-40 animate-in slide-in-from-bottom-4 duration-300">
                    <button
                        type="button"
                        onClick={() => {
                            setShowCart(true);
                            native.haptic();
                        }}
                        className="w-full min-h-14 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] px-3 py-2.5 rounded-xl shadow-md border border-transparent flex flex-wrap items-center justify-between gap-2 font-semibold transition-all  touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                    >
                        <div className="min-w-0 text-start">
                            <span className="block text-sm">{t('pos.viewCart')}</span>
                            <span className="block text-xs">{totalItemCount} {totalItemCount === 1 ? t('pos.item') : t('pos.items')}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm font-bold tabular-nums">
                            <span>{CURRENCY_SYMBOL} {total.toLocaleString()}</span>
                            <ArrowRight size={16} />
                        </div>
                    </button>
                </div>
            )}

            {/* Weight Entry Modal */}
            {weightPromptProduct && (
                <WeightEntryModal
                    product={weightPromptProduct}
                    onConfirm={confirmWeightEntry}
                    onCancel={() => setWeightPromptProduct(null)}
                />
            )}

            {/* Zero-Trust Modals */}
            <NoSaleKickModal isOpen={isNoSaleKickModalOpen} onClose={() => setIsNoSaleKickModalOpen(false)} />
            <CashDropModal isOpen={isCashDropModalOpen} onClose={() => setIsCashDropModalOpen(false)} />
            <VoidAuthorizationModal
                isOpen={isVoidAuthModalOpen}
                onClose={() => setIsVoidAuthModalOpen(false)}
                onAuthorized={clearCart}
                itemsCount={cart.reduce((s, i) => s + i.quantity, 0)}
                voidTotal={total}
                itemsSummary={cart.map(i => `${i.quantity}x ${i.name}`).join(', ')}
            />
        </>
    );
};
export default POSCartPanel;


