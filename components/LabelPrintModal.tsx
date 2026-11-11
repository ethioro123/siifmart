import React, { useState, useEffect, useRef } from 'react';
import { X, Printer, Package, Settings, Search, Plus, Minus, Trash2 } from 'lucide-react';
import Barcode from 'react-barcode';
import { Product } from '../types';
import { useLabelPrintJob } from '../hooks/useLabelPrintJob';
import { useLanguage } from '../contexts/LanguageContext';
import { useData } from '../contexts/DataContext';
import { generateUnifiedBatchLabelsHTML } from '../utils/labels/ProductLabelGenerator';
import { useWorkspaceModalDesign } from './Modal';

type LabelSize = 'small' | 'medium' | 'large';

interface LabelData {
    product: Product;
    quantity: number;
    batchNumber?: string;
    expiryDate?: string;
    receivedDate?: string;
    location?: string;
}

interface LabelPrintModalProps {
    isOpen: boolean;
    onClose: () => void;
    labels: LabelData[];
    onPrint: () => void;
  surfaceStyle?: 'default' | 'soft';
}

// Standardized label dimensions across SIIFMART (2"x1", 3"x2", 4"x3")
const LABEL_SIZES = {
    small: { width: 50.8, height: 25.4, barcodeHeight: 18, fontSize: 7, label: '2" × 1" (50.8 × 25.4 mm)' },
    medium: { width: 76.2, height: 50.8, barcodeHeight: 30, fontSize: 9, label: '3" × 2" (76.2 × 50.8 mm)' },
    large: { width: 101.6, height: 76.2, barcodeHeight: 45, fontSize: 11, label: '4" × 3" (101.6 × 76.2 mm)' },
};

export default function LabelPrintModal({ isOpen, onClose, labels, onPrint, surfaceStyle }: LabelPrintModalProps) {
    const isWorkspaceModal = useWorkspaceModalDesign();
    const { products, activeSite, effectiveCountry, settings, allProducts, addNotification } = useData();
    const { t } = useLanguage();
    const printJob = useLabelPrintJob((type, message) => addNotification(type === 'alert' ? 'alert' : 'info', message));
    const activeCurrency = (activeSite as any)?.currency || (effectiveCountry === 'KE' || settings?.country === 'KE' ? 'KSh' : 'ETB');
    const [labelSize, setLabelSize] = useState<LabelSize>('medium');
    const [activeLabels, setActiveLabels] = useState<LabelData[]>(labels || []);
    const [searchQuery, setSearchQuery] = useState('');
    const dialogRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (isOpen) {
            setActiveLabels((labels || []).filter(label => (label.product.siteId || label.product.site_id) === activeSite?.id));
            setSearchQuery('');
        }
    }, [labels, isOpen, activeSite?.id]);

    useEffect(() => {
        if (!isOpen) return;
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const hasParentDialog = Boolean(dialogRef.current?.parentElement?.closest('[role="dialog"]'));
        const previousOverflow = document.body.style.overflow;
        if (!hasParentDialog) document.body.style.overflow = 'hidden';
        const focusable = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const focusFrame = window.requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>(focusable)?.focus());
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onCloseRef.current();
                return;
            }
            if (event.key !== 'Tab') return;
            event.stopPropagation();
            const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(focusable) || []);
            if (!items.length) { event.preventDefault(); dialogRef.current?.focus(); return; }
            const first = items[0];
            const last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            else if (!dialogRef.current?.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', handleKeyDown, true);
        return () => {
            window.cancelAnimationFrame(focusFrame);
            document.removeEventListener('keydown', handleKeyDown, true);
            if (!hasParentDialog) document.body.style.overflow = previousOverflow;
            previousFocus?.focus();
        };
    }, [isOpen]);

    if (!isOpen) return null;

    const availableProducts: Product[] = ((products && products.length > 0) ? products : (allProducts || [])).filter(product => (product.siteId || product.site_id) === activeSite?.id);
    const searchResults = searchQuery.trim()
        ? availableProducts.filter((p: Product) =>
            p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (p.barcode && p.barcode.toLowerCase().includes(searchQuery.toLowerCase()))
        ).slice(0, 6)
        : [];

    const handleAddProduct = (product: Product) => {
        setActiveLabels(prev => {
            const existingIdx = prev.findIndex(l => l.product.id === product.id || l.product.sku === product.sku);
            if (existingIdx >= 0) {
                const updated = [...prev];
                updated[existingIdx] = { ...updated[existingIdx], quantity: updated[existingIdx].quantity + 1 };
                return updated;
            }
            return [...prev, { product, quantity: 1 }];
        });
        setSearchQuery('');
    };

    const handleUpdateQuantity = (index: number, delta: number) => {
        setActiveLabels(prev => {
            const updated = [...prev];
            const newQty = updated[index].quantity + delta;
            if (newQty <= 0) {
                return updated.filter((_, i) => i !== index);
            }
            updated[index] = { ...updated[index], quantity: newQty };
            return updated;
        });
    };

    const handleRemoveLabel = (index: number) => {
        setActiveLabels(prev => prev.filter((_, i) => i !== index));
    };

    const totalLabels = activeLabels.reduce((sum, label) => sum + label.quantity, 0);
    const activeSizeConfig = LABEL_SIZES[labelSize];

    const handlePrint = async () => {
        if (activeLabels.length === 0) return;
        const items = activeLabels.map(l => ({
            value: (l.product.sku || '').trim(),
            label: l.product.name,
            sku: l.product.sku,
            barcode: l.product.barcode,
            barcodeType: l.product.barcodeType,
            quantity: l.quantity,
            price: (l.product.price || '0.00').toString(),
            currency: activeCurrency,
            category: l.product.category || 'General',
            date: ''
        }));

        const printOptions = {
            size: labelSize === 'small' ? 'Small' : labelSize === 'large' ? 'Large' : 'Medium',
            format: 'Barcode' as const,
            currency: activeCurrency,
            showPrice: true,
            showCategory: true,
            showName: true
        };

        const handedOff = await printJob.print(() => generateUnifiedBatchLabelsHTML(items, printOptions));
        if (handedOff) {
            onPrint();
            onClose();
        }
    };


    return (
        <>
            {/* Modal Overlay */}
            <div className="fixed inset-0 bg-[var(--theme-overlay)] z-[9999] flex items-center justify-center p-3 sm:p-4">
                <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('posCommand.printLabels')} tabIndex={-1} className={`ui-dialog ${isWorkspaceModal ? 'workspace-modal' : ''} ${surfaceStyle === 'soft' ? 'ui-dialog--soft' : ''} max-w-4xl w-full max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col`}>
                    {/* Header */}
                    <div className="p-4 sm:p-5 border-b border-[var(--theme-border-subtle)] flex flex-wrap justify-between items-center gap-3 bg-[var(--theme-bg-panel)]">
                        <div>
                            <h2 className="text-xl font-bold text-[var(--theme-text-primary)] flex items-center gap-2.5">
                                <Package className="text-[var(--theme-accent)]" size={24} />
                                {t('posCommand.printLabels')}
                            </h2>
                            <p className="text-sm text-[var(--theme-text-secondary)] mt-0.5">
                                {t('pos.labelQueueCount', { count: totalLabels })}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            {/* Size Selector */}
                            <div className="flex items-center gap-2 bg-[var(--theme-bg-subtle)] p-1 rounded-xl">
                                <Settings size={14} className="text-[var(--theme-text-secondary)] ml-1.5" />
                                <span className="text-sm text-[var(--theme-text-secondary)] font-medium mr-1">{t('pos.labelSize')}</span>
                                <div role="group" aria-label={t('pos.labelSize')} className="ui-segmented">
                                    {(['small', 'medium', 'large'] as LabelSize[]).map((size) => (
                                        <button
                                            key={size}
                                            type="button"
                                            onClick={() => setLabelSize(size)}
                                            aria-pressed={labelSize === size}
                                            className="ui-segment cursor-pointer"
                                        >
                                            {t(`pos.labelSize${size.charAt(0).toUpperCase() + size.slice(1)}`)}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <button
                                onClick={onClose}
                                className="text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors p-2 hover:bg-[var(--theme-bg-card-hover)] rounded-xl cursor-pointer"
                                aria-label={t('common.close')}
                                title={t('common.close')}
                            >
                                <X size={20} />
                            </button>
                        </div>
                    </div>

                    {/* Label Preview Area */}
                    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[var(--theme-bg-panel)] space-y-4">
                        {/* Product Search & Add Bar */}
                        <div className="relative">
                            <div className="flex items-center bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2.5 focus-within:border-[var(--theme-accent)] focus-within:ring-1 focus-within:ring-[var(--theme-accent)]/30 transition-all">
                                <Search size={16} className="text-[var(--theme-text-secondary)] mr-2.5 shrink-0" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder={t('pos.searchProducts')}
                                    aria-label={t('pos.searchProducts')}
                                    className="w-full bg-transparent text-[var(--theme-text-primary)] placeholder-[var(--theme-text-muted)] text-base focus:outline-none"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className="text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] p-1 cursor-pointer"
                                        aria-label={t('pos.labelClearSearch')}
                                        title={t('pos.labelClearSearch')}
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                            </div>

                            {/* Dropdown Results */}
                            {searchResults.length > 0 && (
                                <div className="ui-popover absolute top-full left-0 right-0 mt-1.5 z-50 overflow-hidden divide-y divide-[var(--theme-border-subtle)] max-h-60 overflow-y-auto">
                                    {searchResults.map((product: Product) => (
                                        <button
                                            key={product.id}
                                            type="button"
                                            onClick={() => handleAddProduct(product)}
                                            className="w-full p-3 flex items-center justify-between text-left hover:bg-[var(--theme-bg-card-hover)] transition-colors group cursor-pointer"
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="w-9 h-9 rounded-lg bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0">
                                                    {product.image ? (
                                                        <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                                                    ) : (
                                                        <Package className="text-[var(--theme-text-muted)]" size={16} />
                                                    )}
                                                </div>
                                                <div>
                                                    <p className="font-semibold text-[var(--theme-text-primary)] text-sm truncate max-w-xs">{product.name}</p>
                                                    <p className="text-xs font-mono text-[var(--theme-text-secondary)]">SKU: {product.sku} {product.barcode ? `| ${product.barcode}` : ''}</p>
                                                </div>
                                            </div>
                                            <span className="text-xs font-semibold text-[var(--theme-accent)] bg-[var(--theme-accent)]/10 border border-[var(--theme-accent)]/20 px-2.5 py-1 rounded-lg group-hover:bg-[var(--theme-accent)] group-hover:text-[var(--theme-text-primary)] transition-all flex items-center gap-1">
                                                <Plus size={12} /> Add
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="p-3 bg-[var(--theme-bg-subtle)] rounded-xl text-sm text-[var(--theme-text-secondary)] flex items-center gap-2">
                            {t('pos.labelDimensions', { dimensions: activeSizeConfig.label })}
                        </div>

                        <div className="space-y-3">
                            {activeLabels.map((labelData, index) => (
                                <div key={index} className="bg-[var(--theme-bg-card)] rounded-2xl p-4 flex gap-4 hover:bg-[var(--theme-bg-card-hover)] transition-colors items-center">
                                    {/* Product Info */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-3.5">
                                            <div className="w-14 h-14 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0">
                                                {labelData.product.image ? (
                                                    <img
                                                        src={labelData.product.image}
                                                        alt={labelData.product.name}
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    <Package className="text-[var(--theme-text-muted)]" size={24} />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <h4 className="font-bold text-[var(--theme-text-primary)] text-sm truncate">{labelData.product.name}</h4>
                                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                    <span className="text-xs font-mono text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)] px-2 py-0.5 rounded-md">
                                                        {labelData.product.sku || 'NO SKU'}
                                                    </span>
                                                    <span className="text-xs text-[var(--theme-text-secondary)] font-mono">
                                                        {labelData.product.barcode || 'No Barcode'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Preview of Label Layout — locked to physical white label paper */}
                                    <div
                                        style={{
                                            colorScheme: 'light',
                                            backgroundColor: 'var(--theme-print-canvas)',
                                            color: 'var(--theme-print-text)'
                                        }}
                                        className="bg-[var(--theme-print-canvas)] p-2.5 rounded-xl w-52 shrink-0 text-[var(--theme-print-text)] border border-[color-mix(in_srgb,var(--theme-print-text)_18%,transparent)] font-sans shadow-xs"
                                    >
                                        <div className="bg-[color-mix(in_srgb,var(--theme-print-text)_6%,var(--theme-print-canvas))] p-1 border-b border-dashed border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] text-[11px] font-bold uppercase tracking-wider truncate text-center text-[var(--theme-print-text)] rounded-t-sm">
                                            {labelData.product.name}
                                        </div>
                                        <div className="py-2 flex flex-col items-center justify-center bg-[var(--theme-print-canvas)]">
                                            {labelData.product.sku ? (
                                                <Barcode
                                                    value={labelData.product.sku}
                                                    format="CODE128"
                                                    displayValue={false}
                                                    height={22}
                                                    width={1.2}
                                                    margin={0}
                                                    background="#FFFFFF"
                                                    lineColor="#202020"
                                                />
                                            ) : <span className="text-[var(--theme-status-danger-text)] font-bold text-[11px]">NO DATA</span>}
                                            <div className="font-mono font-bold text-[11px] mt-1 text-[var(--theme-print-text)] tracking-wider">
                                                {labelData.product.sku}
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-1 border-t border-dashed border-[color-mix(in_srgb,var(--theme-print-text)_20%,transparent)] pt-1.5 text-[11px]">
                                            <div className="text-center bg-[color-mix(in_srgb,var(--theme-print-text)_5%,var(--theme-print-canvas))] p-1 rounded border border-[color-mix(in_srgb,var(--theme-print-text)_12%,transparent)]">
                                                <span className="block font-bold text-[color-mix(in_srgb,var(--theme-print-text)_65%,transparent)] text-[11px] uppercase tracking-wider">PRICE</span>
                                                <span className="block font-extrabold text-[var(--theme-print-text)] text-xs">{activeCurrency} {labelData.product.price}</span>
                                            </div>
                                            <div className="text-center bg-[color-mix(in_srgb,var(--theme-print-text)_5%,var(--theme-print-canvas))] p-1 rounded border border-[color-mix(in_srgb,var(--theme-print-text)_12%,transparent)]">
                                                <span className="block font-bold text-[color-mix(in_srgb,var(--theme-print-text)_65%,transparent)] text-[11px] uppercase tracking-wider">CAT</span>
                                                <span className="block font-extrabold text-[var(--theme-print-text)] text-xs truncate">{(labelData.product.category || 'General').toUpperCase()}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Quantity Controls */}
                                    <div className="flex items-center gap-2 px-3 border-l border-[var(--theme-border)] shrink-0">
                                        <div className="flex items-center bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl p-1">
                                            <button
                                                type="button"
                                                onClick={() => handleUpdateQuantity(index, -1)}
                                                className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] transition-colors cursor-pointer"
                                                title={t('pos.labelDecreaseCopies')}
                                                aria-label={t('pos.labelDecreaseCopies')}
                                            >
                                                <Minus size={14} />
                                            </button>
                                            <span className="w-8 text-center text-xs font-bold text-[var(--theme-text-primary)] font-mono">{labelData.quantity}</span>
                                            <button
                                                type="button"
                                                onClick={() => handleUpdateQuantity(index, 1)}
                                                className="p-1.5 rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] transition-colors cursor-pointer"
                                                title={t('pos.labelIncreaseCopies')}
                                                aria-label={t('pos.labelIncreaseCopies')}
                                            >
                                                <Plus size={14} />
                                            </button>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveLabel(index)}
                                            className="p-2 text-[var(--theme-status-danger-text)] bg-[var(--theme-status-danger-bg)] rounded-xl transition-colors cursor-pointer"
                                            title={t('pos.labelRemove')}
                                            aria-label={t('pos.labelRemove')}
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))}

                            {activeLabels.length === 0 && (
                                <div className="p-12 text-center rounded-2xl bg-[var(--theme-bg-subtle)]">
                                    <Package size={36} className="mx-auto text-[var(--theme-text-muted)] mb-3 opacity-60" />
                                    <p className="text-[var(--theme-text-primary)] font-semibold text-sm">{t('pos.labelQueueEmpty')}</p>
                                    <p className="text-[var(--theme-text-secondary)] text-sm mt-1">{t('pos.labelQueueHint')}</p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="p-4 sm:p-5 border-t border-[var(--theme-border-subtle)] flex gap-3 bg-[var(--theme-bg-panel)]">
                        <button
                            onClick={onClose}
                            className="ui-action ui-action--secondary flex-1 cursor-pointer"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            onClick={handlePrint}
                            disabled={totalLabels === 0 || printJob.isPrinting}
                            className="ui-action ui-action--primary flex-[2] cursor-pointer"
                        >
                            <Printer size={16} />
                            <span>{printJob.isPrinting ? t('pos.printPreparing') : t('pos.printLabelCount', { count: totalLabels })} ({labelSize.toUpperCase()})</span>
                        </button>
                    </div>
                </div>
            </div>

        </>
    );
}
