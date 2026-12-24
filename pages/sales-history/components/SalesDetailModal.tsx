import React from 'react';
import {
    CheckCircle, Shield, User, Printer, RotateCcw, Receipt
} from 'lucide-react';
import Modal from '../../../components/Modal';
import { Protected } from '../../../components/Protected';
import { formatDateTime, formatPriceValue, maskPhoneNumber } from '../../../utils/formatting';
import { CURRENCY_SYMBOL } from '../../../constants';
import { SaleRecord, Site } from '../../../types';
import { useStore } from '../../../contexts/CentralStore';
import { useLanguage } from '../../../contexts/LanguageContext';
import { isAdmin } from '../../../utils/permissions';

interface SalesDetailModalProps {
    selectedSale: SaleRecord | null;
    onClose: () => void;
    detailTab: 'receipt' | 'audit';
    setDetailTab: (tab: 'receipt' | 'audit') => void;
    settings: any;
    sites: Site[];
    auditLogs: any[];
    handleReprint: () => void;
    onIssueReturn: () => void;
    currencySymbol?: string;
}

export const SalesDetailModal: React.FC<SalesDetailModalProps> = ({
    selectedSale,
    onClose,
    detailTab,
    setDetailTab,
    settings,
    sites,
    auditLogs,
    handleReprint,
    onIssueReturn,
    currencySymbol = CURRENCY_SYMBOL
}) => {
    const { user } = useStore();
    const { t } = useLanguage();
    const canViewFullCustomerPII = isAdmin(user?.role) || user?.role === 'country_finance_director';

    const saleSite = sites.find(s => s.id === selectedSale?.siteId);
    const saleCountry = ((selectedSale as any)?.countryCode || (selectedSale as any)?.country_code || saleSite?.country || settings?.country || 'ET') as 'ET' | 'KE';
    const saleCountryCfg = settings?.countryConfigs?.[saleCountry];
    const isSellingTaxEnabled = Boolean(
        saleCountryCfg?.taxOnSelling ??
        (settings?.country === saleCountry ? settings?.taxOnSelling : false)
    );
    const configuredTaxRate = Number(
        saleCountryCfg?.taxRate ??
        (settings?.country === saleCountry ? settings?.taxRate : 0) ??
        0
    );
    const shouldShowTax = (isSellingTaxEnabled && configuredTaxRate > 0) || Number(selectedSale?.tax ?? 0) > 0;

    return (
        <Modal
            isOpen={!!selectedSale}
            onClose={onClose}
            title="Transaction Details"
            size="lg"
        >
            {selectedSale && (
                <div className="flex flex-col text-[var(--theme-text-primary)]">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5 bg-[var(--theme-bg-subtle)] p-4 sm:p-5 rounded-2xl">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                                <Receipt size={18} />
                            </div>
                            <div>
                                <h3 className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)] tabular-nums tracking-tight">
                                    {selectedSale.receiptNumber || `S${selectedSale.id.substring(0, 8).replace(/-/g, '').toUpperCase()}`}
                                </h3>
                                <p className="text-sm text-[var(--theme-text-secondary)] mt-0.5">
                                    {formatDateTime(selectedSale.date, { showTime: true })}
                                </p>
                            </div>
                        </div>
                        <div className="text-right">
                            <p className="text-sm text-[var(--theme-text-secondary)] font-medium">
                                Total Amount
                            </p>
                            <p className="text-xl sm:text-2xl tabular-nums text-[var(--theme-text-primary)] font-semibold tracking-tight">
                                {currencySymbol} {selectedSale.total.toLocaleString()}
                            </p>
                        </div>
                    </div>

                    <div role="group" aria-label="Transaction details view" className="ui-segmented mb-5 self-start select-none">
                        <button
                            type="button"
                            onClick={() => setDetailTab('receipt')}
                            aria-pressed={detailTab === 'receipt'}
                            className="ui-segment"
                        >
                            Digital Receipt
                        </button>
                        <button
                            type="button"
                            onClick={() => setDetailTab('audit')}
                            aria-pressed={detailTab === 'audit'}
                            className="ui-segment"
                        >
                            Audit Log
                        </button>
                    </div>

                    {/* Content Area */}
                    <div className="min-h-[280px] max-h-[min(56dvh,540px)] overflow-y-auto custom-scrollbar bg-[var(--theme-bg-subtle)] rounded-2xl p-4 sm:p-6">
                        {/* TAB 1: RECEIPT VIEW — locked to physical thermal receipt paper */}
                        {detailTab === 'receipt' && (
                            <div
                                style={{
                                    colorScheme: 'light',
                                    backgroundColor: 'var(--theme-print-canvas)',
                                    color: 'var(--theme-print-text)'
                                }}
                                className={`max-w-sm mx-auto bg-[var(--theme-print-canvas)] text-[var(--theme-print-text)] p-6 rounded-2xl border border-[color-mix(in_srgb,var(--theme-print-text)_16%,transparent)] shadow-lg relative ${settings?.posReceiptFont === 'monospace' ? 'font-mono' : 'font-sans'}`}
                            >
                                {/* Logo */}
                                {settings?.posReceiptShowLogo && (settings?.posReceiptLogo || settings?.logoUrl) && (
                                    <div className="flex justify-center mb-4">
                                        <img src={settings.posReceiptLogo || settings.logoUrl} className="max-h-12 object-contain grayscale" alt="logo" />
                                    </div>
                                )}

                                {/* Receipt Header */}
                                <div className="text-center border-b border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] pb-4 border-dashed mb-4">
                                    <h2 className="text-lg font-bold uppercase tracking-tight leading-none mb-1 text-[var(--theme-print-text)]">
                                        {settings?.storeName || sites.find(s => s.id === selectedSale.siteId)?.name || 'SIIFMART'}
                                    </h2>
                                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[color-mix(in_srgb,var(--theme-print-text)_75%,transparent)]">
                                        {settings?.posReceiptHeader || 'SIIFMART Retail'}
                                    </p>
                                    {settings?.slogan && settings.slogan !== (settings?.posReceiptHeader || 'SIIFMART Retail') && (
                                        <p className="text-[11px] italic text-[color-mix(in_srgb,var(--theme-print-text)_65%,transparent)] mt-0.5">
                                            {settings.slogan}
                                        </p>
                                    )}
                                </div>

                                <div className="text-[11px] text-center space-y-0.5 mb-4 border-b border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] pb-4 border-dashed text-[color-mix(in_srgb,var(--theme-print-text)_75%,transparent)]">
                                    {settings?.posReceiptAddress && <p>{settings.posReceiptAddress}</p>}
                                    <div className="flex justify-center gap-2">
                                        {settings?.posReceiptPhone && <p>Tel: {settings.posReceiptPhone}</p>}
                                        {settings?.posReceiptEmail && <p>Email: {settings.posReceiptEmail}</p>}
                                    </div>
                                    {settings?.posReceiptTaxId && <p className="font-semibold text-[var(--theme-print-text)]">TIN: {settings.posReceiptTaxId}</p>}
                                </div>

                                <div className="text-[11px] space-y-1 mb-4">
                                    <div className="flex justify-between">
                                        <span className="text-[color-mix(in_srgb,var(--theme-print-text)_65%,transparent)]">DATE:</span>
                                        <span className="font-medium text-[var(--theme-print-text)]">{formatDateTime(selectedSale.date, { showTime: true })}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-[color-mix(in_srgb,var(--theme-print-text)_65%,transparent)]">RECEIPT #:</span>
                                        <span className="font-mono font-semibold text-[var(--theme-print-text)]">{selectedSale.receiptNumber || `S${selectedSale.id.substring(0, 8).toUpperCase()}`}</span>
                                    </div>
                                </div>

                                <div className="border-y border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] py-3 mb-4 space-y-2.5">
                                    {Array.isArray(selectedSale.items) && selectedSale.items.length > 0 ? (
                                        selectedSale.items.map((item, i) => (
                                            <div key={i} className="flex justify-between gap-2 text-xs">
                                                <div>
                                                    <div className="font-semibold text-[var(--theme-print-text)] flex flex-wrap items-center gap-1.5">
                                                        <span>{item.name || 'Item'}</span>
                                                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] text-[color-mix(in_srgb,var(--theme-print-text)_75%,transparent)]">
                                                            {item.entryMethod === 'scanned' ? t('pos.entryScanned') : t('pos.entryManualLookup')}
                                                        </span>
                                                    </div>
                                                    <div className="text-[11px] text-[color-mix(in_srgb,var(--theme-print-text)_65%,transparent)] font-mono tabular-nums">
                                                        {item.quantity ?? 1} × {currencySymbol} {formatPriceValue(item.price)}
                                                    </div>
                                                </div>
                                                <div className="font-mono tabular-nums font-semibold text-[var(--theme-print-text)]">
                                                    {formatPriceValue((item.price ?? 0) * (item.quantity ?? 1))}
                                                </div>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="text-center py-2 text-xs text-[color-mix(in_srgb,var(--theme-print-text)_65%,transparent)]">
                                            Loading transaction items...
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-1 text-right mb-4">
                                    <div className="flex justify-between text-[11px] text-[color-mix(in_srgb,var(--theme-print-text)_70%,transparent)]">
                                        <span>Subtotal</span>
                                        <span className="font-mono tabular-nums">{(selectedSale.subtotal ?? selectedSale.total ?? 0).toLocaleString()}</span>
                                    </div>
                                    {shouldShowTax && (
                                        <div className="flex justify-between text-[11px] text-[color-mix(in_srgb,var(--theme-print-text)_70%,transparent)]">
                                            <span>Tax ({configuredTaxRate}%)</span>
                                            <span className="font-mono tabular-nums">{(selectedSale.tax ?? 0).toLocaleString()}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between font-bold text-sm border-t border-[color-mix(in_srgb,var(--theme-print-text)_30%,transparent)] pt-2 mt-2 text-[var(--theme-print-text)]">
                                        <span>TOTAL</span>
                                        <span className="font-mono tabular-nums">{currencySymbol} {(selectedSale.total ?? 0).toLocaleString()}</span>
                                    </div>
                                </div>

                                <div className="text-[11px] border-t border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] border-dashed pt-3 mb-4 space-y-1">
                                    <div className="flex justify-between font-semibold text-[var(--theme-print-text)]">
                                        <span>PAID ({selectedSale.mobilePaymentChannel ? selectedSale.mobilePaymentChannel.replace(/_/g, ' ') : (selectedSale.method ? selectedSale.method.toUpperCase() : 'CASH')})</span>
                                        <span className="font-mono tabular-nums">{currencySymbol} {(selectedSale.total ?? 0).toLocaleString()}</span>
                                    </div>
                                    {selectedSale.mobileTransactionRef && (
                                        <div className="flex justify-between text-[11px] text-[color-mix(in_srgb,var(--theme-print-text)_70%,transparent)] font-mono">
                                            <span>TX REF:</span>
                                            <span className="font-semibold text-[var(--theme-print-text)]">{selectedSale.mobileTransactionRef}</span>
                                        </div>
                                    )}
                                    {selectedSale.customerPhone && (
                                        <div className="flex justify-between text-[11px] text-[color-mix(in_srgb,var(--theme-print-text)_70%,transparent)] font-mono">
                                            <span>PHONE:</span>
                                            <span className="text-[var(--theme-print-text)]">{canViewFullCustomerPII ? selectedSale.customerPhone : maskPhoneNumber(selectedSale.customerPhone)}</span>
                                        </div>
                                    )}
                                </div>

                                <div className="text-center pt-3 border-t border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] border-dashed">
                                    <p className="text-xs font-semibold text-[color-mix(in_srgb,var(--theme-print-text)_85%,transparent)]">{settings?.posReceiptFooter || 'Thank you for shopping with us!'}</p>
                                </div>
                            </div>
                        )}

                        {/* TAB 2: AUDIT LOG */}
                        {detailTab === 'audit' && (
                            <div className="space-y-5 relative text-[var(--theme-text-primary)] pl-2">
                                <div className="absolute left-6 top-3 bottom-3 w-px bg-[var(--theme-border)]" />

                                {/* Sale state */}
                                <div className="flex gap-4 relative items-start">
                                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 z-10 ${selectedSale.status === 'Completed' ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]' : selectedSale.status === 'Pending' ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]' : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)]'}`}>
                                        {selectedSale.status === 'Completed' ? <CheckCircle size={15} /> : <Receipt size={15} />}
                                    </div>
                                    <div>
                                        <p className="text-sm font-semibold text-[var(--theme-text-primary)]">{t(`pos.salesHistoryStatus${selectedSale.status === 'Completed' || selectedSale.status === 'Pending' || selectedSale.status === 'Refunded' ? selectedSale.status : 'Recorded'}`)}</p>
                                        <p className="text-xs text-[var(--theme-text-secondary)] font-mono tabular-nums mt-0.5">
                                            {formatDateTime(selectedSale.date, { showTime: true })}
                                        </p>
                                        <p className="text-xs text-[var(--theme-text-secondary)] mt-1 font-normal">
                                            {t('pos.salesHistoryPaymentMethod', { method: selectedSale.mobilePaymentChannel || selectedSale.method })}
                                            {selectedSale.mobileTransactionRef ? ` · ${selectedSale.mobileTransactionRef}` : ''}
                                        </p>
                                    </div>
                                </div>

                                {/* Dynamic Inventory Movements */}
                                {auditLogs.length > 0 ? (
                                    auditLogs.map(log => (
                                        <div key={log.id} className="flex gap-4 relative items-start">
                                            <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0 z-10">
                                                <Shield size={15} />
                                            </div>
                                            <div>
                                                <p className="text-sm font-semibold text-[var(--theme-text-primary)]">
                                                    {log.type === 'OUT' ? 'Stock Depleted (FEFO)' : 'Stock Restocked'}
                                                </p>
                                                <p className="text-xs text-[var(--theme-text-secondary)] font-mono tabular-nums mt-0.5">
                                                    {formatDateTime(log.date, { showTime: true })}
                                                </p>
                                                <div className="mt-2 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] px-3 py-2 rounded-xl text-xs font-mono tabular-nums text-[var(--theme-text-secondary)]">
                                                    {log.type === 'OUT' ? '−' : '+'} {log.quantity} {log.productName} (SKU: {log.productId})
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="flex gap-4 relative items-start">
                                        <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0 z-10">
                                            <User size={15} />
                                        </div>
                                        <div>
                                            <p className="text-sm font-semibold text-[var(--theme-text-primary)]">{t('pos.salesHistoryStockMovements')}</p>
                                            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                                                {t('pos.salesHistoryNoStockMovements')}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* Cashier & Terminal attribution */}
                                <div className="flex gap-4 relative items-start">
                                    <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0 z-10">
                                        <User size={15} />
                                    </div>
                                    <div>
                                        <p className="text-sm font-semibold text-[var(--theme-text-primary)]">Operator Attribution</p>
                                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                                            Cashier: <span className="text-[var(--theme-text-primary)] font-medium">{selectedSale.cashierName || 'Frontline Staff'}</span>
                                        </p>
                                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5 font-mono">
                                            Site: {sites.find(s => s.id === selectedSale.siteId)?.name || t('pos.salesHistoryUnknownStore')}
                                        </p>
                                        {Array.isArray(selectedSale.items) && selectedSale.items.length > 0 && (() => {
                                            const scannedCount = selectedSale.items.filter(item => item.entryMethod === 'scanned').length;
                                            const manualCount = selectedSale.items.length - scannedCount;
                                            return (
                                                <p className="text-xs text-[var(--theme-text-secondary)] mt-1 font-mono tabular-nums">
                                                    {t('pos.entryMethodSummary', { scanned: scannedCount, manual: manualCount })}
                                                </p>
                                            );
                                        })()}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Footer Actions */}
                    <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 mt-5 pt-4 border-t border-[var(--theme-border)]">
                        <button
                            type="button"
                            onClick={handleReprint}
                            className="ui-action ui-action--secondary flex-1"
                        >
                            <Printer size={16} /> Reprint Receipt
                        </button>
                        <Protected permission="REFUND_SALE">
                            <button
                                type="button"
                                onClick={onIssueReturn}
                                className="ui-action ui-action--danger flex-1"
                            >
                            <RotateCcw size={16} /> Continue return in POS
                            </button>
                        </Protected>
                    </div>
                </div>
            )}
        </Modal>
    );
};
