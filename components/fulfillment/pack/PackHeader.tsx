import React from 'react';
import { Package, Filter, ChevronDown, CheckCircle, AlertTriangle, Clock, List, Search, X, ScanLine, Loader2 } from 'lucide-react';
import { SortDropdown } from '../../shared';
import { FulfillmentHeaderMetrics } from '../FulfillmentHeaderMetrics';

interface PackHeaderProps {
    viewMode: 'Process' | 'History';
    setViewMode: (val: 'Process' | 'History') => void;
    packJobFilter: 'all' | 'pending' | 'in-progress' | 'completed';
    setPackJobFilter: (val: 'all' | 'pending' | 'in-progress' | 'completed') => void;
    isPackFilterDropdownOpen: boolean;
    setIsPackFilterDropdownOpen: (val: boolean) => void;
    packSortBy: 'priority' | 'date' | 'items';
    setPackSortBy: (val: 'priority' | 'date' | 'items') => void;
    isPackSortDropdownOpen: boolean;
    setIsPackSortDropdownOpen: (val: boolean) => void;
    filteredJobsCount?: {
        pending: number;
        active: number;
        completed?: number;
    };
    packSearch: string;
    setPackSearch: (val: string) => void;
    t: (key: string) => string;
    isScanning?: boolean;
    scanSuccess?: string;
    scanError?: string;
    onGlobalScan?: (code?: string) => Promise<void>;
}

export const PackHeader: React.FC<PackHeaderProps> = ({
    viewMode, setViewMode, packJobFilter, setPackJobFilter, isPackFilterDropdownOpen, setIsPackFilterDropdownOpen,
    packSortBy, setPackSortBy, isPackSortDropdownOpen, setIsPackSortDropdownOpen, packSearch, setPackSearch, t,
    filteredJobsCount, isScanning, scanSuccess, scanError, onGlobalScan
}) => {
    return (
        <div className="ui-panel p-3 sm:p-5 mb-2 sm:mb-4 sticky top-0 z-20">
            {/* Title row — hidden on mobile to maximize screen real estate */}
            <div className="hidden sm:flex items-center justify-between gap-4 mb-4">
                <div className="flex items-center gap-4">
                    <div className="w-11 h-11 rounded-xl bg-[var(--theme-bg-subtle)] flex items-center justify-center text-[var(--theme-text-secondary)] shrink-0">
                        <Package size={22} strokeWidth={1.75} />
                    </div>
                    <div>
                        <h2 className="text-xl font-semibold text-[var(--theme-text-primary)] tracking-tight">{t('warehouse.tabs.pack')}</h2>
                        <p className="text-sm text-[var(--theme-text-secondary)] mt-0.5">{t('warehouse.packDesc')}</p>
                    </div>
                </div>

                {filteredJobsCount && (
                    <FulfillmentHeaderMetrics
                        pending={filteredJobsCount.pending}
                        active={filteredJobsCount.active}
                        completed={filteredJobsCount.completed ?? 0}
                        labels={{
                            pending: t('warehouse.pending') || 'Pending',
                            active: t('warehouse.inProgress') || 'In Progress',
                            completed: t('warehouse.completed') || 'Completed'
                        }}
                    />
                )}
            </div>

            {/* Controls row */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 w-full min-w-0">
                <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 min-w-0 w-full sm:w-auto">
                    {/* View mode toggle */}
                    <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented min-w-0 max-w-full">
                        <button
                            type="button"
                            onClick={() => setViewMode('Process')}
                            aria-pressed={viewMode === 'Process'}
                            className="ui-segment cursor-pointer"
                        >
                            {t('warehouse.process')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('History')}
                            aria-pressed={viewMode === 'History'}
                            className="ui-segment cursor-pointer"
                        >
                            {t('warehouse.history')}
                        </button>
                    </div>

                    {/* Mobile Dot Numbers */}
                    {filteredJobsCount && (
                        <div className="flex sm:hidden items-center gap-1.5 px-2 py-1 bg-[var(--theme-bg-subtle)] rounded-lg text-xs tabular-nums shrink-0">
                            <span className="inline-flex items-center gap-1 text-[var(--theme-status-success-text)] font-bold" title={t('warehouse.activeLabel') || 'Active'}>
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-status-success-bg)] animate-pulse" />
                                {filteredJobsCount.active}
                            </span>
                        </div>
                    )}

                    {/* Filter dropdown */}
                    <div className="relative min-w-0 max-w-full">
                        <button
                            onClick={() => setIsPackFilterDropdownOpen(!isPackFilterDropdownOpen)}
                            type="button"
                            aria-expanded={isPackFilterDropdownOpen}
                            className="ui-action ui-action--secondary min-w-0 max-w-full cursor-pointer"
                        >
                            <Filter size={13} className={packJobFilter !== 'all' ? 'text-[var(--theme-accent)]' : 'text-[var(--theme-text-secondary)]'} />
                            <span className="min-w-0 whitespace-normal break-words text-left leading-tight">{packJobFilter === 'all' ? t('warehouse.allStatus') : packJobFilter === 'in-progress' ? t('warehouse.inProgress') : t(`warehouse.${packJobFilter}`)}</span>
                            <ChevronDown size={13} className={`transition-transform duration-200 text-[var(--theme-text-secondary)] ${isPackFilterDropdownOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {isPackFilterDropdownOpen && (
                            <>
                                <div className="fixed inset-0 z-[50]" onClick={() => setIsPackFilterDropdownOpen(false)} />
                                <div className="ui-popover absolute top-full left-0 mt-2 w-48 p-1.5 z-[51]">
                                    {['all', 'pending', 'in-progress', 'completed'].map(status => (
                                        <button
                                            key={status}
                                            onClick={() => { setPackJobFilter(status as any); setIsPackFilterDropdownOpen(false); }}
                                            aria-pressed={packJobFilter === status}
                                            className="ui-segment w-full justify-between cursor-pointer"
                                        >
                                            {status === 'all' ? t('warehouse.allStatus') : status === 'in-progress' ? t('warehouse.inProgress') : t(`warehouse.${status}`)}
                                            {packJobFilter === status && <CheckCircle size={14} />}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>

                    {/* Sort — desktop only */}
                    <div className="hidden md:block shrink-0">
                        <SortDropdown
                            label={t('warehouse.sortByLabel')}
                            options={[
                                { id: 'priority', label: t('warehouse.prioritySort'), icon: <AlertTriangle size={12} /> },
                                { id: 'date', label: t('warehouse.timeSort'), icon: <Clock size={12} /> },
                                { id: 'items', label: t('warehouse.itemPlural'), icon: <List size={12} /> }
                            ]}
                            value={packSortBy}
                            onChange={(val: any) => setPackSortBy(val)}
                            isOpen={isPackSortDropdownOpen}
                            setIsOpen={setIsPackSortDropdownOpen}
                        />
                    </div>
                </div>

                {/* Smart Unified Search & Barcode Scan Bar */}
                <div className="relative flex-1 min-w-0">
                    <div className="relative flex items-center w-full">
                        <div className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 flex items-center pointer-events-none shrink-0 z-10">
                            {isScanning ? (
                                <Loader2 size={16} className="text-[var(--theme-accent)] animate-spin" />
                            ) : scanSuccess ? (
                                <CheckCircle size={16} className="text-[var(--theme-status-success-text)]" />
                            ) : scanError ? (
                                <AlertTriangle size={16} className="text-[var(--theme-status-danger-text)]" />
                            ) : (
                                <ScanLine size={16} className="text-[var(--theme-accent)]" />
                            )}
                        </div>
                        <input
                            type="text"
                            placeholder={t('warehouse.packing.scanBarcodePrompt') || 'Scan barcode / job # or search SKU, order...'}
                            aria-label={t('warehouse.scanPrompt') || 'Scan barcode or search product, SKU, order'}
                            title={t('warehouse.scanPrompt') || 'Scan barcode or search product, SKU, order'}
                            value={packSearch}
                            onChange={(e) => setPackSearch(e.target.value)}
                            onFocus={(e) => {
                                const target = e.currentTarget;
                                setTimeout(() => {
                                    target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
                                }, 150);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    const val = packSearch.trim();
                                    if (val && onGlobalScan) {
                                        onGlobalScan(val);
                                    }
                                }
                            }}
                            autoComplete="off"
                            className={`ui-input w-full pl-10 font-medium min-h-[52px] scroll-mt-20 scroll-mb-20 ${
                                packSearch && onGlobalScan ? 'pr-32' : packSearch ? 'pr-14' : 'pr-3'
                            } ${
                                scanSuccess
                                    ? '!bg-[var(--theme-status-success-bg)] border-[var(--theme-status-success-border)]'
                                    : scanError
                                        ? '!bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)]'
                                        : ''
                            }`}
                        />
                        <div className="absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 shrink-0 z-10">
                            {packSearch && (
                                <button
                                    type="button"
                                    onClick={() => setPackSearch('')}
                                    aria-label={t('warehouse.clearSearch') || 'Clear search'}
                                    className="ui-action ui-action--ghost min-h-11 min-w-11 p-2 cursor-pointer"
                                >
                                    <X size={14} />
                                </button>
                            )}
                            {packSearch && onGlobalScan && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const val = packSearch.trim();
                                        if (val) onGlobalScan(val);
                                    }}
                                    disabled={isScanning}
                                    className="ui-action ui-action--primary min-h-11 px-3 cursor-pointer"
                                >
                                    {isScanning ? <Loader2 size={12} className="animate-spin" /> : <span>{t('warehouse.auxiliary.go') || 'Go'}</span>}
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Status Feedback Pill */}
                    {(scanSuccess || scanError) && (
                        <div role="status" className={`mt-2 px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-1.5 ${
                            scanSuccess
                                ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]'
                                : 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)]'
                        }`}>
                            {scanSuccess ? <CheckCircle size={13} className="shrink-0" /> : <AlertTriangle size={13} className="shrink-0" />}
                            <span className="truncate">{scanSuccess || scanError}</span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
