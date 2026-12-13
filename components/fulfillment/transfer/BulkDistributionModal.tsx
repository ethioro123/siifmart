import { DistributionSummary } from './components/DistributionSummary';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Truck, RotateCcw, X, Layers, AlertTriangle } from 'lucide-react';
import { Product, Site, User } from '../../../types';
import { useData } from '../../../contexts/DataContext';
import { logisticsZonesService } from '../../../services/supabase.service';
import { logger } from '../../../utils/logger';
import { SingleProductAllocation } from './components/SingleProductAllocation';
import { WaveDistributionAllocations } from './components/WaveDistributionAllocations';
import { buildTransferLineItem } from './transferQuantity';
import { useLanguage } from '../../../contexts/LanguageContext';

interface BulkDistributionModalProps {
    isOpen: boolean;
    onClose: () => void;
    sites: Site[];
    products: Product[];
    allProducts: Product[];
    user: User | null;
    activeSite: Site | null;
    wmsJobsService: any;
    addNotification: (type: any, message: string) => void;
    refreshData: () => Promise<void>;
    logSystemEvent: (event: string, details: string, user: string, module: string) => void;
    renderTabs: () => React.ReactNode;
}

export const BulkDistributionModal: React.FC<BulkDistributionModalProps> = ({
    isOpen,
    onClose,
    sites,
    products,
    allProducts,
    user,
    activeSite,
    wmsJobsService,
    addNotification,
    refreshData,
    logSystemEvent,
    renderTabs
}) => {
    const { t } = useLanguage();
    const { settings } = useData();
    const isRestricted = !['group_ceo', 'country_managing_director'].includes(user?.role || '') && !!user?.siteId;
    const submitLock = useRef(false);
    const [gridRevision, setGridRevision] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [logisticsZones, setLogisticsZones] = useState<any[]>([]);

    // --- STATE ---
    const [bulkDistributionMode, setBulkDistributionMode] = useState<'single' | 'wave'>('wave');
    const [bulkDistributionSourceSite, setBulkDistributionSourceSite] = useState('');
    const [bulkDistributionProductId, setBulkDistributionProductId] = useState('');
    const [isSearchingProduct, setIsSearchingProduct] = useState(false);
    const [bulkDistributionAllocations, setBulkDistributionAllocations] = useState<{ storeId: string; quantity: number }[]>([]);
    const [waveProducts, setWaveProducts] = useState<{ productId: string; allocations: { storeId: string; quantity: number }[] }[]>([]);

    useEffect(() => {
        if (isOpen) {
            setBulkDistributionSourceSite(isRestricted ? (user?.siteId || '') : (activeSite?.id || ''));
            setBulkDistributionProductId('');
            setBulkDistributionAllocations([]);
            setWaveProducts([]);
            setBulkDistributionMode('wave');

            // Fetch logistics zones
            const fetchZones = async () => {
                try {
                    const zones = await logisticsZonesService.getAll();
                    setLogisticsZones(zones);
                } catch (err) {
                    logger.error('BulkDistributionModal', 'Failed to fetch logistics zones:', err);
                }
            };
            fetchZones();
        }
    }, [isOpen, activeSite, user, isRestricted]);

    const sourceSiteObj = sites.find(s => s.id === (bulkDistributionSourceSite || activeSite?.id));

    const getZoneName = (zoneId?: string) => {
        if (!zoneId) return 'Unassigned / Free Zone';
        const zone = logisticsZones.find(z => z.id === zoneId);
        return zone ? zone.name : 'Loading...';
    };

    const getCrossZoneStores = () => {
        if (!settings?.enforceRegionalZoning || !sourceSiteObj) return [];
        const sourceZone = sourceSiteObj.logisticsZoneId || '';

        if (bulkDistributionMode === 'single') {
            return bulkDistributionAllocations
                .filter(alloc => alloc.quantity > 0)
                .map(alloc => sites.find(s => s.id === alloc.storeId))
                .filter((s): s is Site => !!s && (s.logisticsZoneId || '') !== sourceZone);
        } else {
            const storeIds = new Set<string>();
            waveProducts.forEach(wp => {
                wp.allocations.forEach(alloc => {
                    if (alloc.quantity > 0) {
                        storeIds.add(alloc.storeId);
                    }
                });
            });
            return Array.from(storeIds)
                .map(id => sites.find(s => s.id === id))
                .filter((s): s is Site => !!s && (s.logisticsZoneId || '') !== sourceZone);
        }
    };

    const crossZoneStores = getCrossZoneStores();
    const isCrossZone = crossZoneStores.length > 0;

    const handleCreateDistribution = async () => {
        const actualSourceSite = bulkDistributionSourceSite || activeSite?.id;

        const source = sites.find(site => site.id === actualSourceSite);
        const allocations = bulkDistributionMode === 'single' ? bulkDistributionAllocations : waveProducts.flatMap(row => row.allocations);
        if (!source || !['Warehouse', 'Distribution Center'].includes(source.type) || source.country !== activeSite?.country || allocations.some(a => !Number.isFinite(a.quantity) || a.quantity < 0 || (a.quantity > 0 && !sites.some(site => site.id === a.storeId && site.type === 'Store' && site.country === source.country && site.id !== source.id)))) {
            addNotification('alert', 'Choose a source and destination stores in the active country, with valid non-negative quantities.');
            return;
        }

        if (!allocations.length || (bulkDistributionMode === 'single' && allocations.some(a => a.quantity <= 0)) ||
            (bulkDistributionMode === 'wave' && waveProducts.some(row => !row.allocations.some(a => a.quantity > 0)))) {
            addNotification('alert', 'Enter at least one positive store quantity for each product. Blank or zero cells receive nothing; remove products you do not want to distribute.');
            return;
        }

        const canOverrideZoning = ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'country_operations_director', 'country_supply_chain_director'].includes(user?.role || '');
        if (settings?.enforceRegionalZoning && !canOverrideZoning) {
            if (isCrossZone) {
                addNotification('alert', 'Cross-zone distribution is restricted. Stores can only receive stock from warehouses in the same Logistics Zone.');
                return;
            }
        }

        const selectedProduct = bulkDistributionMode === 'single'
            ? allProducts.find(p => p.id === bulkDistributionProductId) || products.find(p => p.id === bulkDistributionProductId)
            : undefined;
        const sourceProductFor = (productId: string) => {
            const selected = allProducts.find(p => p.id === productId) || products.find(p => p.id === productId);
            if (selected && (selected.siteId || selected.site_id) === actualSourceSite) return selected;
            return allProducts.find(p => p.sku === selected?.sku && (p.siteId || p.site_id) === actualSourceSite)
                || products.find(p => p.sku === selected?.sku && (p.siteId || p.site_id) === actualSourceSite)
                || selected;
        };
        if (bulkDistributionMode === 'single') {
            const sourceProduct = sourceProductFor(bulkDistributionProductId) || selectedProduct;
            const total = bulkDistributionAllocations.reduce((sum, allocation) => sum + allocation.quantity, 0);
            if (!sourceProduct || total <= 0 || total > (sourceProduct.stock || 0) + 1e-9) {
                addNotification('alert', 'Enter a distribution quantity within the available source stock.');
                return;
            }
        } else {
            if (!waveProducts.some(waveProduct => waveProduct.allocations.some(allocation => allocation.quantity > 0))) {
                addNotification('alert', 'Enter at least one product quantity to create a distribution wave.');
                return;
            }
            const overAllocated = waveProducts.some(waveProduct => {
                const sourceProduct = sourceProductFor(waveProduct.productId);
                const total = waveProduct.allocations.reduce((sum, allocation) => sum + allocation.quantity, 0);
                return !sourceProduct || total > (sourceProduct.stock || 0) + 1e-9;
            });
            if (overAllocated) {
                addNotification('alert', 'A wave allocation exceeds the available source stock for a product.');
                return;
            }
        }

        if (submitLock.current) return;
        submitLock.current = true;
        setIsSubmitting(true);
        try {
            let createdJobs = 0;
            if (bulkDistributionMode === 'single') {
                const selectedProduct = allProducts.find(p => p.id === bulkDistributionProductId) || products.find(p => p.id === bulkDistributionProductId);
                const product = sourceProductFor(bulkDistributionProductId);
                for (const allocation of bulkDistributionAllocations) {
                    if (allocation.quantity > 0) {
                        const transferLineItem = buildTransferLineItem(product, allocation.quantity);
                        const transferJob: any = {
                            id: `DIST-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
                            siteId: actualSourceSite,
                            site_id: actualSourceSite,
                            sourceSiteId: actualSourceSite,
                            source_site_id: actualSourceSite,
                            destSiteId: allocation.storeId,
                            dest_site_id: allocation.storeId,
                            type: 'TRANSFER',
                            status: 'Pending',
                            priority: 'Normal',
                            location: 'Bulk Distribution',
                            assignedTo: '',
                            items: 1,
                            lineItems: [transferLineItem],
                            orderRef: `${Date.now()}`,
                            transferStatus: 'Requested',
                            requestedBy: user?.name || 'System',
                            jobNumber: undefined
                        };

                        await wmsJobsService.create(transferJob);
                        createdJobs++;
                    }
                }
            } else {
                // Wave Implementation
                const storeAllocations: Record<string, { productId: string; quantity: number }[]> = {};
                for (const wp of waveProducts) {
                    for (const alloc of wp.allocations) {
                        if (alloc.quantity > 0) {
                            if (!storeAllocations[alloc.storeId]) storeAllocations[alloc.storeId] = [];
                            storeAllocations[alloc.storeId].push({ productId: wp.productId, quantity: alloc.quantity });
                        }
                    }
                }

                const sourceSiteObj = sites.find(s => s.id === actualSourceSite);
                const siteCountry = sourceSiteObj?.country || (sourceSiteObj as any)?.country_code || activeSite?.country || (activeSite as any)?.country_code || 'ET';

                for (const [storeId, items] of Object.entries(storeAllocations)) {
                    const transferJob: any = {
                        id: `WAVE-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
                        siteId: actualSourceSite,
                        site_id: actualSourceSite,
                        sourceSiteId: actualSourceSite,
                        source_site_id: actualSourceSite,
                        destSiteId: storeId,
                        dest_site_id: storeId,
                        type: 'TRANSFER',
                        status: 'Pending',
                        priority: 'Normal',
                        location: 'Wave Distribution',
                        assignedTo: '',
                        countryCode: siteCountry,
                        country_code: siteCountry,
                        items: items.length,
                        lineItems: items.map(item => {
                            const product = sourceProductFor(item.productId);
                            return buildTransferLineItem(product, item.quantity);
                        }),
                        orderRef: `${Date.now()}`,
                        transferStatus: 'Requested',
                        requestedBy: user?.name || 'System',
                        jobNumber: undefined
                    };

                    await wmsJobsService.create(transferJob);
                    createdJobs++;
                }
            }

            logSystemEvent(
                'Bulk Distribution Created',
                `Created ${createdJobs} distribution transfers. Mode: ${bulkDistributionMode}`,
                user?.name || 'System',
                'Inventory'
            );

            addNotification('success', `Submitted ${createdJobs} distribution transfers for warehouse manager approval.`);
            onClose();
            setBulkDistributionAllocations([]);
            setWaveProducts([]);
            refreshData();
        } catch (e) {
            logger.error('BulkDistributionModal', 'caught error', e as Error);
            addNotification('alert', 'Distribution submission did not finish. Check existing transfer requests before retrying.');
        } finally {
            submitLock.current = false;
            setIsSubmitting(false);
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isSubmitting) onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose, isSubmitting]);

    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[color-mix(in_srgb,var(--theme-overlay)_80%,transparent)] p-3 sm:p-4 md:p-6 lg:p-8 animate-in fade-in duration-200">
            <div className="w-full h-full max-w-[1700px] max-h-[96dvh] md:max-h-[92dvh] flex flex-col">
                <div role="dialog" aria-modal="true" aria-labelledby="bulk-distribution-title" aria-busy={isSubmitting} className="flex-1 min-h-0 bg-[var(--theme-bg-card)] rounded-2xl md:rounded-3xl border border-[var(--theme-border)] shadow-2xl flex flex-col overflow-hidden relative">
                    <div className="p-3.5 sm:p-4 md:p-5 border-b border-[var(--theme-border)] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[var(--theme-bg-subtle)] shrink-0">
                        <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                                <h2 id="bulk-distribution-title" className="text-base sm:text-lg md:text-xl font-bold text-[var(--theme-text-primary)] flex items-center gap-2 tracking-tight">
                                    <Layers className="text-primary shrink-0" size={20} />
                                    <span className="break-words">{t('warehouse.bulkDistributionTitle')}</span>
                                </h2>
                                <p className="text-[var(--theme-text-secondary)] text-xs sm:text-sm leading-relaxed mt-1 break-words">
                                    {t('warehouse.bulkDistributionSubtitle')}
                                </p>
                            </div>
                            <button
                                onClick={onClose} disabled={isSubmitting}
                                aria-label="Close Modal"
                                className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)] rounded-xl text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors border border-[var(--theme-border)] shadow-xs touch-manipulation shrink-0"
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="flex items-center gap-3 w-full md:w-auto">
                            <div className="flex-1 md:flex-none w-full">
                                {renderTabs()}
                            </div>
                            <button
                                onClick={onClose} disabled={isSubmitting}
                                aria-label="Close Modal"
                                className="hidden md:flex min-h-[44px] min-w-[44px] items-center justify-center bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)] rounded-xl text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors border border-[var(--theme-border)] shadow-xs touch-manipulation shrink-0"
                            >
                                <X size={16} />
                            </button>
                        </div>
                    </div>

                    <fieldset disabled={isSubmitting} className="min-w-0 min-h-0 p-4 sm:p-6 space-y-5 overflow-y-auto flex-1 custom-scrollbar"><legend className="sr-only">Distribution allocation</legend>
                        {/* Mode Selection */}
                        <div className="flex flex-wrap gap-2 mb-2">
                            <button
                                aria-pressed={bulkDistributionMode === 'single'} disabled={isSubmitting} onClick={() => setBulkDistributionMode('single')}
                                className={`min-h-[44px] px-3 py-2 rounded-xl border transition-all text-left touch-manipulation ${bulkDistributionMode === 'single'
                                    ? 'bg-[var(--theme-bg-card)] border-[var(--theme-accent)] text-[var(--theme-text-primary)] ring-1 ring-[var(--theme-accent)]'
                                    : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] hover:bg-[var(--theme-bg-card)]'
                                    }`}
                            >
                                <div className="text-sm font-bold text-[var(--theme-text-primary)] mb-1">{t('warehouse.singleProductMode')}</div>

                            </button>
                            <button
                                aria-pressed={bulkDistributionMode === 'wave'} disabled={isSubmitting} onClick={() => setBulkDistributionMode('wave')}
                                className={`min-h-[44px] px-3 py-2 rounded-xl border transition-all text-left touch-manipulation ${bulkDistributionMode === 'wave'
                                    ? 'bg-[var(--theme-bg-card)] border-[var(--theme-accent)] text-[var(--theme-text-primary)] ring-1 ring-[var(--theme-accent)]'
                                    : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] hover:bg-[var(--theme-bg-card)]'
                                    }`}
                            >
                                <div className="text-sm font-bold text-[var(--theme-text-primary)] mb-1">{t('warehouse.multipleProductsMode')}</div>

                            </button>
                        </div>

                        {/* Source Selection */}
                        <div className="bg-[var(--theme-bg-subtle)] p-4 rounded-xl border border-[var(--theme-border)]">
                            <label htmlFor="source-warehouse-select" className="block text-xs font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider mb-2">{t('warehouse.distributionSource')}</label>
                            <select
                                id="source-warehouse-select"
                                value={bulkDistributionSourceSite}
                                onChange={(e) => {
                                    setBulkDistributionSourceSite(e.target.value);
                                    setBulkDistributionProductId('');
                                    setBulkDistributionAllocations([]);
                                    setWaveProducts([]);
                                }}
                                className={`w-full min-h-[44px] bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-sm focus:outline-none touch-manipulation ${
                                    isRestricted
                                        ? 'text-[var(--theme-text-secondary)] opacity-60 cursor-not-allowed'
                                        : 'text-[var(--theme-text-primary)] focus:border-primary'
                                }`}
                                aria-label="Select Distribution Source"
                                disabled={isRestricted || isSubmitting}
                            >
                                {isRestricted ? (
                                    <option value={activeSite?.id || bulkDistributionSourceSite}>{activeSite?.name || 'Current Site'}</option>
                                ) : (
                                    <>
                                        <option value="">{t('warehouse.selectDistributionSource')}</option>
                                        {sites.filter(site => ['Warehouse', 'Distribution Center'].includes(site.type) && site.country === activeSite?.country).map(site => (
                                            <option key={site.id} value={site.id}>{site.name} ({site.type})</option>
                                        ))}
                                    </>
                                )}
                            </select>
                        </div>

                        {isCrossZone && settings?.enforceRegionalZoning && ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'country_operations_director', 'country_supply_chain_director'].includes(user?.role || '') && (
                             <div className="bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] p-4 rounded-xl flex items-start gap-3">
                                 <AlertTriangle className="shrink-0 mt-0.5 text-[var(--theme-status-warning-text)]" size={18} />
                                 <div>
                                     <h4 className="font-bold text-sm text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)]">Cross-Zone Allocation Override</h4>
                                     <p className="text-xs mt-1 text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] leading-relaxed">
                                         You are distributing stock from <span className="font-bold text-[var(--theme-text-primary)]">{getZoneName(sourceSiteObj?.logisticsZoneId)}</span> to stores in different Logistics Zones: {crossZoneStores.map(s => `${s.name} (${getZoneName(s.logisticsZoneId)})`).join(', ')}. Emergency leadership authorization active.
                                     </p>
                                 </div>
                             </div>
                        )}

                        {/* Single Mode Content */}
                        {bulkDistributionMode === 'single' && (
                            <SingleProductAllocation
                                isSearchingProduct={isSearchingProduct}
                                setIsSearchingProduct={setIsSearchingProduct}
                                allProducts={allProducts}
                                products={products}
                                bulkDistributionProductId={bulkDistributionProductId}
                                setBulkDistributionProductId={setBulkDistributionProductId}
                                bulkDistributionSourceSite={bulkDistributionSourceSite}
                                activeSite={activeSite}
                                sites={sites}
                                settings={settings}
                                user={user}
                                sourceSiteObj={sourceSiteObj}
                                bulkDistributionAllocations={bulkDistributionAllocations}
                                setBulkDistributionAllocations={setBulkDistributionAllocations}
                            />
                        )}

                        {/* Wave Mode Content */}
                        {bulkDistributionMode === 'wave' && (
                            <WaveDistributionAllocations key={`${bulkDistributionSourceSite}:${gridRevision}`}
                                isSearchingProduct={isSearchingProduct}
                                setIsSearchingProduct={setIsSearchingProduct}
                                allProducts={allProducts}
                                products={products}
                                bulkDistributionSourceSite={bulkDistributionSourceSite}
                                activeSite={activeSite}
                                sites={sites}
                                settings={settings}
                                user={user}
                                sourceSiteObj={sourceSiteObj}
                                waveProducts={waveProducts}
                                setWaveProducts={setWaveProducts}
                            />
                        )}
                    </fieldset>

                    <details className="px-4 pb-3 shrink-0 max-h-[25dvh] overflow-y-auto"><summary className="min-h-[44px] cursor-pointer flex items-center text-sm text-[var(--theme-text-secondary)]">Review allocation details</summary><DistributionSummary rows={bulkDistributionMode === 'single' ? [{ productId: bulkDistributionProductId, allocations: bulkDistributionAllocations }] : waveProducts} products={[...allProducts, ...products].filter(p => (p.siteId || p.site_id) === bulkDistributionSourceSite)} sites={sites} /></details>
                    <div className="p-4 md:p-5 border-t border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] flex flex-wrap gap-3 justify-end items-center">
                        <div className="mr-auto w-full sm:w-auto text-xs text-[var(--theme-text-secondary)] font-mono font-medium">
                            {bulkDistributionMode === 'single'
                                ? `${bulkDistributionAllocations.filter(a => a.quantity > 0).length} stores targeted`
                                : `${waveProducts.length} items in wave`
                            }
                        </div>
                        <button
                            onClick={() => {
                                setBulkDistributionAllocations([]);
                                setWaveProducts([]);
                                setGridRevision(previous => previous + 1);
                            }}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)] rounded-xl transition-colors border border-[var(--theme-border)] touch-manipulation"
                            disabled={isSubmitting} aria-label="Reset allocations" title="Reset Form"
                        >
                            <RotateCcw size={18} />
                        </button>
                        <button
                            onClick={handleCreateDistribution}
                            disabled={isSubmitting || (bulkDistributionMode === 'single'
                                ? (!bulkDistributionProductId || bulkDistributionAllocations.filter(a => a.quantity > 0).length === 0)
                                : (waveProducts.length === 0 || !waveProducts.some(wp => wp.allocations.some(a => a.quantity > 0))))
                            }
                            className={`min-h-[44px] px-6 py-2.5 rounded-xl font-bold uppercase tracking-wider transition-all flex items-center gap-2 text-xs shadow-xs touch-manipulation ${((bulkDistributionMode === 'single' && bulkDistributionProductId && bulkDistributionAllocations.filter(a => a.quantity > 0).length > 0) ||
                                (bulkDistributionMode === 'wave' && waveProducts.length > 0 && waveProducts.some(wp => wp.allocations.some(a => a.quantity > 0))))
                                ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)] hover:opacity-90 active:scale-95 cursor-pointer'
                                : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] opacity-50 cursor-not-allowed border border-[var(--theme-border)]'
                                }`}
                        >
                            <Truck size={16} />
                            {isSubmitting ? t('warehouse.submittingRequests') : t('warehouse.submitForApproval')}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};
