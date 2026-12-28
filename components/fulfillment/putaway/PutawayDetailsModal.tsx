import { useQuery } from '@tanstack/react-query';
import { wmsJobsService } from '../../../services/wms-jobs.service';
import { recordedPutawayQuantity } from '../../../utils/putawayHistory';
import React from 'react';
import { X, Calendar, User, Box, PackageCheck, Printer, ScanBarcode, ArrowRight, MapPin } from 'lucide-react';
import { Employee, Site, WMSJob } from '../../../types';
import { useFulfillment } from '../FulfillmentContext';
import { formatDateTime } from '../../../utils/formatting';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { useStore } from '../../../contexts/CentralStore';
import { ItemAttributeBadges } from '../ItemAttributeBadges';
import { resolveFulfillmentWorker } from '../../../utils/fulfillmentUserResolver';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';

interface PutawayDetailsModalProps {
    selectedItem: WMSJob;
    onClose: () => void;
    resolveOrderRef: (ref?: string) => string;
    employees: Employee[];
    sites?: Site[];
    t: (key: string, params?: Record<string, string | number>) => string;
}

export const PutawayDetailsModal: React.FC<PutawayDetailsModalProps> = ({
    selectedItem,
    onClose,
    resolveOrderRef,
    employees,
    sites = [],
    t
}) => {
    const { user } = useStore();
    const dialogRef = useFulfillmentDialogFocus(true, onClose);
    const { allProducts } = useFulfillment();
    const country = selectedItem.countryCode || selectedItem.country_code || '';
    const details = useQuery({
        queryKey: ['putaway-history-detail', country, selectedItem.siteId, user?.id, user?.role, selectedItem.id],
        enabled: Boolean(user?.id && selectedItem.siteId && country),
        queryFn: async () => {
            const job = await wmsJobsService.getById(selectedItem.id, { siteId: selectedItem.siteId, country, type: 'PUTAWAY' });
            if (!job) throw new Error('Putaway record unavailable');
            return job;
        }
    });
    const isCompleted = (selectedItem.status || '').toLowerCase() === 'completed';
    // Resolve User Name: prioritize actual completion author for completed jobs
    const completedUserId = selectedItem.completedBy || (selectedItem as any).completed_by;
    const assignedUserId = selectedItem.assignedTo || (selectedItem as any).assigned_to;
    const rawTargetUserId = (isCompleted || completedUserId) ? completedUserId : (assignedUserId || completedUserId);
    const workerLabel = (isCompleted || Boolean(completedUserId))
        ? (t('warehouse.completedBy') || 'Completed By')
        : (t('warehouse.assignedTo') || 'Assigned To');

    const resolvedWorker = resolveFulfillmentWorker({
        userId: rawTargetUserId,
        recordedOnly: isCompleted,
        missingLabel: t('warehouse.unknownWorker'),
        job: selectedItem,
        employees,
        sites,
        currentUser: user,
        siteId: selectedItem.siteId || (selectedItem as any).site_id
    });

    const displayId = resolvedWorker.code || resolvedWorker.displayId;
    const userName = resolvedWorker.name;

    const data = {
        id: selectedItem.id,
        reference: formatJobId(selectedItem),
        title: selectedItem.type === 'REPLENISH' ? t('warehouse.tabs.replenish') : t('warehouse.putaway.putaway'),
        status: selectedItem.status,
        date: isCompleted ? selectedItem.completedAt : selectedItem.updatedAt || selectedItem.createdAt,
        user: userName,
        items: details.data?.lineItems || [],
        orderRef: resolveOrderRef(selectedItem.orderRef),
        site: sites.find(s => s.id === (selectedItem.siteId || (selectedItem as any).site_id))
    };

    return (
        <div className="workspace-modal fixed inset-0 bg-[color-mix(in_srgb,var(--theme-overlay)_70%,transparent)] flex items-center justify-center z-[200] p-2 sm:p-4 overflow-y-auto">
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={data.reference} className="ui-dialog w-full max-w-2xl flex flex-col h-full max-h-[90dvh] overflow-hidden relative">
                {/* Header */}
                <div className="p-4 md:p-6 border-b border-[var(--theme-border)] flex justify-between items-start gap-2 bg-[var(--theme-bg-subtle)] relative z-10 min-w-0">
                    <div className="flex gap-3 sm:gap-4 min-w-0 flex-1">
                        <div className="hidden md:flex p-3 ui-card text-[var(--theme-text-primary)] items-center justify-center shadow-sm">
                            <PackageCheck size={24} />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2.5 mb-1.5">
                                <h3 className="min-w-0 break-all text-lg md:text-xl font-semibold text-[var(--theme-text-primary)] tracking-tight font-mono leading-tight">#{data.reference}</h3>
                                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border ${data.status === 'Completed' ? 'bg-[var(--theme-status-success-bg)] border-[var(--theme-status-success-border)] text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)]' : 'bg-[var(--theme-bg-card)] border-[var(--theme-border)] text-[var(--theme-text-secondary)]'}`}>
                                    {data.status === 'Completed' ? t('warehouse.completed') : data.status === 'Cancelled' ? t('warehouse.cancelled') : t('warehouse.inProgress')}
                                </span>
                            </div>
                            <p className="text-sm text-[var(--theme-text-secondary)] font-medium flex items-center gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-status-success)]" />
                                {data.title}{data.orderRef && ` · ${data.orderRef}`}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card)] transition-colors shrink-0"
                        aria-label={t('warehouse.dismiss')}
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-px bg-[var(--theme-border)] border-b border-[var(--theme-border)] relative z-10 min-w-0">
                    {[
                        { label: t(isCompleted ? 'warehouse.putaway.completedAt' : 'warehouse.date'), icon: <Calendar size={18} />, value: data.date ? formatDateTime(data.date, { showTime: true, includeYear: true }) : t('warehouse.completionTimeUnrecorded'), mono: true },
                        { label: workerLabel, icon: <User size={18} />, value: displayId ? `${data.user} (${displayId})` : data.user, mono: false },
                        { label: t('warehouse.putaway.hubTitle'), icon: <MapPin size={18} />, value: data.site ? `${data.site.name} (${data.site.code || data.site.id})` : t('warehouse.nA'), mono: false }
                    ].map((item, i) => (
                        <div key={i} className="bg-[var(--theme-bg-card)] p-3.5 md:p-4 flex items-center gap-3 transition-colors">
                            <div className="hidden md:flex p-2.5 bg-[var(--theme-bg-subtle)] rounded-xl text-[var(--theme-text-secondary)] border border-[var(--theme-border)]">
                                {item.icon}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[11px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider leading-none mb-1.5">{item.label}</p>
                                <p className={`text-xs md:text-sm text-[var(--theme-text-primary)] font-semibold break-words leading-tight ${item.mono ? 'font-mono' : ''}`}>{item.value}</p>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Line Items Container */}
                <div className="flex-1 overflow-y-auto p-4 md:p-6 custom-scrollbar bg-[var(--theme-bg-app)] relative z-10">
                    <div className="flex items-center justify-between mb-4">
                        <h4 className="text-[11px] font-semibold text-[var(--theme-text-secondary)] uppercase tracking-wider">{t('warehouse.putaway.jobDetails')}</h4>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider bg-[var(--theme-bg-card)] px-3 py-1 rounded-full border border-[var(--theme-border)]">
                            <Box size={12} /> {data.items.length} {t('warehouse.itemPlural')}
                        </div>
                    </div>

                    {details.isFetching && <p role="status">{t('warehouse.recoveryLoading')}</p>}
                    {details.isError && <div role="alert" className="space-y-2">
                        <p>{t('warehouse.putaway.historyUnavailable')}</p>
                        <button type="button" className="ui-btn ui-btn-secondary min-h-11"
                            onClick={() => void details.refetch()}>{t('warehouse.recoveryRetry')}</button>
                    </div>}
                    <div className="space-y-3">
                        {data.items.map((item, idx) => (
                            <div key={idx} className="ui-card p-4 flex flex-wrap items-center justify-between gap-3 transition-colors shadow-sm">
                                <div className="flex items-center gap-3.5 min-w-0">
                                    <div className="hidden md:flex w-10 h-10 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] items-center justify-center text-[var(--theme-text-secondary)] font-semibold text-xs font-mono">
                                        {String(idx + 1).padStart(2, '0')}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-[var(--theme-text-primary)] font-semibold tracking-tight text-xs md:text-sm leading-tight mb-1.5 break-words">{item.name || 'Unnamed Specimen'}</p>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[11px] text-[var(--theme-text-primary)] font-semibold font-mono tracking-wider bg-[var(--theme-bg-subtle)] px-2 py-0.5 rounded-md border border-[var(--theme-border)] uppercase">
                                                SKU: {item.sku}
                                            </span>
                                            <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)] rounded-md">
                                                <MapPin size={11} className="shrink-0" />
                                                <span className="text-[11px] font-medium font-mono uppercase">
                                                    {recordedPutawayQuantity(item) !== null && item.location ? item.location : t('warehouse.putaway.binUnrecorded')}
                                                </span>
                                            </div>
                                        </div>
                                        <ItemAttributeBadges item={item} allProducts={allProducts} className="mt-2" />
                                    </div>
                                </div>

                                <div className="text-right flex-shrink-0 ml-4">
                                    <p className="text-sm font-semibold">
                                        {recordedPutawayQuantity(item) === null ? t('warehouse.putaway.quantityUnrecorded')
                                            : t('warehouse.putaway.placedUnits', { count: recordedPutawayQuantity(item) ?? 0 })}
                                    </p>
                                    {Number.isFinite(item.expectedQty) && <p className="text-sm text-[var(--theme-text-secondary)]">
                                        {t('warehouse.putaway.expectedQuantity')} {item.expectedQty}
                                    </p>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Footer Controls */}
                <div className="p-4 md:p-6 border-t border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] flex justify-end items-center relative z-20 shrink-0">
                    <button
                        onClick={onClose}
                        className="px-8 py-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] text-xs uppercase tracking-wider font-semibold min-h-[44px] transition-colors"
                    >
                        {t('warehouse.dismiss')}
                    </button>
                </div>
            </div>
        </div>
    );
};
