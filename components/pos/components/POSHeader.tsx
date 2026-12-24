import { PriceUpdatesModal } from '../modals/PriceUpdatesModal';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Search, ArrowRight, X, Link,
    RefreshCw, WifiOff, CloudOff, CheckCircle, SlidersHorizontal, Store
} from 'lucide-react';
import { usePOS } from '../POSContext';
import { useData } from '../../../contexts/DataContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import Button from '../../shared/Button';
import { native } from '../../../utils/native';

import { CyberClock } from '../../dashboard/widgets/CyberClock';
import type { Country } from '../../../utils/localization';

interface POSHeaderProps {
    setIsFilterPanelOpen: (open: boolean) => void;
    activeFiltersCount: number;
}

export const POSHeader: React.FC<POSHeaderProps> = ({ setIsFilterPanelOpen, activeFiltersCount }) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const {
        searchTerm,
        setSearchTerm,
        searchInputRef,
        handleSearchKeyDown,
        handleScanProduct,
        unknownBarcode,
        setUnknownBarcode,
        setCapturedBarcodeForModal,
        setIsUnknownBarcodeModalOpen,
    } = usePOS();

    const { triggerSync, posSyncStatus, posPendingSyncCount, posLatencyMs, settings, activeSite, effectiveCountry } = useData();
    const activeCountry = (activeSite?.country || effectiveCountry || settings?.country || 'ET') as Country;

    // Helper to check for Neutralino (native app mode)
    const isNativeApp = typeof window !== 'undefined' && (window as any).Neutralino;

    return (
        <div className="flex items-center gap-2.5 sm:gap-3">
            <button
                type="button"
                onClick={() => navigate('/')}
                title={t('pos.exitDashboard')}
                aria-label="Exit to Dashboard"
                className="hidden lg:flex min-h-11 min-w-11 items-center justify-center p-2.5 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border-subtle)] rounded-xl text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] transition-colors group shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
            >
                <div className="w-5 h-5 text-[var(--theme-text-secondary)] group-hover:text-[var(--theme-text-primary)] flex items-center justify-center transition-colors">
                    <ArrowLeft size={16} />
                </div>
            </button>
            <div className="flex-1 flex flex-col gap-1.5 min-w-0 relative">
                {/* Mobile & Desktop Location Header */}
                <div className="flex items-center justify-between gap-2 px-1 py-1 text-sm leading-tight">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                        <Store size={13} className="text-[var(--theme-text-secondary)] shrink-0" />
                        <span className="font-medium text-[var(--theme-text-secondary)] text-xs shrink-0">
                            {t('pos.storeLocation') || 'Store'}:
                        </span>
                        <span className="font-semibold text-[var(--theme-text-primary)] truncate">
                            {activeSite?.name || 'Central Store'}
                        </span>
                    </div>
                    <span className="text-xs text-[var(--theme-text-secondary)] shrink-0 px-1.5">
                        {activeSite?.code || 'REG-01'}
                    </span>
                </div>

                <div className="flex min-h-11 items-center bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-3.5 py-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--theme-border-focus)] transition-colors group">
                    <div className="w-5 h-5 text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0 group-focus-within:text-[var(--theme-accent)] transition-colors">
                        <Search size={16} />
                    </div>
                    <input
                        ref={searchInputRef}
                        type="text"
                        aria-label={t('pos.searchProducts')}
                        placeholder={t('pos.searchProducts')}
                        onFocus={(e) => {
                            const target = e.currentTarget;
                            setTimeout(() => {
                                target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
                            }, 150);
                        }}
                        className="bg-transparent border-none ml-2.5 flex-1 text-[var(--theme-text-primary)] outline-none placeholder-[var(--theme-text-secondary)] font-medium text-base min-w-0 tracking-tight scroll-mt-20 scroll-mb-20"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        onKeyDown={handleSearchKeyDown}
                    />
                    {searchTerm.trim() ? (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchTerm('');
                                searchInputRef.current?.focus({ preventScroll: true });
                            }}
                            className="ml-1.5 min-h-11 min-w-11 rounded-full hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                            aria-label={t('pos.labelClearSearch')}
                        >
                            <X size={14} />
                        </button>
                    ) : null}

                </div>

                {/* Unknown Barcode Alert */}
                {unknownBarcode && (
                    <div role="alert" className="absolute left-0 right-0 top-full mt-2 z-50">
                        <div className="bg-[var(--theme-bg-overlay)] border border-[var(--theme-status-warning-border)] rounded-2xl p-4 shadow-lg animate-in fade-in slide-in-from-top-2">
                            <button
                                type="button"
                                onClick={() => setUnknownBarcode('')}
                                className="absolute top-2 right-2 min-h-11 min-w-11 flex items-center justify-center rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                                aria-label="Dismiss"
                            >
                                <X size={16} />
                            </button>
                            <div className="flex flex-col items-center gap-3">
                                <div className="text-center">
                                    <p className="text-[var(--theme-status-warning-text)] text-sm font-semibold mb-1">{t('pos.unknownBarcodeDetected')}</p>
                                    <p className="text-[var(--theme-text-primary)] text-xl  font-bold tracking-wider">{unknownBarcode}</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setUnknownBarcode('')}
                                        className="min-h-11 px-3.5 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] rounded-xl text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                                    >
                                        {t('pos.dismiss')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCapturedBarcodeForModal(unknownBarcode);
                                            setIsUnknownBarcodeModalOpen(true);
                                        }}
                                        className="min-h-11 px-3.5 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] hover:bg-[var(--theme-primary-hover)] rounded-xl text-sm font-semibold flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                                    >
                                        <Link size={13} />
                                        {t('pos.linkBarcode')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Advanced Filter & Sort Button */}
            <button
                type="button"
                onClick={() => setIsFilterPanelOpen(true)}
                aria-label={`Filter and sort${activeFiltersCount ? `, ${activeFiltersCount} active` : ''}`}
                className="relative min-h-11 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border-strong)] rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] transition-all flex items-center gap-2 shrink-0 tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
            >
                <div className="w-5 h-5 text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                    <SlidersHorizontal size={14} />
                </div>
                <span className="hidden sm:inline">{t('pos.filterAndSort')}</span>
                {activeFiltersCount > 0 && (
                    <span className="w-5 h-5 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] rounded-full flex items-center justify-center text-xs font-bold">
                        {activeFiltersCount}
                    </span>
                )}
            </button>

            {/* Product & Price Updates Notice */}
            <PriceUpdatesModal />

            {/* Sync Status Badge */}
            <div className="hidden md:block shrink-0">
                <button
                    type="button"
                    onClick={() => triggerSync()}
                    aria-label={`Sync point of sale${posSyncStatus === 'offline' ? ', offline' : posSyncStatus === 'syncing' ? ', syncing' : (posPendingSyncCount || 0) > 0 ? `, ${posPendingSyncCount} pending` : ', online'}`}
                    className={`min-h-11 flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-all tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${posSyncStatus === 'offline' ? 'bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)]' :
                        posSyncStatus === 'syncing' ? 'bg-[var(--theme-status-info-bg)] border-[var(--theme-status-info-border)] text-[var(--theme-status-info-text)]' :
                            (posPendingSyncCount || 0) > 0 ? 'bg-[var(--theme-status-warning-bg)] border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)]' :
                                'bg-[var(--theme-bg-subtle)] border-[var(--theme-border-subtle)] text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)]'
                         }`}
                    title={posLatencyMs ? `Server Latency: ${posLatencyMs}ms (Click to force sync)` : 'Click to force sync'}
                >
                    {posSyncStatus === 'syncing' ? (
                        <RefreshCw size={13} className="animate-spin text-[var(--theme-status-info-text)]" />
                    ) : posSyncStatus === 'offline' ? (
                        <WifiOff size={13} className="text-[var(--theme-status-danger-text)]" />
                    ) : (posPendingSyncCount || 0) > 0 ? (
                        <CloudOff size={13} className="text-[var(--theme-status-warning-text)]" />
                    ) : (
                        <span className="w-2 h-2 rounded-full bg-[var(--theme-status-success-text)]" />
                    )}
                    <span className="hidden lg:inline text-xs font-medium">
                        {posSyncStatus === 'offline' ? t('pos.offline') :
                            posSyncStatus === 'syncing' ? t('pos.syncing') :
                                (posPendingSyncCount || 0) > 0 ? t('pos.syncPending') :
                                    posLatencyMs ? `${posLatencyMs}ms` : t('pos.online')}
                        {((posPendingSyncCount || 0) > 0) && ` (${posPendingSyncCount})`}
                    </span>
                </button>
            </div>

            {/* Sovereign Terminal Clock */}
            <div className="hidden xl:flex items-center shrink-0">
                <CyberClock country={activeCountry} compact showCalendar={false} />
            </div>


        </div>
    );
};
