import { matchesPutawayBarcode } from '../../../../utils/putawayBarcode';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { PutawayBinLotConflictError } from '../../../../utils/putawayErrors';
import { logger } from '../../../../utils/logger';
import { normalizeLocation } from '../../../../utils/locationTracking';
import { WMSJob, JobItem, Product } from '../../../../types';

interface UsePutawayScanningDeps {
    selectedJob: WMSJob | null;
    currentItem: JobItem | undefined;
    currentProduct: Product | undefined;
    scannedLocation: string;
    setScannedLocation: (v: string) => void;
    setLocationOccupants: (occupants: Product[]) => void;
    isSubmitting: boolean;
    isSubmittingRef: React.RefObject<boolean>;
    setIsSubmitting: (v: boolean) => void;
    putawayStock: (params: any) => Promise<any>;
    updateJobItem: (jobId: string, itemIndex: number, status: string, expectedQty: number, scannedLocation: string) => Promise<any>;
    completeJob: (jobId: string, userId: string, active: boolean, nextItems: any[], timestamp?: string) => Promise<any>;
    addNotification: (type: 'success' | 'alert' | 'info' | 'error', message: string) => void;
    activeSite: any;
    allProducts: Product[];
    user: any;
    setSelectedJob: (job: WMSJob | null) => void;
    setIsScannerOpen: (open: boolean) => void;
}

export const usePutawayScanning = (deps: UsePutawayScanningDeps) => {
    const { t } = useLanguage();
    const {
        selectedJob,
        currentItem,
        currentProduct,
        scannedLocation,
        setScannedLocation,
        setLocationOccupants,
        isSubmitting,
        isSubmittingRef,
        setIsSubmitting,
        putawayStock,
        updateJobItem,
        completeJob,
        addNotification,
        activeSite,
        allProducts,
        user,
        setSelectedJob,
        setIsScannerOpen
    } = deps;

    const handleScanLocation = async (loc: string) => {
        const normalized = normalizeLocation(loc);

        if (!normalized) {
            addNotification('error', t('warehouse.putaway.invalidBin'));
            throw new Error('Invalid location format');
        }

        addNotification('info', t('warehouse.putaway.binScanned', { location: normalized }));
    };

    const handleScanItem = async (barcode: string, quantityToPutaway?: number) => {
        if (!selectedJob || !currentItem) throw new Error('No pending putaway line. Refresh the job.');
        if (isSubmitting || isSubmittingRef.current) {
            logger.warn('PutawayTab', "⚠️ Already submitting putaway. Ignoring duplicate scan.");
            throw new Error('A placement is already being saved.');
        }

        // [NEW] Enforce location scan first
        if (!scannedLocation) {
            addNotification('alert', t('warehouse.putaway.scanLocation'));
            throw new Error('Location not scanned');
        }

        const normalized = barcode.toUpperCase().trim();
        const product = currentProduct;

        const isValid = matchesPutawayBarcode(normalized, currentItem, product);

        if (!isValid) {
            addNotification('alert', t('warehouse.putaway.wrongItem'));
            throw new Error('Wrong item');
        }

        // Putaway keeps the persisted line order. Equal SKUs may belong to different lots.
        const itemIndex = selectedJob.lineItems.indexOf(currentItem);
        if (itemIndex < 0 || ['Picked', 'Completed', 'Short', 'Discontinued'].includes(currentItem.status)) {
            throw new Error(t('warehouse.putaway.lineUnavailable'));
        }
        const requestedQty = quantityToPutaway ?? currentItem.expectedQty;
        if (!Number.isFinite(requestedQty) || requestedQty <= 0 || requestedQty > currentItem.expectedQty) {
            throw new Error('Enter a positive physical quantity no greater than this job item quantity.');
        }
        if (selectedJob.siteId !== activeSite?.id || !['Pending', 'In-Progress'].includes(selectedJob.status)) throw new Error('Select an active job at this receiving facility.');

        if (isSubmittingRef.current !== undefined) {
            (isSubmittingRef as any).current = true;
        }
        setIsSubmitting(true);
        try {
            // Capture a single timestamp for consistency across inventory and putaway history
            const putawayTimestamp = new Date().toISOString();

            const qty = requestedQty;

            // 2. Putaway Stock Logic (Replaces adjustStock + relocate)
            await putawayStock({
                jobId: selectedJob.id, itemIndex,
                sku: currentItem.sku || '',
                location: scannedLocation,
                quantity: qty,
                siteId: activeSite?.id,
                type: 'IN',
                expiryDate: currentItem.expiryDate,
                batchNumber: currentItem.batchNumber,
                sourceProductId: currentItem.productId,
                timestamp: putawayTimestamp,
                // Pass PO attributes from job line item → product record
                size: currentItem.size,
                brand: currentItem.brand,
                unit: currentItem.unit,
                image: (currentItem as any).image,
                packQuantity: currentItem.packQuantity,
                packageType: (currentItem as any).packageType,
                caseSize: (currentItem as any).caseSize,
                category: currentItem.category,
                retailPrice: currentItem.retailPrice,
                customAttributes: currentItem.customAttributes,
                description: currentItem.description,
                minStock: currentItem.minStock,
                maxStock: currentItem.maxStock
            });

            // 1. Update Job Item Status — use findIndex (not indexOf) to avoid reference mismatch
            const itemStatus = qty < currentItem.expectedQty ? 'Short' : 'Picked';
            // The placement RPC already saved the job line with the stock movement.

            addNotification('success', t('warehouse.putaway.placementSaved'));

            // 3. Update Local Job State
            const nextItems = [...selectedJob.lineItems];
            nextItems[itemIndex] = { ...currentItem, status: itemStatus, pickedQty: qty, location: scannedLocation };

            // Placement is committed independently of completion: preserve it before any follow-up.
            setSelectedJob({ ...selectedJob, lineItems: nextItems });
            setScannedLocation('');
            setLocationOccupants([]);

            // 4. Auto-Complete: If all items are done, complete the job automatically
            const allDone = nextItems.every(i => !i || i.status === 'Picked' || i.status === 'Short' || i.status === 'Completed');
            logger.debug('PutawayTab', '📍 [PUTAWAY] allDone');

            if (allDone) {
                logger.debug('PutawayTab', '🏁 [PUTAWAY] Auto-completing job');
                try {
                    await completeJob(selectedJob.id, user?.id || 'Worker', false, nextItems, putawayTimestamp);
                } catch (error) {
                    logger.error('PutawayTab', 'Stock placed but job completion was not confirmed', error);
                    addNotification('alert', t('warehouse.putaway.completionUnconfirmed'));
                    setIsScannerOpen(false);
                    return;
                }
                addNotification('success', t('warehouse.jobCompletedSuccess', { id: selectedJob.jobNumber || selectedJob.id }));
                setIsScannerOpen(false);
                setSelectedJob(null);
            } else {
                setSelectedJob({ ...selectedJob, lineItems: nextItems });
            }

        } catch (e) {
            logger.error('PutawayTab', '❌ [PUTAWAY] Error:', e);
            const message = e instanceof PutawayBinLotConflictError ? t('warehouse.putaway.binLotConflict') : t('warehouse.putaway.placementFailed');
            addNotification('alert', message);
            if (e instanceof PutawayBinLotConflictError) throw new PutawayBinLotConflictError(message);
            throw e;
        } finally {
            if (isSubmittingRef.current !== undefined) {
                (isSubmittingRef as any).current = false;
            }
            setIsSubmitting(false);
        }
    };

    return { handleScanLocation, handleScanItem };
};
