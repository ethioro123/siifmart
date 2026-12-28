import { useState } from 'react';
import { WMSJob, Product, Employee, Site } from '../../../../types';
import { getSellUnit, formatPackagingDescription } from '../../../../utils/units';
import { generatePackLabelHTML } from '../../../../utils/labels/PackLabelGenerator';
import { useLanguage } from '../../../../contexts/LanguageContext';
import type { PackBoxDetails } from '../PackJobModal';
import { logger } from '../../../../utils/logger';
import { printHtmlContent } from '../../../../utils/printHelper';
import { onlineStoreService } from '../../../../services/online-store.service';

async function getOnlineRecipient(job: WMSJob) {
    if (!job.orderRef || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(job.orderRef)) return null;
    return onlineStoreService.getDeliveryDetails(job.orderRef, job.siteId, job.countryCode || job.country_code || 'ET');
}

interface UsePackLabelPrintDeps {
    products: Product[];
    sites: Site[];
    employees?: Employee[];
    resolveOrderRef: (ref?: string) => string;
    addNotification: (type: 'success' | 'alert' | 'info' | 'error', message: string) => void;
}

export const usePackLabelPrint = (deps: UsePackLabelPrintDeps) => {
    const {
        products,
        sites,
        resolveOrderRef,
        employees = [],
        addNotification
    } = deps;

    const { t } = useLanguage();
    const [isPrinting, setIsPrinting] = useState(false);

    const getLabelQtyAndUnit = (item: any, product?: any) => {
        const packed = item.packedQty;
        if (packed !== undefined && packed !== null) {
            const packDesc = formatPackagingDescription(product, packed);
            const unitDef = getSellUnit(product?.unit || item.unit);
            const unitLabel = unitDef.category === 'count' && unitDef.code !== 'UNIT' ? unitDef.shortLabel : 'pk';
            return {
                quantity: packDesc ? `${packed} ${unitLabel} (${packDesc})` : `${packed} ${unitLabel}`,
                unit: unitLabel
            };
        }
        if ((item as any).requestedMeasureQty !== undefined && (item as any).requestedMeasureQty !== null) {
            return {
                quantity: `${(item as any).requestedMeasureQty}`,
                unit: product?.unit || item.unit || 'KG'
            };
        }
        const expected = item.expectedQty || (item as any).quantity || 0;
        const picked = item.pickedQty !== undefined && item.pickedQty !== null ? item.pickedQty : expected;
        const packDesc = formatPackagingDescription(product, picked);
        const unitDef = getSellUnit(product?.unit || item.unit);
        const unitLabel = unitDef.category === 'count' && unitDef.code !== 'UNIT' ? unitDef.shortLabel : 'pk';

        return {
            quantity: packDesc ? `${picked} ${unitLabel} (${packDesc})` : `${picked} ${unitLabel}`,
            unit: unitLabel
        };
    };

    const handlePrintLabel = async (selectedPackJob: WMSJob | null, boxDetails: PackBoxDetails) => {
        if (!selectedPackJob) return;
        setIsPrinting(true);
        try {
            const trackingNum = selectedPackJob.trackingNumber;
            if (!trackingNum) throw new Error('Saved tracking number required.');

            const sourceSite = sites.find(s => s.id === selectedPackJob.siteId);
            const onlineRecipient = await getOnlineRecipient(selectedPackJob);
            const totalItems = selectedPackJob.lineItems?.length || 0;

            const packLabelData: any = {
                orderRef: selectedPackJob.jobNumber || selectedPackJob.orderRef || selectedPackJob.id,
                originalOrderRef: resolveOrderRef(selectedPackJob.orderRef) || (selectedPackJob as any).poNumber,
                fromName: sourceSite?.name,
                fromAddress: sourceSite?.address,
                trackingNumber: trackingNum,
                itemCount: totalItems,
                packageNumber: 1,
                totalPackages: 1,
                customerName: onlineRecipient?.customer_name || (selectedPackJob as any).customerName,
                shippingAddress: onlineRecipient?.delivery_address || (selectedPackJob as any).shippingAddress || boxDetails.destSite?.address,
                specialHandling: {
                    coldChain: !!boxDetails.hasIcePack || boxDetails.boxSize === 'Thermal Cool Box',
                    fragile: !!boxDetails.packingMaterials?.fragileStickers,
                    bubbleWrap: !!boxDetails.packingMaterials?.bubbleWrap,
                    thisSideUp: !!boxDetails.packingMaterials?.thisSideUp,
                    securitySeal: !!boxDetails.packingMaterials?.securitySeal,
                    perishable: false
                },
                destSiteName: onlineRecipient?.customer_name || boxDetails.destSite?.name || boxDetails.destSiteName,
                lineItems: selectedPackJob.lineItems?.map((i: any) => {
                    const product = products.find(p => p.id === i.productId);
                    const qtyInfo = getLabelQtyAndUnit(i, product);
                    return {
                        name: i.name || product?.name || 'Unknown Product',
                        sku: i.sku || product?.sku || 'N/A',
                        quantity: qtyInfo.quantity,
                        unit: qtyInfo.unit
                    };
                })
            };

            const html = await generatePackLabelHTML(packLabelData, { size: 'XL', format: 'Both' });

            printHtmlContent(html);

            addNotification('info', t('warehouse.packing.labelSentToBrowser'));
        } catch (err) {
            logger.error('PackModalsContainer', 'caught error', err as Error);
            addNotification('alert', t('warehouse.packing.labelUnavailable'));
        } finally {
            setIsPrinting(false);
        }
    };

    const handleReprintLabel = async (job: WMSJob, labelSize: string) => {
        setIsPrinting(true);
        try {
            if (job.status !== 'Completed' || !job.trackingNumber) throw new Error('Saved packing label unavailable.');
            const sourceSite = sites.find(s => s.id === job.siteId);
            const destSite = job.destSiteId ? sites.find(s => s.id === job.destSiteId) : undefined;
            const onlineRecipient = await getOnlineRecipient(job);
            const totalItems = job.lineItems?.length || 0;

            const packLabelData: any = {
                orderRef: job.jobNumber || job.orderRef || job.id,
                originalOrderRef: resolveOrderRef(job.orderRef) || (job as any).poNumber,
                fromName: sourceSite?.name,
                fromAddress: sourceSite?.address,
                trackingNumber: job.trackingNumber,
                itemCount: totalItems,
                customerName: onlineRecipient?.customer_name || (job as any).customerName,
                shippingAddress: onlineRecipient?.delivery_address || (job as any).shippingAddress || destSite?.address,
                city: (job as any).city,
                packDate: job.completedAt,
                packerName: employees.find(employee => employee.id === job.completedBy)?.name,
                boxSize: job.packCartonType,
                weight: job.packCartonGrossKg == null ? undefined : String(job.packCartonGrossKg),
                securitySealSerial: job.packSecuritySealSerial,
                specialHandling: {
                    securitySeal: Boolean(job.packSecuritySealSerial),
                    fragile: job.lineItems?.some((i: any) => i.name?.toLowerCase().includes('fragile')),
                    coldChain: job.lineItems?.some((i: any) => i.category === 'Frozen' || i.category === 'Dairy'),
                    perishable: job.lineItems?.some((i: any) => i.category === 'Frozen' || i.category === 'Dairy')
                },
                destSiteName: onlineRecipient?.customer_name || destSite?.name,
                lineItems: job.lineItems?.map((i: any) => {
                    const product = products.find(p => p.id === i.productId);
                    const qtyInfo = getLabelQtyAndUnit(i, product);
                    return {
                        name: i.name || product?.name || 'Unknown Product',
                        sku: i.sku || product?.sku || 'N/A',
                        quantity: qtyInfo.quantity,
                        unit: qtyInfo.unit
                    };
                })
            };

            const html = await generatePackLabelHTML(packLabelData, { size: labelSize, format: 'Both' });

            printHtmlContent(html);

            addNotification('info', t('warehouse.packing.labelSentToBrowser'));
        } catch (err) {
            logger.error('PackModalsContainer', 'caught error', err as Error);
            addNotification('alert', t('warehouse.packing.labelUnavailable'));
        } finally {
            setIsPrinting(false);
        }
    };

    return { handlePrintLabel, handleReprintLabel, getLabelQtyAndUnit, isPrinting };
};
