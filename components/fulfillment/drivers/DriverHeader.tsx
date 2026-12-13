import React from 'react';
import { RefreshCw, Truck } from 'lucide-react';
import type { Site, User } from '../../../types';

interface DriverHeaderProps {
    t: (key: string, params?: Record<string, string | number>) => string;
    user: User | null;
    employees: unknown[];
    activeSite: Site | null;
    viewMode: 'Active' | 'History';
    setViewMode: (mode: 'Active' | 'History') => void;
    isSubmitting: boolean;
    refreshData: () => Promise<void>;
    activeCount?: number;
    onDispatch?: () => void;
}

export const DriverHeader: React.FC<DriverHeaderProps> = ({
    t, user, activeSite, viewMode, setViewMode, isSubmitting,
    refreshData, activeCount, onDispatch,
}) => <header className="ui-panel md:sticky md:top-0 z-40 min-w-0 p-4 sm:p-5">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
            <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold text-[var(--theme-text-primary)]">
                <Truck size={20} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                <span className="min-w-0 break-words">{t('warehouse.driverHub.driverTitle')} {t('warehouse.driverHub.hubTitle')}</span>
            </h2>
            <p className="mt-1 text-sm text-[var(--theme-text-secondary)] break-words">
                {user?.name || t('warehouse.driverFallback')} · {activeSite?.name || t('warehouse.centralOpsArea')}
                {activeCount !== undefined && ` · ${t('warehouse.driverHub.activeCountSuffix', { count: activeCount })}`}
            </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
            {onDispatch && <button type="button" onClick={onDispatch} className="ui-action ui-action--secondary min-h-11 min-w-0 max-w-full text-sm break-words">{t('warehouse.driverHub.outboundDispatch')}</button>}
            <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented min-w-0 max-w-full">
                <button type="button" onClick={() => setViewMode('Active')} aria-pressed={viewMode === 'Active'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.driverHub.activeDeliveries')}</button>
                <button type="button" onClick={() => setViewMode('History')} aria-pressed={viewMode === 'History'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.driverHub.history')}</button>
            </div>
            <button type="button" onClick={() => void refreshData()} disabled={isSubmitting} className="ui-action ui-action--secondary min-h-11 text-sm disabled:opacity-50">
                <RefreshCw size={16} className={isSubmitting ? 'animate-spin' : ''} aria-hidden="true" />
                {t('warehouse.driverHub.refreshDeliveries')}
            </button>
        </div>
    </div>
</header>;
