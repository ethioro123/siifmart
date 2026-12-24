import { DashboardHeader } from './shared/DashboardLayout';
import { DASHBOARD_NAMES } from '../../utils/dashboardPresentation';
import React from 'react';
import {
    Activity, LayoutDashboard, DollarSign, Box,
    Network, Server, Eye, Building2, Store, Warehouse, Users, Layers
} from 'lucide-react';
import { Country, getCountryProfile } from '../../utils/localization';
import { DateRangeOption } from '../../hooks/useDateFilter';
import { CentralOpsViewMode, FacilityScope } from './types';
import DateRangeSelector from '../DateRangeSelector';
import { CyberClock } from './widgets/CyberClock';

interface CentralOperationsHeaderProps {
    embedded?: boolean;
    activeCountry: Country;
    viewMode: CentralOpsViewMode;
    onViewModeChange: (mode: CentralOpsViewMode) => void;
    facilityScope: FacilityScope;
    onFacilityScopeChange: (scope: FacilityScope) => void;
    totalSitesCount: number;
    filteredSitesCount: number;
    dateRange: DateRangeOption;
    onDateRangeChange: (range: DateRangeOption) => void;
    onGenerateReport?: () => void;
}

export const CentralOperationsHeader: React.FC<CentralOperationsHeaderProps> = ({
    embedded = false,
    activeCountry,
    viewMode,
    onViewModeChange,
    facilityScope,
    onFacilityScopeChange,
    totalSitesCount,
    filteredSitesCount,
    dateRange,
    onDateRangeChange,
    onGenerateReport
}) => {
    const countryProfile = getCountryProfile(activeCountry);

    const navTabs: { id: CentralOpsViewMode; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
        { id: 'executive', label: 'Executive Deck', icon: LayoutDashboard },
        { id: 'regional', label: 'Regional Command', icon: Building2 },
        { id: 'catalog', label: 'Catalog Governance', icon: Layers },
        { id: 'team', label: 'Central Ops Team', icon: Users },
        { id: 'financial', label: 'Financials', icon: DollarSign },
        { id: 'inventory', label: 'Logistics & Supply', icon: Box },
        { id: 'network', label: 'Network Hubs', icon: Network },
        { id: 'telemetry', label: 'Telemetry & Audit', icon: Server },
        { id: 'all', label: 'All Modules', icon: Eye }
    ];

    if (embedded) {
        return (
            <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h2 className="text-lg font-semibold">Performance and operations</h2>
                        <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">
                            {countryProfile.name} · {filteredSitesCount} facilities · selected-period analytics
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                        <DateRangeSelector value={dateRange} onChange={onDateRangeChange} />
                        <label className="sr-only" htmlFor="analytics-facility-type">Facility type</label>
                        <select
                            id="analytics-facility-type"
                            value={facilityScope}
                            onChange={event => onFacilityScopeChange(event.target.value as FacilityScope)}
                            className="min-h-11 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] px-3 text-sm"
                        >
                            <option value="all">All facilities</option>
                            <option value="store">Stores</option>
                            <option value="warehouse">Warehouses</option>
                        </select>
                    </div>
                </div>
                <div
                    role="group"
                    aria-label="Performance and operations views"
                    className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-1.5 custom-scrollbar"
                >
                    {navTabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = viewMode === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => onViewModeChange(tab.id)}
                                aria-pressed={isActive}
                                className={`min-h-11 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
                                    isActive
                                        ? 'bg-[var(--theme-accent-muted)] text-[var(--theme-text-primary)] font-bold border border-[var(--theme-accent)]'
                                        : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)]'
                                }`}
                            >
                                <Icon size={14} aria-hidden="true" />
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>
            </section>
        );
    }
    return (
        <div className="space-y-4 mb-6">
            <DashboardHeader title={DASHBOARD_NAMES.executive} description={`${countryProfile.name} · ${filteredSitesCount} of ${totalSitesCount} facilities in view`} actions={<><DateRangeSelector value={dateRange} onChange={onDateRangeChange} className="w-full sm:w-auto" /><div className="hidden sm:block"><CyberClock country={activeCountry} /></div></>} />

            {/* View Mode & Facility Scope Segmented Bar */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-2 bg-[var(--theme-bg-card)] rounded-2xl border border-[var(--theme-border)] shadow-sm">
                {/* Domain Navigation Tabs */}
                <div role="group" aria-label="Central operations views" className="flex items-center gap-1 overflow-x-auto custom-scrollbar pb-1 lg:pb-0">
                    {navTabs.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = viewMode === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => onViewModeChange(tab.id)}
                                aria-pressed={isActive}
                                className={`min-h-11 flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
                                    isActive
                                        ? 'bg-[var(--theme-accent-muted)] text-[var(--theme-text-primary)] font-bold border border-[var(--theme-accent)]'
                                        : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)]'
                                }`}
                            >
                                <Icon size={15} />
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Facility Scope Filter Pill */}
                <div role="group" aria-label="Filter by facility type" className="flex items-center gap-1 bg-[var(--theme-bg-subtle)] p-1 rounded-xl self-stretch lg:self-center shrink-0 border border-[var(--theme-border)]">
                    <button
                        type="button"
                        onClick={() => onFacilityScopeChange('all')}
                        aria-pressed={facilityScope === 'all'}
                        className={`min-h-11 flex flex-1 lg:flex-none items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
                            facilityScope === 'all'
                                ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-xs font-semibold border border-[var(--theme-border)]'
                                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                        }`}
                        title="Show all network facilities"
                    >
                        <Building2 size={13} />
                        <span>All Sites</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onFacilityScopeChange('store')}
                        aria-pressed={facilityScope === 'store'}
                        className={`min-h-11 flex-1 lg:flex-none flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
                            facilityScope === 'store'
                                ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-xs font-semibold border border-[var(--theme-border)]'
                                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                        }`}
                        title="Filter retail stores only"
                    >
                        <Store size={13} />
                        <span>Retail Stores</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onFacilityScopeChange('warehouse')}
                        aria-pressed={facilityScope === 'warehouse'}
                        className={`min-h-11 flex-1 lg:flex-none flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
                            facilityScope === 'warehouse'
                                ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-xs font-semibold border border-[var(--theme-border)]'
                                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                        }`}
                        title="Filter warehouses and distribution hubs only"
                    >
                        <Warehouse size={13} />
                        <span>Warehouses / DCs</span>
                    </button>
                </div>
            </div>
        </div>
    );
};
