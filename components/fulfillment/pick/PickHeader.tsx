import React from 'react';
import { Package, Search } from 'lucide-react';
import { FulfillmentHeaderMetrics } from '../FulfillmentHeaderMetrics';

interface PickHeaderProps {
    pendingCount: number;
    inProgressCount: number;
    completedCount: number;
    viewMode: 'Process' | 'History';
    setViewMode: (val: 'Process' | 'History') => void;
    t: (key: string) => string;
    pickSearch: string;
    setPickSearch: (val: string) => void;
}

export const PickHeader: React.FC<PickHeaderProps> = ({
    pendingCount,
    inProgressCount,
    completedCount,
    viewMode,
    setViewMode,
    t,
    pickSearch,
    setPickSearch
}) => {
    return (
        <div className="ui-panel p-3 sm:p-5 mb-2 sm:mb-4 sticky top-0 z-20">
            <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-2 sm:gap-6">
                {/* Title Section — hidden on mobile to maximize active job screen real estate */}
                <div className="hidden sm:flex items-center gap-3.5 sm:gap-4 min-w-0 w-full sm:w-auto">
                    <div className="w-11 h-11 rounded-xl bg-[var(--theme-bg-subtle)] flex items-center justify-center text-[var(--theme-text-secondary)] shrink-0">
                        <Package size={24} strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h3 className="text-xl font-semibold text-[var(--theme-text-primary)] tracking-tight leading-tight truncate">
                            {t('warehouse.pickQueue')}
                        </h3>
                        <div className="flex items-center gap-2">
                            <p className="text-sm text-[var(--theme-text-secondary)] truncate">
                                {t('warehouse.selectJobToAssign')}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Dashboard Controls */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 w-full xl:w-auto">
                    {/* View Switcher + Mobile Inline Dot Numbers */}
                    <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                        <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented shrink-0">
                            <button
                                type="button"
                                onClick={() => setViewMode('Process')}
                                aria-pressed={viewMode === 'Process'}
                                className="ui-segment"
                            >
                                {t('warehouse.process') || 'Queue'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('History')}
                                aria-pressed={viewMode === 'History'}
                                className="ui-segment"
                            >
                                {t('warehouse.history')}
                            </button>
                        </div>

                        {/* Mobile Inline Dot Numbers */}
                        <div className="flex sm:hidden items-center gap-1.5 px-2 py-1 bg-[var(--theme-bg-subtle)] rounded-lg text-xs tabular-nums shrink-0">
                            <span className="inline-flex items-center gap-1 text-[var(--theme-accent)] font-bold" title={t('warehouse.inProgress') || 'Active jobs'}>
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-accent)] animate-pulse" />{inProgressCount}
                            </span>
                        </div>
                    </div>

                    {/* Search Hub */}
                    <div className="relative flex-1 xl:w-72 lg:w-80 min-w-0">
                        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" />
                        <input
                            type="text"
                            placeholder={`${t('warehouse.searchByIdOrOrder')}`}
                            aria-label={t('warehouse.searchByIdOrOrder')}
                            title={t('warehouse.searchByIdOrOrder')}
                            value={pickSearch}
                            onChange={(e) => setPickSearch(e.target.value)}
                            onFocus={(e) => {
                                const target = e.currentTarget;
                                setTimeout(() => {
                                    target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
                                }, 150);
                            }}
                            className="ui-input w-full pl-9 sm:pl-10 pr-4 min-h-11 scroll-mt-20 scroll-mb-20"
                        />
                    </div>

                    {/* Desktop Stats Dashboard */}
                    <FulfillmentHeaderMetrics
                        pending={pendingCount}
                        active={inProgressCount}
                        completed={completedCount}
                        labels={{
                            pending: t('warehouse.pending'),
                            active: t('warehouse.inProgress'),
                            completed: t('warehouse.completed')
                        }}
                    />
                </div>
            </div>
        </div>
    );
};
