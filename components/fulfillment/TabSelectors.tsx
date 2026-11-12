import React, { useState } from 'react';
import { Layout, ChevronDown } from 'lucide-react';
import { WMSJob } from '../../types';
import { OpTab } from './FulfillmentContext';
import WorkerPointsDisplay, { PointsEarnedPopup } from '../WorkerPointsDisplay';
import { useStore } from '../../contexts/CentralStore';
import { useGamification } from '../../contexts/GamificationContext';
import { getDriverMissions } from '../../utils/shipmentWorkflow';
import { getDefaultFulfillmentTab } from '../../utils/fulfillmentTabPermissions';

interface TabSelectorProps {
    activeTab: OpTab;
    setActiveTab: (tab: OpTab) => void;
    visibleTabs: OpTab[];
    t: (key: string) => string;
    filteredJobs: WMSJob[];
    siteId?: string;
}

interface DesktopTabSelectorProps extends TabSelectorProps {
    showPointsPopup: boolean;
    setShowPointsPopup: (v: boolean) => void;
    earnedPoints: { points: number; message: string; bonuses: { label: string; points: number }[] };
}

export const MobileTabSelector: React.FC<TabSelectorProps> = ({
    activeTab,
    setActiveTab,
    visibleTabs,
    t,
    filteredJobs,
    siteId
}) => {
    const { user } = useStore();
    const [isMobileTabMenuOpen, setIsMobileTabMenuOpen] = useState(false);

    const getTabActiveCount = (tab: OpTab) => {
        switch (tab) {
            case 'PICK':
                return filteredJobs.filter(j => j.type === 'PICK' && j.status !== 'Completed' && j.status !== 'Cancelled').length;
            case 'PACK':
                return filteredJobs.filter(j => j.type === 'PACK' && j.status !== 'Completed' && j.status !== 'Cancelled').length;
            case 'PUTAWAY':
                return filteredJobs.filter(j => j.type === 'PUTAWAY' && j.status !== 'Completed' && j.status !== 'Cancelled').length;
            case 'TRANSFER':
                return filteredJobs.filter(j => j.type === 'TRANSFER' && j.status !== 'Cancelled' && j.transferStatus !== 'Received').length;
            case 'DRIVER':
                return getDriverMissions(filteredJobs, user, user?.employeeId, siteId).length;
            case 'RECEIVE':
                return filteredJobs.filter(j => j.type === 'RECEIVE' && j.status !== 'Completed' && j.status !== 'Cancelled').length;
            case 'REPLENISH':
                return filteredJobs.filter(j => j.type === 'REPLENISH' && j.status !== 'Completed').length;
            case 'COUNT':
                return filteredJobs.filter(j => j.type === 'COUNT' && j.status !== 'Completed').length;
            case 'WASTE':
                return filteredJobs.filter(j => j.type === 'WASTE' && j.status !== 'Completed').length;
            case 'RETURNS':
                return filteredJobs.filter(j => j.type === 'RETURNS' && j.status !== 'Completed').length;
            case 'ASSIGN':
                return filteredJobs.filter(j => !j.assignedTo && j.status !== 'Completed' && j.status !== 'Cancelled').length;
            case 'DOCKS':
                return filteredJobs.filter(j => (j.type === 'RECEIVE' || j.type === 'DISPATCH') && j.status !== 'Completed').length;
            default:
                return 0;
        }
    };
    const currentActiveCount = getTabActiveCount(activeTab);
    const defaultTab = getDefaultFulfillmentTab(user?.role);

    const quickTabs = React.useMemo(() => {
        const primary: OpTab[] = [];
        const leadTab = visibleTabs.includes(activeTab)
            ? activeTab
            : (visibleTabs.includes(defaultTab) ? defaultTab : visibleTabs[0]);
        if (leadTab) primary.push(leadTab);

        if (visibleTabs.includes(defaultTab) && !primary.includes(defaultTab)) {
            primary.push(defaultTab);
        }

        const preferredFillers: OpTab[] = ['PICK', 'PACK', 'PUTAWAY', 'RECEIVE', 'COUNT', 'DRIVER'];
        for (const tab of preferredFillers) {
            if (primary.length >= 3) break;
            if (visibleTabs.includes(tab) && !primary.includes(tab)) {
                primary.push(tab);
            }
        }

        for (const tab of visibleTabs) {
            if (primary.length >= 3) break;
            if (!primary.includes(tab)) {
                primary.push(tab);
            }
        }

        return primary;
    }, [visibleTabs, activeTab, defaultTab]);

    const otherTabs = visibleTabs.filter(t => !quickTabs.includes(t));
    const isQuickActive = quickTabs.includes(activeTab);
    const otherActiveCount = otherTabs.reduce((acc, tab) => acc + getTabActiveCount(tab), 0);

    return (
        <div className="md:hidden relative z-[60] mb-1 space-y-1 min-w-0 max-w-full">
            {/* 1-Tap Core Operational Segments */}
            <div role="group" aria-label={t('warehouse.primaryOperations')} className="ui-segmented grid grid-cols-2 min-[560px]:grid-cols-4 overflow-visible">
                {quickTabs.map(tab => {
                    const isActive = activeTab === tab;
                    const count = getTabActiveCount(tab);
                    return (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => {
                                setActiveTab(tab);
                                setIsMobileTabMenuOpen(false);
                            }}
                            aria-pressed={isActive}
                            className="ui-segment w-full min-w-0 whitespace-normal touch-manipulation"
                        >
                            <span className="min-w-0 whitespace-normal break-words text-center leading-tight">{t(`warehouse.tabs.${tab.toLowerCase()}`)}</span>
                            {count > 0 && (
                                <span className="ui-count shrink-0">
                                    {count}
                                </span>
                            )}
                        </button>
                    );
                })}

                {/* More / Secondary Tabs Pill */}
                {otherTabs.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setIsMobileTabMenuOpen(!isMobileTabMenuOpen)}
                        aria-expanded={isMobileTabMenuOpen}
                        aria-controls="fulfillment-mobile-tab-menu"
                        aria-pressed={!isQuickActive}
                        className="ui-segment w-full min-w-0 whitespace-normal touch-manipulation"
                        title={t('warehouse.moreOperations')}
                    >
                        <span className="min-w-0 whitespace-normal break-words text-center leading-tight">{!isQuickActive ? t(`warehouse.tabs.${activeTab.toLowerCase()}`) : t('warehouse.moreOperations')}</span>
                        {otherActiveCount > 0 && isQuickActive && (
                            <span className="ui-count">
                                {otherActiveCount}
                            </span>
                        )}
                        <ChevronDown size={13} className={`transition-transform duration-200 ${isMobileTabMenuOpen ? 'rotate-180' : ''}`} />
                    </button>
                )}
            </div>

            {/* Mobile Dropdown Grid */}
            {isMobileTabMenuOpen && (
                <>
                    <div aria-hidden="true" className="fixed inset-0 bg-[color-mix(in_srgb,var(--theme-overlay)_60%,transparent)] z-[65]" onClick={() => setIsMobileTabMenuOpen(false)} />
                    <div id="fulfillment-mobile-tab-menu" role="group" aria-label={t('warehouse.moreOperations')} className="ui-popover absolute top-full left-0 right-0 mt-2 p-3 sm:p-4 grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 sm:gap-3 z-[70] max-h-[70vh] overflow-y-auto custom-scrollbar">
                        {visibleTabs.map((tab) => {
                            const isActive = activeTab === tab;
                            const count = getTabActiveCount(tab);
                            const discrepancyCount = tab === 'TRANSFER' ? filteredJobs.filter(j =>
                                j.type === 'TRANSFER' &&
                                ['Received', 'Delivered', 'Completed'].some(s => s === j.transferStatus || s === j.status) &&
                                (j.lineItems || []).some(item =>
                                    item.receivedQty !== undefined &&
                                    item.receivedQty !== (item.requestedMeasureQty !== undefined ? item.requestedMeasureQty : item.expectedQty) &&
                                    !['Resolved', 'Completed'].includes(item.status)
                                )
                            ).length : 0;
                            const hasTransferDiscrepancies = discrepancyCount > 0;

                            return (
                                <button
                                    key={tab}
                                    type="button"
                                    onClick={() => {
                                        setActiveTab(tab);
                                        setIsMobileTabMenuOpen(false);
                                    }}
                                    aria-pressed={isActive}
                                    aria-label={hasTransferDiscrepancies ? t('warehouse.tabTransferDiscrepancies').replace('{tab}', t(`warehouse.tabs.${tab.toLowerCase()}`)).replace('{count}', String(discrepancyCount)) : t(`warehouse.tabs.${tab.toLowerCase()}`)}
                                    className={`ui-segment w-full min-w-0 justify-between touch-manipulation ${hasTransferDiscrepancies && !isActive ? 'text-[var(--theme-status-warning-text)]' : ''}`}
                                >
                                    <span className="min-w-0 text-sm font-medium leading-tight whitespace-normal break-words text-left px-1">{t(`warehouse.tabs.${tab.toLowerCase()}`)}</span>
                                    {count > 0 && (
                                        <span className="ui-count">
                                            {count}
                                        </span>
                                    )}
                                    {hasTransferDiscrepancies && (
                                        <span className="w-2 h-2 rounded-full bg-[var(--theme-status-warning)] shrink-0" />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </>
            )}
        </div>
    );
};

export const DesktopTabSelector: React.FC<DesktopTabSelectorProps> = ({
    activeTab,
    setActiveTab,
    visibleTabs,
    t,
    filteredJobs,
    showPointsPopup,
    setShowPointsPopup,
    earnedPoints
}) => {
    const { user } = useStore();
    const { getWorkerPoints } = useGamification();
    const userPoints = user ? getWorkerPoints(user.id) : undefined;

    return (
        <div role="group" aria-label={t('warehouse.primaryOperations')} className="ui-segmented hidden md:flex items-center shrink-0 touch-pan-x">
            <div className="flex gap-1 min-w-max">
                {visibleTabs.map((tab) => {
                    const hasTransferDiscrepancies = tab === 'TRANSFER' && filteredJobs
                        .filter(j => j.type === 'TRANSFER' && ['Received', 'Delivered', 'Completed'].some(s => s === j.transferStatus || s === j.status))
                        .some(j => (j.lineItems || []).some((item: any) =>
                            item.receivedQty !== undefined &&
                            item.receivedQty !== (item.requestedMeasureQty !== undefined ? item.requestedMeasureQty : item.expectedQty) &&
                            !['Resolved', 'Completed'].includes(item.status)
                        ));
                    const discrepancyCount = tab === 'TRANSFER'
                        ? filteredJobs.filter(j => j.type === 'TRANSFER' &&
                            ['Received', 'Delivered', 'Completed'].some(s => s === j.transferStatus || s === j.status) &&
                            (j.lineItems || []).some((item: any) =>
                                item.receivedQty !== undefined &&
                                item.receivedQty !== (item.requestedMeasureQty !== undefined ? item.requestedMeasureQty : item.expectedQty) &&
                                !['Resolved', 'Completed'].includes(item.status)
                            )).length
                        : 0;

                    const isActive = activeTab === tab;

                    return (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => setActiveTab(tab as OpTab)}
                            aria-pressed={isActive}
                            aria-label={hasTransferDiscrepancies ? t('warehouse.tabTransferDiscrepancies').replace('{tab}', t(`warehouse.tabs.${tab.toLowerCase()}`)).replace('{count}', String(discrepancyCount)) : t(`warehouse.tabs.${tab.toLowerCase()}`)}
                            className={`ui-segment relative cursor-pointer touch-manipulation ${hasTransferDiscrepancies && !isActive ? 'text-[var(--theme-status-warning-text)]' : ''}`}
                        >
                            {t(`warehouse.tabs.${tab.toLowerCase()}`)}
                            {hasTransferDiscrepancies && (
                                <span className="ui-count bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]">
                                    {discrepancyCount}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Worker Points Widget */}
            {userPoints && (
                <div className="hidden md:flex items-center gap-3 pl-2 shrink-0">
                    <WorkerPointsDisplay points={userPoints} compact={true} />
                </div>
            )}

            {/* Points Earned Popup */}
            {showPointsPopup && (
                <PointsEarnedPopup
                    points={earnedPoints.points}
                    message={earnedPoints.message}
                    bonuses={earnedPoints.bonuses}
                    onClose={() => setShowPointsPopup(false)}
                />
            )}
        </div>
    );
};
