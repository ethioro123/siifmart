import React from 'react';
import { AlertTriangle, Truck } from 'lucide-react';
import type { Site, User, WMSJob } from '../../../types';

interface TransferHeaderProps {
    t: (key: string) => string;
    viewMode: 'Process' | 'History';
    setViewMode: (mode: 'Process' | 'History') => void;
    filteredJobs: WMSJob[];
    setShowTransferCenter: (show: boolean) => void;
    setTransferCenterTab: (tab: 'request' | 'bulk' | 'smart') => void;
    user: User | null;
    activeSite: Site | null;
}

export const TransferHeader: React.FC<TransferHeaderProps> = ({
    t, viewMode, setViewMode, filteredJobs, setShowTransferCenter,
    setTransferCenterTab, user, activeSite,
}) => {
    const transfers = filteredJobs.filter(job => job.type === 'TRANSFER');
    const active = transfers.filter(job => !['Received', 'Cancelled'].includes(job.transferStatus || '')).length;
    const inTransit = transfers.filter(job => {
        let status = job.transferStatus || '';
        const dispatch = filteredJobs.find(candidate => candidate.type === 'DISPATCH' &&
            (candidate.orderRef === job.id || candidate.orderRef === job.jobNumber) && candidate.status !== 'Cancelled');
        if (dispatch && ['Shipped', 'In-Transit'].includes(dispatch.transferStatus || '')) status = dispatch.transferStatus!;
        return status === 'In-Transit' || status === 'Shipped';
    }).length;
    const completed = transfers.filter(job => job.transferStatus === 'Received').length;
    const discrepancies = transfers.filter(job =>
        ['Received', 'Delivered', 'Completed'].some(status => status === job.transferStatus || status === job.status) &&
        (job.lineItems || []).some(item => item.receivedQty !== undefined &&
            item.receivedQty !== (item.requestedMeasureQty !== undefined ? item.requestedMeasureQty : item.expectedQty) &&
            !['Resolved', 'Completed'].includes(item.status))
    ).length;

    const openTransferCenter = () => {
        const isHQ = activeSite?.type === 'HQ' || activeSite?.type === 'Administration' ||
            ['group_ceo', 'country_managing_director'].includes(user?.role || '');
        const isWarehouse = activeSite?.type === 'Warehouse' || activeSite?.type === 'Distribution Center';
        setTransferCenterTab(isHQ ? 'smart' : isWarehouse ? 'bulk' : 'request');
        setShowTransferCenter(true);
    };

    return <header className="ui-panel min-w-0 p-4 sm:p-6">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 border-l-2 border-[var(--theme-accent)] pl-3">
                <h2 className="text-xl font-semibold text-[var(--theme-text-primary)] break-words">{t('warehouse.interSiteTransfers')}</h2>
                <p className="mt-1 text-sm text-[var(--theme-text-secondary)] break-words">{t('warehouse.requestManageTransfers')}</p>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented min-w-0 max-w-full">
                    <button type="button" onClick={() => setViewMode('Process')} aria-pressed={viewMode === 'Process'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.activeTransfers')}</button>
                    <button type="button" onClick={() => setViewMode('History')} aria-pressed={viewMode === 'History'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.history')}</button>
                </div>
                {user?.role !== 'receiver' && <button type="button" onClick={openTransferCenter} className="ui-action ui-action--primary min-h-11 min-w-0 max-w-full text-sm">
                    <Truck size={16} className="shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{t('warehouse.transferCenter')}</span>
                </button>}
            </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-2 text-sm tabular-nums sm:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-[var(--theme-bg-subtle)] px-3 py-2"><dt className="text-[var(--theme-text-secondary)]">{t('warehouse.activeTransfers')}</dt><dd className="text-lg font-semibold">{active}</dd></div>
            <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-[var(--theme-bg-subtle)] px-3 py-2"><dt className="text-[var(--theme-text-secondary)]">{t('warehouse.inTransitLabel')}</dt><dd className="text-lg font-semibold">{inTransit}</dd></div>
            <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-[var(--theme-bg-subtle)] px-3 py-2"><dt className="text-[var(--theme-text-secondary)]">{t('warehouse.completed')}</dt><dd className="text-lg font-semibold">{completed}</dd></div>
            {discrepancies > 0 && <div className="flex items-center gap-2 text-[var(--theme-status-danger-text)]"><AlertTriangle size={16} aria-hidden="true" /><dt>{t('warehouse.discrepancyCount')}</dt><dd className="text-lg font-semibold">{discrepancies}</dd></div>}
        </dl>
    </header>;
};

export default TransferHeader;
