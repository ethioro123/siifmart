import React, { useEffect, useState } from 'react';
import {
    Truck,
    ArrowRight,
    Package,
    X,
    Box,
    ArrowDownToLine,
    ArrowUpFromLine,
    RefreshCw,
    User,
    ShieldCheck,
    Calendar,
    ClipboardList,
    AlertTriangle,
    Trash2
} from 'lucide-react';
import { WMSJob, Site } from '../../../types';
import { formatJobId, formatOrderRef } from '../../../utils/jobIdFormatter';
import { formatDateTime } from '../../../utils/formatting';
import { useFulfillment } from '../FulfillmentContext';
import { useStore } from '../../../contexts/CentralStore';
import { useLanguage } from '../../../contexts/LanguageContext';
import { logger } from '../../../utils/logger';

interface AssignJobDetailsProps {
    selectedJob: WMSJob | null;
    isDetailsOpen: boolean;
    setIsDetailsOpen: (val: boolean) => void;
    sites: Site[];
    t?: (key: string) => string;
}

export const AssignJobDetails: React.FC<AssignJobDetailsProps> = ({
    selectedJob,
    isDetailsOpen,
    setIsDetailsOpen,
    sites
}) => {
    const { t } = useLanguage();
    const { deleteJob } = useFulfillment();
    const { user } = useStore();
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState('');
    const canDelete = ['group_ceo', 'country_managing_director', 'warehouse_manager', 'country_operations_director', 'regional_operations_manager'].includes((user?.role || '').toLowerCase());

    useEffect(() => {
        setConfirmDelete(false);
        setDeleteError('');
    }, [selectedJob?.id, isDetailsOpen]);

    const handleDelete = async () => {
        if (!selectedJob || isDeleting) return;
        setIsDeleting(true);
        setDeleteError('');
        try {
            await deleteJob(selectedJob.id);
            setConfirmDelete(false);
            setIsDetailsOpen(false);
        } catch (err) {
            logger.error('AssignJobDetails', 'Failed to delete job', err);
            setDeleteError(t('warehouse.deleteJobFailed'));
        } finally {
            setIsDeleting(false);
        }
    };

    if (!selectedJob || !isDetailsOpen) return null;

    // Resolve camelCase and snake_case properties from Supabase query mapping
    const originSiteId = selectedJob.sourceSiteId || selectedJob.source_site_id || selectedJob.siteId || selectedJob.site_id;
    const destSiteId = selectedJob.destSiteId || selectedJob.dest_site_id;

    const originName = sites.find(s => s.id === originSiteId)?.name || originSiteId || 'N/A';
    const destName = sites.find(s => s.id === destSiteId)?.name || destSiteId || '';

    const getJobIcon = (type: string) => {
        switch (type?.toUpperCase()) {
            case 'PICK':
                return <Package className="text-primary" size={22} />;
            case 'PACK':
                return <Box className="text-primary" size={22} />;
            case 'PUTAWAY':
                return <ArrowDownToLine className="text-primary" size={22} />;
            case 'RECEIVE':
                return <ArrowUpFromLine className="text-primary" size={22} />;
            case 'TRANSFER':
                return <RefreshCw className="text-primary" size={22} />;
            case 'DRIVER':
            case 'DISPATCH':
                return <Truck className="text-primary" size={22} />;
            default:
                return <ClipboardList className="text-primary" size={22} />;
        }
    };

    return (
        <div
            className="fixed inset-0 z-[150] flex items-end md:items-center justify-center bg-[color-mix(in_srgb,var(--theme-overlay)_60%,transparent)] backdrop-blur-xs p-0 md:p-4 animate-in fade-in duration-200"
            onClick={(e) => {
                if (e.target === e.currentTarget) setIsDetailsOpen(false);
            }}
        >
            <div
                className="bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-t-3xl md:rounded-2xl w-full md:max-w-2xl max-h-[85dvh] overflow-hidden shadow-xl flex flex-col relative"
                role="dialog"
                aria-modal="true"
                aria-labelledby="assign-job-details-title"
            >

                {/* Header */}
                <div className="p-4 sm:p-5 border-b border-[var(--theme-border)] flex justify-between items-start gap-2 bg-[var(--theme-bg-subtle)] shrink-0">
                    <div className="flex gap-3.5 min-w-0">
                        <div className="p-2.5 bg-primary/10 rounded-xl border border-primary/20 flex items-center justify-center shrink-0">
                            {getJobIcon(selectedJob.type)}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <h2 id="assign-job-details-title" className="text-lg font-bold text-[var(--theme-text-primary)] tracking-tight break-words">
                                    {t('warehouse.jobIntelligenceTitle')}
                                </h2>
                                <span className="px-2.5 py-0.5 bg-primary/10 border border-primary/20 rounded-full text-[11px] font-mono font-medium text-primary uppercase tracking-wider break-all">
                                    {formatJobId(selectedJob)}
                                </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-2 py-0.5 rounded-full text-[11px] uppercase font-semibold tracking-wider border bg-primary/10 text-primary border-primary/20">
                                    {selectedJob.type}
                                </span>
                                <div className="w-1 h-1 rounded-full bg-[var(--theme-text-muted)]" />
                                <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider break-words">{selectedJob.status}</span>
                                {selectedJob.orderRef && selectedJob.type !== 'PICK' && (
                                    <>
                                        <div className="w-1 h-1 rounded-full bg-[var(--theme-text-muted)]" />
                                        <span className="text-[11px] text-primary font-medium uppercase tracking-wider break-all">PO: {formatOrderRef(selectedJob.orderRef)}</span>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsDetailsOpen(false)}
                        aria-label={t('warehouse.dismissButton')}
                        className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] transition-colors touch-manipulation cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 flex-1 overflow-y-auto">
                    {/* Route/Info Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {originSiteId && (
                            <div className="bg-[var(--theme-bg-subtle)] rounded-2xl p-4 border border-[var(--theme-border)] flex flex-col justify-between min-h-[120px]">
                                <div className="flex justify-between items-center mb-2">
                                    <p className="text-[11px] text-[var(--theme-text-muted)] uppercase font-semibold tracking-wider">{t('warehouse.logisticsRoute')}</p>
                                    <Truck size={18} className="text-primary opacity-60" />
                                </div>

                                {destSiteId ? (
                                    <div className="flex items-center gap-3">
                                        <div className="flex-1 min-w-0">
                                            <p className="text-[11px] text-[var(--theme-text-muted)] uppercase font-medium mb-0.5">{t('warehouse.originLabel')}</p>
                                            <p className="font-semibold text-[var(--theme-text-primary)] break-words text-xs" title={originName}>{originName}</p>
                                        </div>
                                        <div className="p-1.5 bg-primary/10 border border-primary/20 rounded-full flex-shrink-0">
                                            <ArrowRight className="text-primary" size={13} />
                                        </div>
                                        <div className="flex-1 text-right min-w-0">
                                            <p className="text-[11px] text-[var(--theme-text-muted)] uppercase font-medium mb-0.5">{t('warehouse.destinationLabel')}</p>
                                            <p className="font-semibold text-[var(--theme-text-primary)] break-words text-xs" title={destName}>{destName}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <div>
                                        <p className="text-[11px] text-[var(--theme-text-muted)] uppercase font-medium mb-0.5">{t('warehouse.activeWarehouseLabel')}</p>
                                        <p className="font-semibold text-[var(--theme-text-primary)] text-xs break-words">{originName}</p>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Operations Matrix */}
                        <div className="bg-[var(--theme-bg-subtle)] rounded-2xl p-4 border border-[var(--theme-border)] space-y-2">
                            <p className="text-[11px] text-[var(--theme-text-muted)] uppercase font-semibold tracking-wider mb-1">{t('warehouse.operationsMatrixLabel')}</p>
                            <div className="grid grid-cols-1 gap-2">
                                <div className="flex flex-wrap justify-between items-center gap-2 bg-[var(--theme-bg-card)] px-3 py-2 rounded-xl border border-[var(--theme-border)]">
                                    <span className="text-[11px] text-[var(--theme-text-muted)] font-medium uppercase flex items-center gap-1.5 min-w-0 break-words">
                                        <User size={12} className="text-primary" /> {t('warehouse.requestedByLabel')}
                                    </span>
                                    <span className="text-[var(--theme-text-primary)] font-semibold text-xs min-w-0 break-all">{selectedJob.requestedBy || t('warehouse.systemTerminalLabel')}</span>
                                </div>
                                <div className="flex flex-wrap justify-between items-center gap-2 bg-[var(--theme-bg-card)] px-3 py-2 rounded-xl border border-[var(--theme-border)]">
                                    <span className="text-[11px] text-[var(--theme-text-muted)] font-medium uppercase flex items-center gap-1.5 min-w-0 break-words">
                                        <ShieldCheck size={12} className="text-primary" /> {t('warehouse.authAuthorityLabel')}
                                    </span>
                                    <span className={`font-semibold text-xs min-w-0 break-all ${selectedJob.approvedBy ? 'text-[var(--theme-text-primary)]' : 'text-[var(--theme-status-warning-text)]'}`}>
                                        {selectedJob.approvedBy || t('warehouse.pendingAuthLabel')}
                                    </span>
                                </div>
                                <div className="flex flex-wrap justify-between items-center gap-2 bg-[var(--theme-bg-card)] px-3 py-2 rounded-xl border border-[var(--theme-border)]">
                                    <span className="text-[11px] text-[var(--theme-text-muted)] font-medium uppercase flex items-center gap-1.5 min-w-0 break-words">
                                        <Calendar size={12} className="text-primary" /> {t('warehouse.timestampLabel')}
                                    </span>
                                    <span className="text-[var(--theme-text-secondary)] font-mono text-[11px] font-medium tabular-nums min-w-0 break-words">
                                        {formatDateTime(selectedJob.createdAt || selectedJob.created_at || new Date())}
                                    </span>
                                </div>
                                <div className="flex flex-wrap justify-between items-center gap-2 bg-[var(--theme-bg-card)] px-3 py-2 rounded-xl border border-[var(--theme-border)]">
                                    <span className="text-[11px] text-[var(--theme-text-muted)] font-medium uppercase flex items-center gap-1.5 min-w-0 break-words">
                                        <AlertTriangle size={12} className="text-primary" /> {t('warehouse.priorityLabel')}
                                    </span>
                                    <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold uppercase tracking-wider border ${
                                        selectedJob.priority === 'Critical' ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]' :
                                        selectedJob.priority === 'High' ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]' :
                                        'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-muted)] border-[var(--theme-border)]'
                                    }`}>
                                        {selectedJob.priority}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Manifest List */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="font-semibold text-[var(--theme-text-primary)] flex items-center gap-2 text-xs uppercase tracking-wider">
                                <div className="p-1.5 bg-primary/10 rounded-lg border border-primary/20">
                                    <Package size={14} className="text-primary" />
                                </div>
                                {t('warehouse.inventoryManifest')}
                            </h3>
                            <span className="text-[11px] font-mono text-[var(--theme-text-muted)] font-medium bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] px-2.5 py-0.5 rounded-full tabular-nums">
                                {t('warehouse.jobItemsCount', { count: selectedJob.lineItems?.length || selectedJob.items || 0 })}
                            </span>
                        </div>

                        <div className="bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] overflow-x-auto">
                            <table className="w-full min-w-[420px] text-xs text-left">
                                <thead className="text-[11px] text-[var(--theme-text-muted)] bg-[var(--theme-bg-card)] uppercase font-semibold tracking-wider border-b border-[var(--theme-border)]">
                                    <tr>
                                        <th className="px-4 py-2.5">{t('warehouse.intelligence')}</th>
                                        <th className="px-4 py-2.5 text-center">{t('warehouse.volume')}</th>
                                        <th className="px-4 py-2.5 text-right">{t('warehouse.state')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--theme-border)]">
                                    {selectedJob.lineItems && selectedJob.lineItems.length > 0 ? selectedJob.lineItems.map((item: any, idx: number) => (
                                        <tr key={idx} className="hover:bg-[var(--theme-bg-card)] transition-colors">
                                            <td className="px-4 py-3">
                                                <div className="flex flex-wrap items-center gap-2 mb-0.5 min-w-0">
                                                    <p className="text-[var(--theme-text-primary)] font-semibold break-words">{item.name}</p>
                                                    <span className="px-1.5 py-0.5 bg-primary/10 text-primary text-[11px] font-mono font-medium rounded-full border border-primary/20 uppercase break-all">
                                                        {formatJobId(selectedJob)}
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-[var(--theme-text-muted)] font-mono break-all">{item.sku}</p>
                                            </td>
                                            <td className="px-4 py-3 text-center">
                                                {item.orderedQty && item.orderedQty > (item.expectedQty || item.quantity || item.pickedQty || 0) ? (
                                                    <div className="flex flex-col items-center">
                                                        <span className="text-[11px] font-mono font-medium text-[var(--theme-status-danger-text)] line-through tabular-nums" title={t('warehouse.shortPickedLabel')}>{item.orderedQty}</span>
                                                        <span className="font-bold font-mono tabular-nums text-[var(--theme-text-primary)] bg-[var(--theme-bg-card)] px-2 py-0.5 rounded-lg border border-[var(--theme-border)]">
                                                            {item.expectedQty || item.quantity || item.pickedQty || 0}
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <span className="font-semibold font-mono tabular-nums text-[var(--theme-text-secondary)] bg-[var(--theme-bg-card)] border border-[var(--theme-border)] px-2 py-0.5 rounded-lg">
                                                        {item.expectedQty || item.quantity || item.pickedQty || 0}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <span className={`inline-flex text-[11px] px-2 py-0.5 rounded-full font-semibold uppercase tracking-wider border ${
                                                    item.status === 'Completed' ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]' :
                                                    item.status === 'Discrepancy' ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]' :
                                                    'bg-[var(--theme-bg-card)] text-[var(--theme-text-muted)] border-[var(--theme-border)]'
                                                }`}>
                                                    {item.status || t('warehouse.verifiedLabel')}
                                                </span>
                                            </td>
                                        </tr>
                                    )) : (
                                        <tr><td colSpan={3} className="px-4 py-8 text-center text-[var(--theme-text-muted)] font-medium uppercase tracking-wider text-[11px]">{t('warehouse.operationalPayloadEmpty')}</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                {/* Footer Actions */}
                <div className="p-4 sm:p-5 border-t border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] space-y-2 shrink-0">
                    {deleteError && <p role="alert" className="text-xs font-medium text-[var(--theme-status-danger-text)]">{deleteError}</p>}
                    <div className="flex flex-wrap justify-between items-center gap-3">
                        <div>
                            {canDelete && (
                                confirmDelete ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-medium text-[var(--theme-status-danger-text)]">{t('warehouse.confirmDeleteJob')}</span>
                                        <button
                                            type="button"
                                            disabled={isDeleting}
                                            onClick={() => void handleDelete()}
                                            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer touch-manipulation disabled:opacity-50"
                                        >
                                            <Trash2 size={14} />
                                            <span>{t('warehouse.confirmDeleteAction')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isDeleting}
                                            onClick={() => setConfirmDelete(false)}
                                            className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] text-xs font-semibold text-[var(--theme-text-secondary)] cursor-pointer disabled:opacity-50"
                                        >
                                            {t('warehouse.dismissButton')}
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setConfirmDelete(true)}
                                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer touch-manipulation"
                                        title={t('warehouse.deleteJobAction')}
                                    >
                                        <Trash2 size={14} />
                                        <span>{t('warehouse.deleteJobAction')}</span>
                                    </button>
                                )
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => setIsDetailsOpen(false)}
                            className="min-h-[44px] px-6 py-2.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-subtle)] text-xs font-semibold uppercase tracking-wider text-[var(--theme-text-primary)] transition-colors active:scale-[0.98] touch-manipulation cursor-pointer"
                        >
                            {t('warehouse.dismissButton')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
