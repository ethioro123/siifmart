import { isExactPackQuantity } from '../../../../utils/packScanValidation';
import React, { useState, useRef } from 'react';
import { useFulfillment } from '../../FulfillmentContext';
import { PackJobModal, type PackBoxDetails } from '../PackJobModal';
import { PackScanner } from '../PackScanner';
import { PackDiscrepancyModal } from '../PackDiscrepancyModal';
import { PackDetailsModal } from '../PackDetailsModal';
import { ReturnToWarehouseModal } from '../../returns/ReturnToWarehouseModal';
import { FulfillmentSuccessScreen } from '../../FulfillmentSuccessScreen';
import { WMSJob } from '../../../../types';
import { useStartPackJob } from '../../../../hooks/useStartPackJob';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { logger } from '../../../../utils/logger';
import { usePackLabelPrint } from '../hooks/usePackLabelPrint';

interface PackModalsContainerProps {
    selectedPackJob: WMSJob | null;
    setSelectedPackJob: React.Dispatch<React.SetStateAction<WMSJob | null>>;
    isPackModalOpen: boolean;
    setIsPackModalOpen: (val: boolean) => void;
    isScannerOpen: boolean;
    setIsScannerOpen: (val: boolean) => void;
    isDiscrepancyModalOpen: boolean;
    setIsDiscrepancyModalOpen: (val: boolean) => void;
    isDetailsOpen: boolean;
    setIsDetailsOpen: (val: boolean) => void;
    returnJob: WMSJob | null;
    setReturnJob: (val: WMSJob | null) => void;
    showSuccessScreen: boolean;
    setShowSuccessScreen: (val: boolean) => void;
    completedJobInfo: any;
    setCompletedJobInfo: (val: any) => void;
    setViewMode: (val: 'Process' | 'History') => void;
    onReturnSubmitted: () => void;
}

export const PackModalsContainer: React.FC<PackModalsContainerProps> = ({
    selectedPackJob,
    setSelectedPackJob,
    isPackModalOpen,
    setIsPackModalOpen,
    isScannerOpen,
    setIsScannerOpen,
    isDiscrepancyModalOpen,
    setIsDiscrepancyModalOpen,
    isDetailsOpen,
    setIsDetailsOpen,
    returnJob,
    setReturnJob,
    showSuccessScreen,
    setShowSuccessScreen,
    completedJobInfo,
    setCompletedJobInfo,
    setViewMode,
    onReturnSubmitted
}) => {
    const {
        sites,
        filteredProducts,
        products,
        user,
        employees,
        updateJobItem,
        completeJob,
        addNotification,
        resolveOrderRef,
        refreshData,
        deleteJob
    } = useFulfillment();

    const { t } = useLanguage();
    const startPack = useStartPackJob();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const completionLock = useRef(false);
    const [discrepancyCount, setDiscrepancyCount] = useState<{ line: number; count: number } | null>(null);

    const { handlePrintLabel, handleReprintLabel, getLabelQtyAndUnit, isPrinting } = usePackLabelPrint({
        products,
        sites,
        resolveOrderRef,
        employees,
        addNotification
    });

    // Handler for scanner confirm pack (scan-to-verify per item)
    const handleScanConfirmPack = async (itemIndex: number, qty: number) => {
        if (!selectedPackJob) return;

        const item = selectedPackJob.lineItems![itemIndex];

        // qty coming in from PackScanner is already the CASES count (e.g. 20 packs),
        // NOT the base measure — scanner now pre-fills expectedQty directly, so no conversion needed.
        const casesQty = qty;

        const expectedQty = item.expectedQty || 1;
        if (!isExactPackQuantity(casesQty, expectedQty)) throw new Error('Record the exact physical quantity before confirming packing.');
        const isPacked = true;
        const newStatus = isPacked ? 'Picked' : 'In-Progress';

        await updateJobItem(selectedPackJob.id, itemIndex, newStatus, casesQty, undefined, {
            packed: isPacked,
            packedQty: casesQty
        });

        const updatedLineItems = [...(selectedPackJob.lineItems || [])];
        updatedLineItems[itemIndex] = {
            ...updatedLineItems[itemIndex],
            status: newStatus as any,
            packed: isPacked,
            packedQty: casesQty
        };

        setSelectedPackJob({ ...selectedPackJob, lineItems: updatedLineItems, trackingNumber: selectedPackJob.trackingNumber });
    };

    const handleScannerComplete = async () => {
        if (!selectedPackJob) return;
        setIsScannerOpen(false);
        setIsPackModalOpen(true);
    };

    const handleCompleteJob = async (boxDetails: PackBoxDetails) => {
        if (!selectedPackJob || completionLock.current) return;
        completionLock.current = true;
        setIsSubmitting(true);
        try {
            const result = await completeJob(selectedPackJob.id, user?.name || '', false, selectedPackJob.lineItems, undefined, {
                carton: boxDetails.boxSize, grossKg: boxDetails.scaleWeight, seal: boxDetails.sealSerialNumber
            });
            if (!result?.job || !result?.dispatch) throw new Error('Packing completion was not confirmed');
            setIsPackModalOpen(false);
            
            setCompletedJobInfo({
                id: result.job.id,
                jobNumber: result.job.jobNumber,
                type: 'PACK',
                chainedJobId: result.dispatch.jobNumber || result.dispatch.id
            });
            setShowSuccessScreen(true);
            
            setSelectedPackJob(null);
        } catch (err) {
            logger.error('Packing', 'Completion failed', err);
            addNotification('alert', t('warehouse.packing.packCompletionUnconfirmed'));
        } finally {
            completionLock.current = false;
            setIsSubmitting(false);
        }
    };

    return (
        <>
            {selectedPackJob && (
                <>
                    <PackJobModal
                        isOpen={isPackModalOpen}
                        onClose={() => { setIsPackModalOpen(false); setSelectedPackJob(null); }}
                        job={selectedPackJob}
                        user={user}
                        sites={sites}
                        products={filteredProducts}
                        onStartPack={async target => {
                            try {
                                const started = await startPack.mutateAsync(target.id);
                                setSelectedPackJob(current => current?.id === started.id ? started : current);
                            } catch (error) {
                                logger.error('Packing', 'Start failed', error);
                                addNotification('alert', t('warehouse.packing.packStartUnconfirmed'));
                                throw error;
                            }
                        }}
                        onCompleteJob={handleCompleteJob}
                        onPrintLabel={(boxDetails) => handlePrintLabel(selectedPackJob, boxDetails)}
                        isSubmitting={isSubmitting || isPrinting || startPack.isPending}
                        resolveOrderRef={resolveOrderRef}
                        onOpenScanner={() => {
                            setIsPackModalOpen(false);
                            setIsScannerOpen(true);
                        }}
                        onFlagDiscrepancy={() => setIsDiscrepancyModalOpen(true)}
                        onDeleteJob={deleteJob}
                    />

                    {isScannerOpen && (
                        <PackScanner
                            job={selectedPackJob}
                            products={filteredProducts}
                            onClose={() => {
                                setIsScannerOpen(false);
                                setIsPackModalOpen(true);
                            }}
                            onFlagDiscrepancy={(line, count) => { setDiscrepancyCount({ line, count }); setIsDiscrepancyModalOpen(true); }}
                            onConfirmPack={handleScanConfirmPack}
                            onCompleteJob={handleScannerComplete}
                            isProcessing={isSubmitting || isPrinting}
                        />
                    )}

                    {/* Pack Discrepancy Modal */}
                    <PackDiscrepancyModal
                        isOpen={isDiscrepancyModalOpen}
                        onClose={() => { setIsDiscrepancyModalOpen(false); setDiscrepancyCount(null); }}
                        initialLine={discrepancyCount?.line}
                        initialCount={discrepancyCount?.count}
                        job={selectedPackJob}
                        currentUser={user}
                        addNotification={addNotification}
                        refreshData={refreshData}

                    />
                </>
            )}

            {/* HISTORY DETAILS MODAL */}
            {isDetailsOpen && selectedPackJob && (selectedPackJob.status === 'Completed' || selectedPackJob.status === 'Cancelled') && (
                <PackDetailsModal
                    selectedItem={selectedPackJob}
                    onClose={() => {
                        setIsDetailsOpen(false);
                        setSelectedPackJob(null);
                    }}
                    resolveOrderRef={resolveOrderRef}
                    employees={employees}
                    sites={sites}
                    products={products}
                    onReturn={(job) => setReturnJob(job)}
                    onReprintLabel={handleReprintLabel}
                />
            )}

            {/* RETURN MODAL */}
            {returnJob && (
                <ReturnToWarehouseModal
                    job={returnJob}
                    products={products || []}
                    user={user}
                    onClose={() => setReturnJob(null)}
                    addNotification={addNotification || (() => { })}
                    onSubmitted={onReturnSubmitted}
                />
            )}

            {/* SUCCESS SCREEN */}
            <FulfillmentSuccessScreen
                isOpen={showSuccessScreen}
                onClose={() => setShowSuccessScreen(false)}
                jobData={completedJobInfo}
                title={t('warehouse.packing.packCompletedTitle')}
                message={t('warehouse.packing.handoffConfirmed')}
                handoffMessage={completedJobInfo?.chainedJobId ? t('warehouse.packing.dispatchReference', { reference: completedJobInfo.chainedJobId }) : undefined}
                onViewHistory={() => {
                    setShowSuccessScreen(false);
                    setViewMode('History');
                }}
            />
        </>
    );
};
export default PackModalsContainer;
