import { locationSpecializations } from '../../../utils/labels/locationSpecializations';
import { LABEL_SIZES } from './labelSizes';
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Printer, Package, Layers, Layout, Info, CheckCircle, Eye } from 'lucide-react';
import { generateUnifiedBatchLabelsHTML } from '../../../utils/labels/ProductLabelGenerator';
import { generateLocationLabelHTML } from '../../../utils/labels/LocationLabelGenerator';
import { encodeLocation, extractSitePrefix } from '../../../utils/locationEncoder';
import { Product, WarehouseZone, Site } from '../../../types';
import { useLabelPrintJob } from '../../../hooks/useLabelPrintJob';
import { findLabelProduct, validLabelCopies, MAX_LABEL_COPIES } from '../../../utils/labelSelection';
import { useLanguage } from '../../../contexts/LanguageContext';
import { BarcodeLabelPreviewCard } from './BarcodeLabelPreviewCard';
import { BarcodeLabelPreviewModal } from './BarcodeLabelPreviewModal';
import { AssignBayLocationSelector } from './AssignBayLocationSelector';

// Label size presets - Refined for WMS


interface AssignLabelHubProps {
    filteredProducts: Product[];
    addNotification: (type: string, message: string) => void;
    t?: (key: string, params?: Record<string, any>) => string;
    zones: WarehouseZone[];
    zoneLoadState?: 'loading' | 'error' | 'ready';
    onZoneUpdate: () => void;
    user: any;
    activeSite: Site;
}

export const AssignLabelHub: React.FC<AssignLabelHubProps> = ({
    filteredProducts,
    addNotification,
    zones = [],
    zoneLoadState = 'ready',
    activeSite
}) => {
    const { t } = useLanguage();
    // Label Printing State
    const [labelFormat, setLabelFormat] = useState<'BARCODE' | 'QR'>('BARCODE');
    const [labelSize, setLabelSize] = useState<keyof typeof LABEL_SIZES>('MEDIUM');
    const [labelMode, setLabelMode] = useState<'PRODUCT' | 'BAY'>('PRODUCT');

    // Product Search State
    const [searchSku, setSearchSku] = useState('');
    const [printQty, setPrintQty] = useState(1);
    const [isPreviewOpen, setIsPreviewOpen] = useState(false);

    // Multi-country currency sovereignty (ETB vs KES)
    const activeCurrency = activeSite?.currency || (activeSite?.country === 'KE' ? 'KSh' : 'ETB');

    const matchedProduct = useMemo(() => findLabelProduct(filteredProducts,searchSku,activeSite?.id),[filteredProducts,searchSku,activeSite?.id]);
    const { print, isPrinting } = useLabelPrintJob(addNotification);
    const changeCopies = (quantity:number) => { if(validLabelCopies(quantity))setPrintQty(quantity); };

    // Location config derived from site settings
    const maxAisles = Math.min(99,Math.max(1,activeSite?.aisleCount || 20));
    const maxBays = Math.min(99,Math.max(1,activeSite?.bayCount || 20));
    const siteZones = useMemo(() => zones.filter(zone => (zone.siteId || zone.site_id) === activeSite?.id), [zones, activeSite?.id]);
    const zoneLetters = useMemo(() => [...new Set(siteZones
        .flatMap(zone => zone.name.trim().toUpperCase().match(/^(?:ZONE\s+)?([A-Z])(?:$|[\s-])/)?.[1] || []))], [siteZones]);

    // Bay Config State — single location (zone/aisle/bay)
    const [bayConfig, setBayConfig] = useState({
        zone: zoneLetters[0] || '',
        aisle: '01',
        bay: '01'
    });

    const activeZone = zoneLetters.includes(bayConfig.zone) ? bayConfig.zone : (zoneLetters[0] || '');
    const rawPrefix = activeSite?.barcodePrefix?.trim();
    const prefix = rawPrefix && /^\d{4}$/.test(rawPrefix) ? rawPrefix : extractSitePrefix(activeSite?.code);

    const getBarcode = (zone: string, aisle: string, bay: string) => {
        const humanLabel = `${zone}-${aisle.padStart(2, '0')}-${bay.padStart(2, '0')}`;
        return encodeLocation(humanLabel, prefix) || '';
    };

    const aislePad = bayConfig.aisle.padStart(2, '0');
    const specialization = locationSpecializations(zones, activeSite?.id, activeZone, aislePad);
    const hasSpecialization = !!(specialization.zoneSpecialization || specialization.aisleSpecialization);
    useEffect(() => { if (labelMode === 'BAY' && hasSpecialization && ['TINY', 'SMALL'].includes(labelSize)) setLabelSize('MEDIUM'); }, [labelMode, hasSpecialization, labelSize]);
    const bayPad = bayConfig.bay.padStart(2, '0');
    const humanLocationLabel = activeZone ? `${activeZone}-${aislePad}-${bayPad}` : '';
    const locationBarcode = activeZone ? getBarcode(activeZone, bayConfig.aisle, bayConfig.bay) : '';

    const buildLocationLabel = useCallback(async () => {
        if (!activeZone || !zoneLetters.includes(activeZone) || !activeSite?.id || !/^[A-Z]$/.test(activeZone) || !locationBarcode || !/^\d{15}$/.test(locationBarcode)) throw new Error(t('warehouse.selectConfiguredBayError'));
        const labelHTML = await generateLocationLabelHTML([{
            ...specialization,
            humanLabel: humanLocationLabel,
            barcode: locationBarcode,
            zone: activeZone,
            aisle: aislePad,
            bay: bayPad,
            siteName: activeSite?.name,
            siteCode: activeSite?.code
        }], {
            size: labelSize,
            specializationCaptions: { zone: t('warehouse.zoneTitle'), aisle: t('warehouse.aisleTitle'), kind: t('warehouse.locationIdentifierLabel') },
            specializationSizeError: t('warehouse.specializationLabelSizeHelp'),
            format: labelFormat === 'QR' ? 'QR' : 'Barcode'
        });

        return labelHTML;
    }, [specialization.zoneSpecialization, specialization.aisleSpecialization, t, zoneLetters, activeZone, activeSite?.id, activeSite?.name, activeSite?.code, labelSize, labelFormat, humanLocationLabel, locationBarcode, aislePad, bayPad]);

    const buildProductLabel = useCallback(async () => {
        if (!matchedProduct || !activeSite?.id) throw new Error(t('warehouse.selectFacilityProductError'));
        if (!validLabelCopies(printQty)) throw new Error(t('warehouse.validLabelCopiesError', { max: MAX_LABEL_COPIES }));
        const canonicalCode = (matchedProduct?.sku || searchSku).trim();
        const labelHTML = await generateUnifiedBatchLabelsHTML([{
            value: canonicalCode,
            sku: matchedProduct?.sku || searchSku.trim(),
            barcode: matchedProduct?.barcode,
            barcodeType: matchedProduct?.barcodeType,
            label: matchedProduct.name,
            quantity: printQty,
            price: matchedProduct?.price?.toString(),
            currency: activeCurrency,
            category: matchedProduct?.category
        }], {
            size: labelSize,
            format: labelFormat === 'QR' ? 'QR' : 'Barcode',
            currency: activeCurrency,
            showPrice: true,
            showCategory: true
        });

        return labelHTML;
    }, [matchedProduct, activeSite?.id, printQty, searchSku, labelSize, labelFormat, activeCurrency, t]);

    const buildPreviewOutput = useCallback(
        () => labelMode === 'PRODUCT' ? buildProductLabel() : buildLocationLabel(),
        [labelMode, buildProductLabel, buildLocationLabel]
    );

    const handlePrintLocation = () => print(buildLocationLabel);
    const handlePrintProduct = () => print(buildProductLabel);
    useEffect(() => {
        if (bayConfig.zone !== activeZone) {
            setBayConfig(prev => ({ ...prev, zone: activeZone, aisle: '01', bay: '01' }));
        }
    }, [activeZone, bayConfig.zone]);

    const activePreviewData = labelMode === 'PRODUCT' ? {
        type: 'PRODUCT' as const,
        title: matchedProduct?.name || (searchSku.trim() ? t('warehouse.noUniqueProductMatch') : t('warehouse.awaitingSkuLabel')),
        code: (matchedProduct?.sku || searchSku).trim(),
        format: labelFormat,
        size: labelSize,
        price: matchedProduct?.price,
        currency: activeCurrency,
        category: matchedProduct?.category
    } : {
        type: 'BAY' as const,
        title: humanLocationLabel,
        humanLabel: humanLocationLabel,
        code: locationBarcode,
        format: labelFormat,
        size: labelSize,
        siteName: activeSite?.name,
        siteCode: activeSite?.code,
        zone: activeZone,
        aisle: aislePad,
        bay: bayPad
    };

    return (
        <div className="min-w-0 space-y-4 pb-12">
            {/* LEFT PANEL: PRINTING HUB */}
            <div className="ui-panel relative min-w-0 overflow-hidden">
                <div className="p-4 sm:p-6">
                    <div className="mb-5 flex min-w-0 flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h3 className="flex min-w-0 items-center gap-2 break-words text-lg font-semibold text-[var(--theme-text-primary)]">
                                <Printer size={20} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                                {t('warehouse.labelPrintingHub')}
                            </h3>
                            <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.managementAndIdentitySystems')}</p>
                        </div>
                        <div className="grid w-full min-w-0 grid-cols-2 gap-1 rounded-xl bg-[var(--theme-bg-subtle)] p-1 sm:w-auto">
                            {(['PRODUCT', 'BAY'] as const).map(mode => <button key={mode} type="button" aria-pressed={labelMode === mode}
                                onClick={() => { setLabelMode(mode); setLabelSize('MEDIUM'); }}
                                className={`min-h-11 min-w-0 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] ${labelMode === mode ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]' : 'text-[var(--theme-text-secondary)]'}`}>
                                {mode === 'PRODUCT' ? t('warehouse.productsMode') : t('warehouse.baysMode')}
                            </button>)}
                        </div>
                    </div>

                    <div className="space-y-4 sm:space-y-6">
                        {/* Format & Size Selection */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label className="flex items-center gap-2 text-sm font-medium text-[var(--theme-text-secondary)]">
                                    <Layers size={14} className="text-[var(--theme-accent)]" /> {t('warehouse.formatLabel')}
                                </label>
                                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--theme-bg-subtle)] p-1">
                                    <button
                                        type="button" aria-pressed={labelFormat === 'BARCODE'}
                                        onClick={() => setLabelFormat('BARCODE')}
                                        className={`min-h-11 min-w-0 rounded-lg px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] ${labelFormat === 'BARCODE' ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]' : 'text-[var(--theme-text-secondary)]'}`}
                                    >
                                        {t('warehouse.barcodeFormat')}
                                    </button>
                                    <button
                                        type="button" aria-pressed={labelFormat === 'QR'}
                                        onClick={() => setLabelFormat('QR')}
                                        className={`min-h-11 min-w-0 rounded-lg px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] ${labelFormat === 'QR' ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]' : 'text-[var(--theme-text-secondary)]'}`}
                                    >
                                        {t('warehouse.qrCodeFormat')}
                                    </button>
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="flex items-center gap-2 text-sm font-medium text-[var(--theme-text-secondary)]">
                                    <Layout size={14} className="text-[var(--theme-accent)]" /> {t('warehouse.sizeLabel')}
                                </label>
                                <select
                                    title={t('warehouse.sizeLabel')}
                                    aria-label={t('warehouse.sizeLabel')}
                                    className="ui-input min-h-11 w-full min-w-0 text-sm"
                                    value={labelSize}
                                    onChange={(e) => setLabelSize(e.target.value as any)}
                                >
                                    {Object.entries(LABEL_SIZES).map(([key, val]) => (
                                        <option disabled={labelMode === 'BAY' && hasSpecialization && ['TINY', 'SMALL'].includes(key)} key={key} value={key}>{val.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {labelMode === 'BAY' ? (
                            /* BAY LOGIC — Location Label Printing */
                            <div className="space-y-6">
                                <AssignBayLocationSelector
                                    bayConfig={{ ...bayConfig, zone: activeZone }}
                                    setBayConfig={setBayConfig}
                                    zoneLetters={zoneLetters}
                                    maxAisles={maxAisles}
                                    maxBays={maxBays}
                                    zones={siteZones}
                                />

                                {!zoneLetters.length ? (
                                    <div role="status" className="rounded-xl border border-dashed border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] p-4 text-sm text-[var(--theme-text-secondary)]">
                                        {t(zoneLoadState === 'error' ? 'warehouse.zoneLayoutLoadFailed' : zoneLoadState === 'loading' ? 'warehouse.zoneLayoutLoading' : 'warehouse.noConfiguredZonesAvailable')}
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-[var(--theme-bg-subtle)] p-3 text-sm">
                                            <CheckCircle size={16} className="shrink-0 text-[var(--theme-status-success-text)]" aria-hidden="true" />
                                            <span className="min-w-0 break-words text-[var(--theme-text-primary)]">
                                                {t('warehouse.facilityLayoutConfigured', { count: zoneLetters.length, facility: activeSite.name })}
                                            </span>
                                            <span className="break-words text-xs text-[var(--theme-text-secondary)]">
                                                {t('warehouse.configuredZoneRange', { first: zoneLetters[0], last: zoneLetters[zoneLetters.length - 1] })}
                                            </span>
                                        </div>
                                        {hasSpecialization && <p className="text-xs text-[var(--theme-text-secondary)]">{t('warehouse.specializationLabelSizeHelp')}</p>}
                                        {/* LIVE PREVIEW */}
                                        {locationBarcode && (
                                            <div className="relative min-w-0 space-y-3 rounded-xl bg-[var(--theme-bg-subtle)] p-4 sm:p-5">
                                                <div className="flex flex-wrap items-center justify-between gap-3">
                                                    <div className="flex items-center gap-2 text-sm font-medium text-[var(--theme-text-secondary)]">
                                                        {t('warehouse.liveLocationPreview')}
                                                        <span className="text-xs text-[var(--theme-text-secondary)]">{t('warehouse.livePreviewStatus')}</span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={isPrinting}
                                                        onClick={() => setIsPreviewOpen(true)}
                                                        className="flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-[var(--theme-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] disabled:opacity-50"
                                                    >
                                                        <Eye size={13} />
                                                        <span>{t('warehouse.expandPreviewButton')}</span>
                                                    </button>
                                                </div>

                                                <BarcodeLabelPreviewCard
                                                    type="BAY"
                                                    title={humanLocationLabel}
                                                    humanLabel={humanLocationLabel}
                                                    code={locationBarcode}
                                                    format={labelFormat}
                                                    size={labelSize}
                                                    siteName={activeSite?.name}
                                                    siteCode={activeSite?.code}
                                                    zone={activeZone}
                                                    aisle={aislePad}
                                                    {...specialization}
                                                    bay={bayPad}
                                                />
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* ACTION BUTTONS */}
                                <div className="flex flex-col sm:flex-row gap-3">
                                    <button
                                        type="button"
                                        disabled={!zoneLetters.length || isPrinting}
                                        onClick={() => setIsPreviewOpen(true)}
                                        className="ui-btn ui-btn-secondary flex min-h-11 items-center justify-center gap-2 text-sm disabled:opacity-50"
                                    >
                                        <Eye size={16} className="text-[var(--theme-accent)]" />
                                        <span>{t('warehouse.quickPreviewButton')}</span>
                                    </button>
                                    <button
                                        disabled={isPrinting || !zoneLetters.length}
                                        onClick={handlePrintLocation}
                                        className="ui-btn ui-btn-primary flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 text-sm disabled:opacity-50"
                                    >
                                        <Printer size={18} />
                                        <span>{t('warehouse.generateLocationLabelButton')}</span>
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* PRODUCT LOGIC */
                            <div className="space-y-4">
                                <div className="relative">
                                    <input
                                        title={t('warehouse.searchProductOrScanSku')}
                                        aria-label={t('warehouse.searchProductOrScanSku')}
                                        className="ui-input min-h-11 w-full min-w-0 pl-12 pr-4 text-sm"
                                        placeholder={t('warehouse.searchProductOrScanSku')}
                                        value={searchSku}
                                        onChange={(e) => setSearchSku(e.target.value)}
                                    />
                                    <Package className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--theme-text-muted)]" size={20} />
                                    {matchedProduct && (
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[var(--theme-accent)]">
                                            <CheckCircle size={16} />
                                            <span className="text-xs font-semibold uppercase tracking-wider hidden sm:inline">{t('warehouse.matchedBadge')}</span>
                                        </div>
                                    )}
                                </div>

                                {/* Matched Product Summary & Live Preview */}
                                {searchSku.trim() && (
                                    <div className="space-y-3">
                                        <div className={`min-w-0 rounded-xl p-4 ${matchedProduct ? 'bg-[var(--theme-bg-subtle)]' : 'bg-[var(--theme-status-warning-bg)]'}`}>
                                            <div className="flex flex-wrap gap-2 justify-between items-start">
                                                <div>
                                                    <h4 className={`text-sm font-semibold mb-1 ${matchedProduct ? 'text-[var(--theme-text-primary)]' : 'text-[var(--theme-status-warning-text)]'}`}>
                                                        {matchedProduct ? matchedProduct.name : t('warehouse.noUniqueProductMatch')}
                                                    </h4>
                                                    <div className="flex min-w-0 flex-wrap gap-3 break-all font-mono text-xs tabular-nums">
                                                        <span className="text-[var(--theme-text-secondary)]">{t('warehouse.sku')}: <span className="font-semibold text-[var(--theme-text-primary)]">{matchedProduct ? matchedProduct.sku : searchSku}</span></span>
                                                        {matchedProduct && Number.isFinite(matchedProduct.price) && (
                                                            <span className="text-[var(--theme-text-secondary)]">{t('warehouse.retailPriceLabel')}: <span className="font-semibold text-[var(--theme-text-primary)]">{activeCurrency} {matchedProduct.price.toFixed(2)}</span></span>
                                                        )}
                                                    </div>
                                                </div>
                                                {matchedProduct?.category && (
                                                    <span className="px-2 py-1 bg-[var(--theme-bg-subtle)] rounded border border-[var(--theme-border)] text-xs text-[var(--theme-text-secondary)] font-semibold uppercase tracking-wider">
                                                        {matchedProduct.category}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Inline Live Barcode Preview Card */}
                                        <div className="min-w-0 space-y-2 rounded-xl bg-[var(--theme-bg-subtle)] p-4">
                                            <div className="flex items-center justify-between">
                                                <span className="flex items-center gap-1.5 text-sm font-medium text-[var(--theme-text-secondary)]">
                                                    <Eye size={13} className="text-[var(--theme-accent)]" /> {t('warehouse.liveBarcodePreview')}
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={!matchedProduct || isPrinting}
                                                    onClick={() => setIsPreviewOpen(true)}
                                                    className="flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-medium text-[var(--theme-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)] disabled:opacity-50"
                                                >
                                                    <Eye size={12} />
                                                    <span>{t('warehouse.expandPreviewButton')}</span>
                                                </button>
                                            </div>
                                            <BarcodeLabelPreviewCard
                                                type="PRODUCT"
                                                title={matchedProduct ? matchedProduct.name : searchSku}
                                                code={(matchedProduct?.sku || searchSku).trim()}
                                                format={labelFormat}
                                                size={labelSize}
                                                price={matchedProduct?.price}
                                                currency={activeCurrency}
                                                category={matchedProduct?.category}
                                            />
                                        </div>
                                    </div>
                                )}

                                <div className="flex flex-col sm:flex-row gap-3">
                                    <div className="relative flex w-full flex-col justify-center rounded-xl bg-[var(--theme-bg-subtle)] sm:w-1/3">
                                        <div className="pt-2 text-center text-xs font-medium text-[var(--theme-text-secondary)]">{t('warehouse.printQtyHeader')}</div>
                                        <div className="flex items-center justify-between px-3 py-2">
                                            <button
                                                type="button"
                                                onClick={() => changeCopies(printQty - 1)}
                                                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)] rounded-xl transition-colors font-bold text-lg touch-manipulation"
                                                aria-label={t('warehouse.decreaseQuantity')}
                                            >-</button>
                                            <input
                                                title={t('warehouse.quantityLabel')}
                                                aria-label={t('warehouse.quantityLabel')}
                                                className="w-16 bg-transparent text-center text-[var(--theme-text-primary)] text-xl font-bold outline-none font-mono tabular-nums"
                                                value={printQty}
                                                type="number" min={1} max={MAX_LABEL_COPIES} step={1}
                                                onChange={(e) => changeCopies(Number(e.target.value))}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => changeCopies(printQty + 1)}
                                                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)] rounded-xl transition-colors font-bold text-lg touch-manipulation"
                                                aria-label={t('warehouse.increaseQuantity')}
                                            >+</button>
                                        </div>
                                    </div>

                                    <div className="flex min-w-0 flex-1 flex-wrap gap-2 sm:gap-3">
                                        <button
                                            type="button"
                                            disabled={!matchedProduct || isPrinting}
                                            onClick={() => setIsPreviewOpen(true)}
                                            className="ui-btn ui-btn-secondary flex min-h-11 min-w-0 w-full items-center justify-center gap-2 text-sm sm:w-auto disabled:opacity-50"
                                        >
                                            <Eye size={16} className={searchSku.trim() ? "text-[var(--theme-accent)]" : ""} />
                                            <span>{t('warehouse.quickPreviewButton')}</span>
                                        </button>
                                        <button
                                            disabled={!matchedProduct || isPrinting}
                                            onClick={handlePrintProduct}
                                            className="ui-btn ui-btn-primary flex min-h-11 min-w-0 w-full flex-1 items-center justify-center gap-2 text-sm sm:w-auto disabled:opacity-50"
                                        >
                                            <Printer size={18} />
                                            <span>{t('warehouse.printProductBarcodeButton', { format: labelFormat === 'QR' ? t('warehouse.qrCodeFormat') : t('warehouse.barcodeFormat') })}</span>
                                        </button>
                                    </div>
                                </div>

                                <div className="flex min-w-0 items-start gap-3 text-sm text-[var(--theme-text-secondary)]">
                                    <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                                    <p className="min-w-0 break-words leading-relaxed">
                                        {t('warehouse.labelsTipsNotice')}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* QUICK PREVIEW MODAL */}
            <BarcodeLabelPreviewModal
                isOpen={isPreviewOpen}
                onClose={() => setIsPreviewOpen(false)}
                previewData={activePreviewData}
                quantity={labelMode === 'PRODUCT' ? printQty : 1}
                onQuantityChange={labelMode === 'PRODUCT' ? changeCopies : undefined}
                isPrinting={isPrinting}
                onFormatChange={setLabelFormat}
                buildOutput={buildPreviewOutput}
                onPrint={outputHtml => { void print(async () => outputHtml); }}
            />
        </div>
    );
};
