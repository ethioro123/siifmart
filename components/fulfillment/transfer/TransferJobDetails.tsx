import { useNavigate } from 'react-router-dom';
import { TransferEvidenceTimeline } from '../../shared/TransferEvidenceTimeline';
import { useApproveTransferPicking } from '../../../hooks/useApproveTransferPicking';
import { canInspectTransferArrival } from '../../../utils/shipmentWorkflow';
import React, { useState } from 'react';
import { X, Package, CheckCircle, XCircle, ClipboardCheck, Truck, Clock, ArrowRight, Loader2 } from 'lucide-react';
import { WMSJob, Product, User, Site, ReceivingItem } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useData } from '../../../contexts/DataContext';
import { resolveReceivingPolicy } from '../../../utils/receivingPolicy';
import { canDeleteTransferManifest, isTransferManager } from '../../../utils/transferGovernance';
import { TransferLineItemRow } from './TransferLineItemRow';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';

interface TransferJobDetailsProps {
    selectedJob: WMSJob | null;
    setSelectedJob: (job: WMSJob | null) => void;
    isDetailsOpen: boolean;
    setIsDetailsOpen: (val: boolean) => void;
    products: Product[];
    sites: Site[];
    user: User | null;
    activeSite: Site | null;
    wmsJobsService: any;
    addNotification: (type: string, message: string) => void;
    refreshData: () => Promise<void>;
    setActiveTransferJob: (job: WMSJob | null) => void;
    setTransferReceiveMode: (val: boolean) => void;
    setTransferReceiveItems: (items: ReceivingItem[]) => void;
    onResolveDiscrepancy?: (job: WMSJob, item: any, index: number) => void;
}

export const TransferJobDetails: React.FC<TransferJobDetailsProps> = ({
    selectedJob,
    setSelectedJob,
    isDetailsOpen,
    products,
    sites,
    user,
    activeSite,
    wmsJobsService,
    addNotification,
    refreshData,
    setActiveTransferJob,
    setTransferReceiveMode,
    setTransferReceiveItems,
    onResolveDiscrepancy
}) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { settings, effectiveCountry } = useData();
    const isBlindReceiving = resolveReceivingPolicy(settings, effectiveCountry).blind;
    const approval = useApproveTransferPicking();
    const [loading, setLoading] = useState<'approve' | 'reject' | 'delete' | null>(null);
    const isVisible = Boolean(selectedJob && isDetailsOpen && !['PICK', 'PACK', 'DISPATCH'].includes(selectedJob.type));
    const dialogRef = useFulfillmentDialogFocus(isVisible, () => setSelectedJob(null), !loading);

    if (!selectedJob || !isVisible) return null;

    const isManager = isTransferManager(user);
    const transferStatus = selectedJob.transferStatus || selectedJob.status || 'Requested';
    const isAlreadyReceived = transferStatus === 'Received' || selectedJob.status === 'Completed';
    const isInboundDestination = !activeSite || selectedJob.destSiteId === activeSite.id;
    const isBlindInbound = isBlindReceiving && !isAlreadyReceived && isInboundDestination && ['In-Transit', 'Shipped', 'Delivered', 'Partially Delivered'].includes(transferStatus);
    const deletionPerm = canDeleteTransferManifest(selectedJob, user);

    const handleApprove = async () => {
        setLoading('approve');
        try {
            await approval.mutateAsync(selectedJob.id);
            addNotification('success', 'Transfer approved');
            await refreshData();
            setSelectedJob(null);
        } catch (e: any) {
            addNotification('alert', e.message);
        } finally {
            setLoading(null);
        }
    };

    const handleReject = async () => {
        setLoading('reject');
        try {
            await wmsJobsService.update(selectedJob.id, { transferStatus: 'Rejected', approvedBy: user?.name } as any);
            addNotification('success', 'Rejected');
            await refreshData();
            setSelectedJob(null);
        } catch (e: any) {
            addNotification('alert', e.message);
        } finally {
            setLoading(null);
        }
    };

    const handleDelete = () => navigate('/approvals');

    const resolvedLineItems = (selectedJob.lineItems && selectedJob.lineItems.length > 0)
        ? selectedJob.lineItems
        : Array.isArray((selectedJob as any).items)
            ? (selectedJob as any).items.map((it: any) => ({
                productId: it.productId || it.product_id || it.id,
                sku: it.sku || it.barcode || '',
                name: it.name || it.productName || it.product_name || 'Item',
                expectedQty: it.quantity ?? it.qty ?? it.expectedQty ?? 0,
                deliveredQty: it.deliveredQty ?? it.quantity ?? 0,
                receivedQty: it.receivedQty,
                unit: it.unit,
                size: it.size,
                status: it.status || 'Pending'
            }))
            : Array.isArray((selectedJob as any).line_items)
                ? (selectedJob as any).line_items
                : [];

    const totalItems = resolvedLineItems.length || selectedJob.items || 0;

    const getLocalizedStatus = (status: string) => {
        switch (status) {
            case 'Requested': return t('warehouse.requested');
            case 'Approved': return t('warehouse.putaway.confirmLocation');
            case 'Picking': return t('warehouse.picking');
            case 'Picked': return t('warehouse.picking') + ' (OK)';
            case 'Packed': return t('warehouse.packed');
            case 'Shipped': return t('warehouse.inTransitLabel').split(' ')[0];
            case 'In-Transit': return t('warehouse.inTransitLabel');
            case 'Delivered': return t('warehouse.delivered');
            case 'Received': return t('warehouse.received');
            default: return status;
        }
    };

    return (
        <div className="workspace-modal fixed inset-0 z-[150] flex items-center justify-center p-4 bg-[color-mix(in_srgb,var(--theme-overlay)_70%,transparent)]">
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('warehouse.transferDetails')} className="ui-dialog w-full max-w-4xl max-h-[90dvh] flex flex-col overflow-hidden relative">
                {/* Header */}
                <div className="px-5 sm:px-6 py-4 border-b border-[var(--theme-border)] bg-[var(--theme-bg-card)] shrink-0 z-10">
                    <div className="flex justify-between items-center gap-3 min-w-0">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] flex items-center justify-center text-[var(--theme-accent)] shrink-0">
                                <Truck size={20} />
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h2 className="min-w-0 text-base font-bold text-[var(--theme-text-primary)] tracking-tight break-words">
                                        {t('warehouse.transferDetails')}
                                    </h2>
                                    <span className="px-2 py-0.5 rounded-md bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[11px] font-mono tabular-nums font-semibold text-[var(--theme-accent)] uppercase">
                                        #{formatJobId(selectedJob)}
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[var(--theme-text-secondary)] font-medium">
                                    <span className="flex items-center gap-1.5 text-[var(--theme-text-primary)] font-semibold">
                                        <span className={`w-2 h-2 rounded-full ${transferStatus === 'Received' ? 'bg-[var(--theme-status-success)]' : 'bg-[var(--theme-status-warning)]'}`} />
                                        {getLocalizedStatus(transferStatus)}
                                    </span>
                                    <span>•</span>
                                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                        selectedJob.priority === 'Critical'
                                            ? 'border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)] bg-[var(--theme-status-danger-bg)]'
                                            : selectedJob.priority === 'High'
                                                ? 'border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] bg-[var(--theme-status-warning-bg)]'
                                                : 'border-[var(--theme-border)] text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)]'
                                    }`}>
                                        {selectedJob.priority || 'Normal'}
                                    </span>
                                    <span>•</span>
                                    <span>Req: <strong className="text-[var(--theme-text-primary)]">{selectedJob.requestedBy || 'System'}</strong></span>
                                    {selectedJob.approvedBy && (
                                        <>
                                            <span>•</span>
                                            <span>Appr: <strong className="text-[var(--theme-text-primary)]">{selectedJob.approvedBy}</strong></span>
                                        </>
                                    )}
                                    <span>•</span>
                                    <span className="flex items-center gap-1 font-mono tabular-nums">
                                        <Clock size={12} className="text-[var(--theme-text-secondary)]" />
                                        {new Date(selectedJob.createdAt || (selectedJob as any).date || '').toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                    </span>
                                </div>
                                <TransferEvidenceTimeline record={selectedJob} />
                            </div>
                        </div>
                        <button
                            onClick={() => setSelectedJob(null)}
                            aria-label={t('warehouse.dismiss')}
                            className="ui-action ui-action--ghost min-h-11 min-w-11 shrink-0"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-3 custom-scrollbar z-10">
                    <div className="flex items-center justify-between pb-2 border-b border-[var(--theme-border)]">
                        <h3 className="font-semibold text-[var(--theme-accent)] flex items-center gap-2 text-xs uppercase tracking-wider">
                            <Package size={14} /> {t('warehouse.transferRequest')}
                        </h3>
                        <span className="text-[11px] font-mono tabular-nums text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)] px-2.5 py-0.5 rounded-lg border border-[var(--theme-border)] uppercase">
                            {totalItems} {t('warehouse.itemPlural')}
                        </span>
                    </div>

                    <div className="space-y-2">
                        {resolvedLineItems.map((item: any, idx: number) => {
                            const product = products.find(p => p.id === item.productId || p.sku === item.sku);
                            return (
                                <TransferLineItemRow
                                    key={idx}
                                    item={item}
                                    idx={idx}
                                    product={product}
                                    selectedJob={selectedJob}
                                    onResolveDiscrepancy={onResolveDiscrepancy}
                                    t={t}
                                    isBlindExpected={isBlindInbound}
                                />
                            );
                        })}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-5 sm:px-6 py-3 border-t border-[var(--theme-border)] bg-[var(--theme-bg-card)] flex flex-wrap items-center justify-between gap-3 shrink-0 z-10">
                    <div className="flex items-center gap-2 text-xs font-medium text-[var(--theme-text-secondary)]">
                        <span className="text-[11px] text-[var(--theme-accent)] font-semibold uppercase tracking-wider">{t('warehouse.routeLabel')}:</span>
                        {(() => {
                            const srcSite = sites.find(x => x.id === selectedJob.sourceSiteId);
                            const destSite = sites.find(x => x.id === selectedJob.destSiteId);
                            return (
                                <div className="flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-md bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-primary)] font-medium text-[11px]">
                                        {srcSite?.name || selectedJob.sourceSiteId}
                                    </span>
                                    <ArrowRight size={12} className="text-[var(--theme-accent)] shrink-0" />
                                    <span className="px-2 py-0.5 rounded-md bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-primary)] font-medium text-[11px]">
                                        {destSite?.name || selectedJob.destSiteId}
                                    </span>
                                </div>
                            );
                        })()}
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                        {['Requested', 'Draft', 'Pending'].includes(transferStatus) && isManager && (
                            <button
                                onClick={handleApprove}
                                disabled={loading !== null}
                                className="px-4 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider bg-[var(--theme-status-success-bg)] bg-[var(--theme-status-success-bg)] text-[var(--theme-text-primary)] shadow-sm transition-opacity flex items-center gap-1.5 min-h-[44px] disabled:opacity-50"
                            >
                                {loading === 'approve' ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                                <span>{t('warehouse.approveTransfer')}</span>
                            </button>
                        )}
                        {['Requested', 'Draft', 'Pending'].includes(transferStatus) && isManager && (
                            <button
                                onClick={handleReject}
                                disabled={loading !== null}
                                className="px-4 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider bg-[var(--theme-status-danger-bg)] bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] hover:text-[var(--theme-text-primary)] border border-[var(--theme-status-danger-border)] transition-colors flex items-center gap-1.5 min-h-[44px] disabled:opacity-50"
                            >
                                {loading === 'reject' ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                                <span>{t('warehouse.rejectTransfer')}</span>
                            </button>
                        )}
                        {deletionPerm.canDelete && (
                            <button
                                onClick={handleDelete}
                                disabled={loading !== null}
                                className="px-4 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider bg-[var(--theme-bg-subtle)] bg-[var(--theme-status-danger-bg)] hover:text-[var(--theme-text-primary)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] transition-colors flex items-center gap-1.5 min-h-[44px] disabled:opacity-50"
                            >
                                <ClipboardCheck size={14} />
                                <span>{t('warehouse.deleteManifest')}</span>
                            </button>
                        )}
                        {canInspectTransferArrival(selectedJob, user?.role, activeSite?.id) && (
                            <button
                                onClick={() => {
                                    const itemsToReceive: ReceivingItem[] = resolvedLineItems.map((item: any) => ({
                                        id: item.id,
                                        productId: item.productId || item.product_id || item.id,
                                        productName: item.name || item.productName || item.product_name,
                                        expectedQty: item.requestedMeasureQty ?? item.expectedQty ?? item.quantity ?? 0,
                                        receivedQty: isBlindReceiving
                                            ? (item.receivedQty !== undefined ? item.receivedQty : 0)
                                            : (item.deliveredQty !== undefined ? item.deliveredQty : (item.receivedQty !== undefined ? item.receivedQty : (item.requestedMeasureQty ?? item.expectedQty ?? item.quantity ?? 0))),
                                        unit: item.unit,
                                        size: item.size,
                                        packQuantity: item.packQuantity,
                                        packageType: item.packageType,
                                        customAttributes: item.customAttributes,
                                        requestedMeasureQty: item.requestedMeasureQty,
                                        sku: item.sku,
                                        condition: (item.condition as any) || 'Good'
                                    }));
                                    setActiveTransferJob(selectedJob);
                                    setTransferReceiveItems(itemsToReceive);
                                    setTransferReceiveMode(true);
                                    setSelectedJob(null);
                                }}
                                className="px-4 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] hover:opacity-90 shadow-sm transition-opacity flex items-center gap-1.5 min-h-[44px] disabled:opacity-50"
                            >
                                <Package size={14} />
                                <span>{t('warehouse.received')}</span>
                            </button>
                        )}
                        <button
                            onClick={() => setSelectedJob(null)}
                            className="px-4 py-2 rounded-xl font-semibold text-xs uppercase tracking-wider border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] transition-colors min-h-[44px]"
                        >
                            {t('warehouse.dismiss')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TransferJobDetails;
