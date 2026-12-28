import React, { useMemo, useState, useEffect } from 'react';
import { MapPin, Navigation, Truck, CheckCircle, Shield } from 'lucide-react';
import { WMSJob, Site, User, Product } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import Pagination from '../../shared/Pagination';
import { PartialDeliveryModal } from './PartialDeliveryModal';
import { canManageDispatch, getShipmentPhase, getShipmentQuantity } from '../../../utils/shipmentWorkflow';

interface DriverActiveMissionProps {
    t: (key: string) => string; filteredJobs: WMSJob[]; employees: any[];
    user: User | null; sites: Site[]; products: Product[];
    setSelectedJob: (job: WMSJob | null) => void; setIsDetailsOpen: (val: boolean) => void;
    processingJobIds: Set<string>; setProcessingJobIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    refreshData: () => Promise<void>; refreshJobs?: () => void; addNotification: (type: string, message: string) => void;
    globalSearch: string;
}

export const DriverActiveMission: React.FC<DriverActiveMissionProps> = ({
    t, filteredJobs, employees, user, sites, products, setSelectedJob, setIsDetailsOpen, processingJobIds, setProcessingJobIds, refreshData, refreshJobs, addNotification, globalSearch
}) => {
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 5;
    const [partialDeliveryJob, setPartialDeliveryJob] = useState<WMSJob | null>(null);

    useEffect(() => {
        setCurrentPage(1);
    }, [globalSearch]);

    const myJobs = useMemo(() => {
        const result = filteredJobs.filter(job => getShipmentPhase(job) === 'in-transit');
        const query = globalSearch.toLowerCase().trim();
        if (!query) return result;
        return result.filter(j => formatJobId(j).toLowerCase().includes(query) || sites.find(s => s.id === j.destSiteId)?.name?.toLowerCase().includes(query) || j.trackingNumber?.toLowerCase().includes(query));
    }, [filteredJobs, employees, user, globalSearch, sites]);

    const totalPages = Math.ceil(myJobs.length / ITEMS_PER_PAGE);
    useEffect(() => setCurrentPage(page => Math.min(page, Math.max(1, totalPages))), [totalPages]);
    const paginatedJobs = useMemo(() => myJobs.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE), [myJobs, currentPage]);

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
                <h4 className="text-xs font-semibold text-[var(--theme-text-secondary)] flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-[var(--theme-primary)]" />
                    {t('warehouse.docks.currentMission') || 'Active Mission'}
                </h4>
            </div>

            {myJobs.length === 0 ? (
                <div className="bg-[var(--theme-bg-subtle)] border border-dashed border-[var(--theme-border)] rounded-2xl p-8 text-center">
                    <div className="w-12 h-12 bg-[var(--theme-bg-card)] rounded-2xl flex items-center justify-center mx-auto mb-3 border border-[var(--theme-border)]"><Shield className="text-[var(--theme-text-muted)]" size={24} /></div>
                    <p className="text-xs text-[var(--theme-text-muted)] font-medium">{globalSearch ? t('warehouse.archiveEmpty') : t('warehouse.driverHub.noActiveJob')}</p>
                </div>
            ) : (
                <div className="space-y-2 sm:space-y-4">
                    {paginatedJobs.map((job, idx) => {
                        const destSite = sites.find(s => s.id === job.destSiteId);
                        const isPending = job.status === 'Pending';
                        const stopNumber = (currentPage - 1) * ITEMS_PER_PAGE + idx + 1;
                        const isFirst = stopNumber === 1 && !isPending;
                        return (
                            <div key={job.id} className={`group rounded-xl sm:rounded-2xl transition-colors border shadow-xs ${isPending ? 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] opacity-60' : isFirst ? 'bg-[var(--theme-bg-card)] border-[var(--theme-primary)]/40 ring-1 ring-[var(--theme-primary)]/20' : 'bg-[var(--theme-bg-card)] border-[var(--theme-border)]'}`}>
                                <div className="p-2.5 sm:p-4 flex flex-col gap-2 sm:gap-3">
                                    {/* Stop Header */}
                                    <div className="flex flex-wrap justify-between items-center gap-2 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                                            <span className="px-2 py-0.2 sm:px-2.5 sm:py-0.5 rounded-full bg-[var(--theme-primary)]/10 text-[var(--theme-primary)] text-[10px] sm:text-xs font-semibold border border-[var(--theme-primary)]/20">
                                                {t('warehouse.driverHub.stop')} {stopNumber}
                                            </span>
                                            <span className="text-[10px] sm:text-xs font-mono font-medium text-[var(--theme-text-secondary)] break-all">#{formatJobId(job)}</span>
                                        </div>
                                        <span className="px-2 py-0.2 sm:px-2.5 sm:py-0.5 rounded-full text-[10px] sm:text-xs font-semibold border bg-[var(--theme-primary)]/10 text-[var(--theme-primary)] border-[var(--theme-primary)]/20">
                                            {job.transferStatus === 'In-Transit' || job.transferStatus === 'Shipped' ? t('warehouse.driverHub.inTransit') : t('warehouse.active')}
                                        </span>
                                    </div>

                                    {/* Destination & Address */}
                                    <button type="button" onClick={() => { setSelectedJob(job); setIsDetailsOpen(true); }} className="min-h-11 cursor-pointer text-start hover:opacity-80 transition-opacity min-w-0">
                                        <h3 className="text-xs sm:text-base font-semibold text-[var(--theme-text-primary)] leading-tight tracking-tight break-words">{destSite?.name || t('warehouse.driverHub.customer')}</h3>
                                        <div className="flex items-start gap-1 text-[var(--theme-text-secondary)] mt-0.5 sm:mt-1 min-w-0">
                                            <MapPin size={12} className="mt-0.5 shrink-0 text-[var(--theme-primary)] sm:w-3.5 sm:h-3.5" />
                                            <p className="text-[10px] sm:text-xs leading-relaxed break-words min-w-0">
                                                {destSite?.address || t('warehouse.driverHub.addressPending')}{job.location ? ` • ${job.location}` : ''}
                                            </p>
                                        </div>
                                    </button>

                                    {/* Simplified Mobile-Friendly Manifest */}
                                    {(() => {
                                        const lineItems = job.lineItems || (job as any).line_items || [];
                                        if (lineItems.length === 0) return null;
                                        return (
                                            <div className="p-2 sm:p-3 bg-[var(--theme-bg-subtle)] rounded-lg sm:rounded-xl border border-[var(--theme-border)]">
                                                <div className="flex flex-wrap gap-1 sm:gap-1.5">
                                                    {lineItems.slice(0, 3).map((item: any, idxItem: number) => {
                                                        const qty = getShipmentQuantity(item);
                                                        return (
                                                            <span key={idxItem} className="inline-flex items-center gap-1 bg-[var(--theme-bg-card)] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg text-[10px] sm:text-xs text-[var(--theme-text-secondary)] font-medium border border-[var(--theme-border)] max-w-full min-w-0 sm:max-w-[170px]">
                                                                <span className="min-w-0 break-words">{item.name || item.sku}</span>
                                                                <span className="font-bold font-mono tabular-nums text-[var(--theme-text-primary)] shrink-0">x{qty}</span>
                                                            </span>
                                                        );
                                                    })}
                                                    {lineItems.length > 3 && (
                                                        <span className="inline-flex items-center bg-[var(--theme-bg-card)] px-2 py-0.5 sm:py-1 rounded-md sm:rounded-lg text-[10px] sm:text-xs text-[var(--theme-primary)] font-semibold border border-[var(--theme-primary)]/20">
                                                            + {lineItems.length - 3} {t('warehouse.driverHub.more')}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })()}

                                    {/* Actions & Driver Info */}
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 pt-1.5 sm:pt-2 border-t border-[var(--theme-border)]">
                                        {(() => {
                                            const canSeeGlobalQueue = canManageDispatch(user?.role);
                                            if (canSeeGlobalQueue && job.assignedTo) {
                                                const assignedEmployee = employees.find(e => e.id === job.assignedTo);
                                                return (
                                                    <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-medium text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-[var(--theme-border)] shrink-0">
                                                        <Truck size={12} className="text-[var(--theme-primary)] sm:w-3.5 sm:h-3.5" />
                                                        <span>{t('warehouse.driverFallback')}: {assignedEmployee?.name || t('warehouse.driverFallback')}</span>
                                                    </div>
                                                );
                                            }
                                            return <div />;
                                        })()}

                                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                            {(job.transferStatus === 'In-Transit' || job.transferStatus === 'Shipped') && (
                                                <button onClick={(e) => { e.stopPropagation(); if (destSite?.address) window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destSite.address)}`, '_blank', 'noopener,noreferrer'); else addNotification('info', t('warehouse.driverHub.addressPending')); }} className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 min-h-[34px] sm:min-h-[44px] bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-lg sm:rounded-xl text-xs font-semibold text-[var(--theme-text-primary)] flex items-center justify-center gap-1 sm:gap-1.5 transition-all shadow-xs active:scale-[0.98] touch-manipulation">
                                                    <Navigation size={12} className="text-[var(--theme-primary)] sm:w-3.5 sm:h-3.5" />
                                                    {t('warehouse.driverHub.nav')}
                                                </button>
                                            )}
                                            {(job.transferStatus === 'In-Transit' || job.transferStatus === 'Shipped') ? (
                                                (() => {
                                                    const currentEmp = employees.find(e =>
                                                        (user?.employeeId && e.id === user.employeeId) ||
                                                        e.id === user?.id ||
                                                        (user?.email && e.email?.toLowerCase() === user.email.toLowerCase())
                                                    );
                                                    const empId = user?.employeeId || currentEmp?.id || user?.id;
                                                    const isAssigned = Boolean(job.assignedTo) && (job.assignedTo === empId || job.assignedTo === user?.id);
                                                    const isManagerRole = canManageDispatch(user?.role);
                                                    const canComplete = isAssigned || isManagerRole;

                                                    if (!canComplete) {
                                                        return (
                                                            <button
                                                                disabled
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="px-3 sm:px-4 py-1.5 sm:py-2 min-h-[34px] sm:min-h-[44px] bg-[var(--theme-bg-subtle)] text-[var(--theme-text-muted)] border border-[var(--theme-border)] rounded-lg sm:rounded-xl text-xs font-semibold flex items-center justify-center gap-1 sm:gap-1.5 cursor-not-allowed opacity-60"
                                                                title={t('warehouse.driverHub.assignedDriverOnly')}
                                                            >
                                                                <CheckCircle size={12} className="sm:w-3.5 sm:h-3.5" /> {t('warehouse.driverHub.assignedDriverOnly')}
                                                            </button>
                                                        );
                                                    }

                                                    return (
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); setPartialDeliveryJob(job); }}
                                                            className="px-3 sm:px-5 py-1.5 sm:py-2 min-h-[34px] sm:min-h-[44px] bg-[var(--theme-primary)] hover:opacity-90 text-[var(--theme-primary-text)] rounded-lg sm:rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition-all touch-manipulation cursor-pointer"
                                                        >
                                                            <CheckCircle size={14} className="sm:w-[15px] sm:h-[15px]" /> {t('warehouse.driverHub.recordArrival')}
                                                        </button>
                                                    );
                                                })()
                                            ) : (
                                                <div className="py-1.5 sm:py-2 px-2.5 sm:px-3.5 min-h-[34px] sm:min-h-[44px] bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] rounded-lg sm:rounded-xl text-xs font-semibold text-[var(--theme-status-success-text)] flex items-center justify-center gap-1.5">
                                                    <CheckCircle size={14} className="sm:w-[15px] sm:h-[15px]" /> {t('warehouse.driverHub.completedCaps')}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                    {myJobs.length > ITEMS_PER_PAGE && <div className="mt-4"><Pagination currentPage={currentPage} totalPages={totalPages} totalItems={myJobs.length} itemsPerPage={ITEMS_PER_PAGE} onPageChange={setCurrentPage} isLoading={false} itemName={t('warehouse.driverHub.missionsWord')} /></div>}
                </div>
            )}

            {/* Partial Delivery Modal */}
            {partialDeliveryJob && (
                <PartialDeliveryModal
                    t={t}
                    isOpen={!!partialDeliveryJob}
                    onClose={() => setPartialDeliveryJob(null)}
                    job={partialDeliveryJob}
                    user={user}
                    products={products}
                    sites={sites}
                    addNotification={addNotification as any}
                    refreshData={refreshData}
                    refreshJobs={refreshJobs}
                />
            )}
        </div>
    );
};
