import { receivingTransactionService } from '../../services/receiving-transaction.service';
import { loadReceivingPOItem } from '../../utils/receivingPOItem';
import { hasValidReceivingCounts } from '../../utils/receivingCountValidation';
import { useCallback, useRef } from 'react';
import { PurchaseOrder, WMSJob, Product, SystemConfig } from '../../types';
import {
    productsService,
    purchaseOrdersService
} from '../../services/supabase.service';
import { logger } from '../../utils/logger';
import { convertToSellableUnits } from './useReceiving';
import { resolveReceivingPolicy, maxReceivable, buildOverReceiveMessage } from '../../utils/receivingPolicy';
import { findMatchingProduct, resolveSmartPutawayLocation, cleanSku } from './receivingSplitHelpers';
import { mergeCustomAttributes, extractProductAttributesFromPOItem } from '../../utils/productAttributes';

interface UseReceivingSplitDeps {
    orders: PurchaseOrder[];
    allOrders: PurchaseOrder[];
    jobs: WMSJob[];
    products: Product[];
    allProducts: Product[];
    activeSite: any;
    setJobs: React.Dispatch<React.SetStateAction<WMSJob[]>>;
    setOrders: (updater: (prev: PurchaseOrder[]) => PurchaseOrder[]) => void;
    setAllOrders: (updater: (prev: PurchaseOrder[]) => PurchaseOrder[]) => void;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
    setProducts?: React.Dispatch<React.SetStateAction<Product[]>>;
    setAllProducts?: React.Dispatch<React.SetStateAction<Product[]>>;
    settings?: SystemConfig;
}

export const useReceivingSplit = (deps: UseReceivingSplitDeps) => {
    const {
        orders, allOrders, jobs, products, allProducts,
        activeSite, setJobs, setOrders, setAllOrders, addNotification,
        setProducts, setAllProducts, settings
    } = deps;

    const receiptLock = useRef(false);
    const retry = useRef<{
        signature: string;
        id: string;
        previous: number;
        drafts: Array<Omit<WMSJob, 'id'>>;
        evidenceId: string;
    } | null>(null);
    const receivePOSplit = useCallback(async (
        poId: string,
        itemId: string,
        variants: Array<{ sku: string; skuType: 'existing' | 'new'; productId?: string; productName?: string; quantity: number; barcode?: string; barcodes?: string[]; expiryDate?: string; batchNumber?: string; condition?: string; }>,
        locationId?: string,
        actionUser?: { name: string; email: string },
        custodyEvidenceId?: string
    ) => {
        if (receiptLock.current) throw new Error('A receipt is already being saved.');
        receiptLock.current = true;
        try {
            if (!hasValidReceivingCounts(variants)) throw new Error('Enter a positive physical count for every split.');
            const hasReceivingScope = Boolean(activeSite?.id && activeSite?.country);
            const { po, itemIndex, item } = await loadReceivingPOItem(poId, itemId, activeSite?.id, activeSite?.country, hasReceivingScope);
            const poAttrs = extractProductAttributesFromPOItem(item);
            const signature = JSON.stringify([poId, itemId, variants, locationId, custodyEvidenceId]);
            const newSplitTotal = variants.reduce((sum, v) => sum + v.quantity, 0);
            if (!custodyEvidenceId) throw new Error('Verified live receiving evidence is required.');

            const saveReceipt = async (attempt: NonNullable<typeof retry.current>) => {
                if (!item.id) throw new Error('Purchase order line is required.');
                const newJobs = await receivingTransactionService.save(
                    attempt.id, poId, String(item.id), attempt.previous, attempt.drafts, attempt.evidenceId
                );
                const confirmedCount = Math.max(item.receivedQty || 0, attempt.previous + newSplitTotal);
                const updatedLineItems = (po.lineItems || []).map((line, index) =>
                    index === itemIndex ? { ...line, receivedQty: confirmedCount } : line
                );
                // 5. Update local state for jobs and orders
                setJobs(prev => {
                    const updated = prev;
                    // Realtime/refetch may already have delivered these jobs; never list a job twice
                    const createdIds = new Set(newJobs.map(j => j?.id).filter(Boolean));
                    return [...updated.filter(j => !createdIds.has(j.id)), ...newJobs];
                });

                retry.current = null;

                // Refresh PO details in state
                const updatedPO = await (hasReceivingScope
                    ? purchaseOrdersService.getById(poId, { siteId: activeSite.id, country: activeSite.country })
                    : purchaseOrdersService.getById(poId)).catch(() => null);
                if (updatedPO) {
                    setOrders(prev => prev.map(o => o.id === poId ? updatedPO : o));
                    setAllOrders(prev => prev.map(o => o.id === poId ? updatedPO : o));
                } else {
                    setOrders(prev => prev.map(o => o.id === poId ? { ...o, lineItems: updatedLineItems } : o));
                    setAllOrders(prev => prev.map(o => o.id === poId ? { ...o, lineItems: updatedLineItems } : o));
                }
            };
            if (retry.current?.signature === signature) {
                await saveReceipt(retry.current);
                return;
            }

            // VALIDATION: Prevent over-receiving (helps avoid accidental duplicates)
            const clean = (s?: string) => s ? s.replace(/[-\s]/g, '').toUpperCase() : '';
            const expectedSellable = convertToSellableUnits(item.quantity, item);
            const targetKey = clean(item.sku) || item.productId || itemId;

            const policy = resolveReceivingPolicy(settings, activeSite?.country);
            const existingPutawayJobs = jobs.filter(j => (j.orderRef === poId || (po.poNumber && j.orderRef === po.poNumber) || (po.po_number && j.orderRef === po.po_number)) && j.type === 'PUTAWAY');
            let totalAlreadyReceived = 0;
            existingPutawayJobs.forEach(j => {
                j.lineItems.forEach((ji: any) => {
                    const jobKey = clean(ji.sku) || ji.productId;
                    if (jobKey && targetKey && (jobKey === targetKey || ji.productId === itemId || ji.sku === item.sku)) {
                        totalAlreadyReceived += (ji.expectedQty || 0);
                    }
                });
            });
            // Server-authoritative: another device may have received since local state loaded
            totalAlreadyReceived = Math.max(totalAlreadyReceived, item.receivedQty || 0);

            const allowed = maxReceivable(expectedSellable, policy.overReceiveTolerancePct);

            if (!item.quantityHidden && totalAlreadyReceived + newSplitTotal > allowed) {
                throw new Error(buildOverReceiveMessage(policy.blind, {
                    received: totalAlreadyReceived, expected: expectedSellable, attempted: newSplitTotal, allowed
                }));
            }

            const jobPromises = variants.map(async (variant, index) => {
                let targetProductId = variant.productId || itemId;
                let productSku = variant.sku;
                let primaryBarcode = variant.barcode;
                let existingProduct: Product | undefined;

                // 1. Handle New Product Creation
                if (variant.skuType === 'new') {
                    try {
                        let newProductCheck = allProducts.find(p => p.sku === variant.sku && (p.siteId || p.site_id) === po.siteId);
                        if (!newProductCheck && (po.siteId || activeSite?.id)) {
                            try {
                                newProductCheck = (await productsService.getBySKU(variant.sku, po.siteId || activeSite?.id)) || undefined;
                            } catch { }
                        }
                        if (newProductCheck) {
                            targetProductId = newProductCheck.id;
                        } else {
                            const created = await productsService.createReceivingPlaceholder({
                                siteId: po.siteId || activeSite?.id || '',
                                name: variant.productName || item.productName || `New Item ${variant.sku}`,
                                sku: variant.sku,
                                barcode: variant.barcode,
                                barcodes: variant.barcodes || [],
                                price: item.retailPrice || 0,
                                costPrice: (() => {
                                    const unitsPerOrderUnit = convertToSellableUnits(1, item);
                                    return unitsPerOrderUnit > 0 ? (item.unitCost / unitsPerOrderUnit) : (item.unitCost || 0);
                                })(),
                                category: poAttrs.category || 'Uncategorized',
                                status: 'active',
                                stock: 0,
                                location: 'On Order',
                                image: poAttrs.image || '',
                                size: poAttrs.size || '',
                                brand: poAttrs.brand || '',
                                unit: poAttrs.unit || 'UNIT',
                                packQuantity: poAttrs.packQuantity || 1,
                                packageType: poAttrs.packageType || '',
                                caseSize: poAttrs.caseSize,
                                customAttributes: poAttrs.customAttributes || null,
                                description: poAttrs.description || '',
                                minStock: poAttrs.minStock || 0,
                                maxStock: poAttrs.maxStock || 0
                            } as any);
                            if (created) {
                                targetProductId = created.id;
                                setProducts?.(prev => [created, ...prev]);
                                setAllProducts?.(prev => [created, ...prev]);
                            }
                        }
                    } catch (err) {
                        logger.error('useReceivingSplit', 'Failed to create new product during receive', err as Error);
                        throw err;
                    }
                }
                // 2. Resolve the existing product without mutating its catalog record
                else if (variant.productId || itemId) {
                    const prodId = variant.productId || item.productId;
                    const prodSku = variant.sku || item.sku;
                    const targetSiteId = po.siteId || activeSite?.id || '';
                    const incomingBarcodes = [variant.barcode, ...(variant.barcodes || []), (item as any).barcode, ...((item as any).barcodes || [])]
                        .filter((b): b is string => Boolean(b && b.trim()))
                        .map(b => b.trim());

                    const { localProduct, globalProduct } = await findMatchingProduct({
                        prodId,
                        prodSku,
                        productName: item.productName,
                        incomingBarcodes,
                        targetSiteId,
                        allProducts,
                        products
                    });

                    existingProduct = localProduct || globalProduct;
                    if (localProduct) {
                        targetProductId = localProduct.id;
                        productSku = localProduct.sku;

                        // Receiving records incoming identity and PO attributes on the new lot.
                        // Catalog changes remain in the supervised product/merchandising workflows.
                    } else {
                        // Create product placeholder record in DB
                        const candidateSku = cleanSku(globalProduct?.sku || prodSku || variant.sku || item.sku || '');
                        try {
                            const created = await productsService.createReceivingPlaceholder({
                                siteId: targetSiteId,
                                name: variant.productName || item.productName || globalProduct?.name || `Item ${candidateSku}`,
                                sku: candidateSku || variant.sku || item.sku || productSku,
                                barcode: variant.barcode || (item as any).barcode || globalProduct?.barcode || '',
                                barcodes: variant.barcodes || (item as any).barcodes || globalProduct?.barcodes || [],
                                price: item.retailPrice || globalProduct?.price || 0,
                                costPrice: (() => {
                                    const unitsPerOrderUnit = convertToSellableUnits(1, item);
                                    return unitsPerOrderUnit > 0 ? (item.unitCost / unitsPerOrderUnit) : (item.unitCost || globalProduct?.costPrice || 0);
                                })(),
                                category: poAttrs.category || globalProduct?.category || 'Uncategorized',
                                status: 'active',
                                stock: 0,
                                location: 'On Order',
                                image: poAttrs.image || globalProduct?.image || '',
                                expiryDate: variant.expiryDate,
                                batchNumber: variant.batchNumber,
                                size: poAttrs.size || globalProduct?.size || '',
                                brand: poAttrs.brand || globalProduct?.brand || '',
                                unit: poAttrs.unit || globalProduct?.unit || 'UNIT',
                                packQuantity: poAttrs.packQuantity || globalProduct?.packQuantity || 1,
                                packageType: poAttrs.packageType || globalProduct?.packageType || '',
                                caseSize: poAttrs.caseSize || globalProduct?.caseSize,
                                customAttributes: mergeCustomAttributes(globalProduct?.customAttributes, poAttrs.customAttributes),
                                description: poAttrs.description || globalProduct?.description || '',
                                minStock: poAttrs.minStock || globalProduct?.minStock || 0,
                                maxStock: poAttrs.maxStock || globalProduct?.maxStock || 0
                            } as any);
                            if (created) {
                                targetProductId = created.id;
                                productSku = created.sku;
                                primaryBarcode = created.barcode || variant.barcode;
                                setProducts?.(prev => [created, ...prev]);
                                setAllProducts?.(prev => [created, ...prev]);
                            }
                        } catch (err) {
                            let recovered = false;
                            try {
                                const existingSku = candidateSku ? await productsService.getBySKU(candidateSku, targetSiteId) : null;
                                const existingBc = !existingSku && incomingBarcodes[0] ? await productsService.getByBarcode(incomingBarcodes[0]) : null;
                                const existingInDb: Product | null = existingSku || (Array.isArray(existingBc) ? existingBc[0] : existingBc);
                                if (existingInDb) {
                                    recovered = true;
                                    targetProductId = existingInDb.id;
                                    productSku = existingInDb.sku;
                                    primaryBarcode = existingInDb.barcode || variant.barcode;
                                }
                            } catch (e) {
                                // ignore
                            }
                            if (!recovered) {
                                logger.error('useReceivingSplit', 'Failed to create placeholder product in receivePOSplit', err as Error);
                                throw err;
                            }
                        }
                    }
                }

                const smartSuggestedLocation = await resolveSmartPutawayLocation(
                    existingProduct,
                    item.category,
                    po.siteId || activeSite?.id || ''
                );

                const targetCountry = po.countryCode || po.country_code || (po.currency === 'KSh' || po.currency === 'KES' ? 'KE' : undefined) || activeSite?.country || settings?.country || 'ET';
                const newJob: Omit<WMSJob, 'id'> = {
                    countryCode: targetCountry,
                    country_code: targetCountry,
                    siteId: po.siteId || activeSite?.id || '',
                    site_id: po.siteId || activeSite?.id || '',
                    type: 'PUTAWAY',
                    priority: 'Normal',
                    status: 'Pending',
                    assignedTo: undefined,
                    location: 'Receiving Dock',
                    items: 1,
                    orderRef: po.id,
                    createdBy: actionUser?.name || 'System',
                    lineItems: [{
                        productId: targetProductId,
                        name: variant.productName || item.productName,
                        sku: productSku,
                        expectedQty: variant.quantity,
                        pickedQty: 0,
                        status: 'Pending',
                        // Advanced fields
                        barcode: primaryBarcode,
                        barcodes: variant.barcodes,
                        expiryDate: variant.expiryDate,
                        batchNumber: variant.batchNumber,
                        condition: (variant.condition || 'Good') as any,
                        suggestedLocation: smartSuggestedLocation || undefined,
                        // Pass pricing data for labels and inventory creation
                        cost: item.unitCost,
                        retailPrice: item.retailPrice,
                        // Pass full PO attributes so putaway can create a complete Product record
                        unit: poAttrs.unit || item.unit,
                        size: poAttrs.size,
                        brand: poAttrs.brand,
                        image: poAttrs.image,
                        packQuantity: poAttrs.packQuantity,
                        packageType: poAttrs.packageType,
                        caseSize: poAttrs.caseSize,
                        category: poAttrs.category,
                        customAttributes: poAttrs.customAttributes,
                        description: poAttrs.description,
                        minStock: poAttrs.minStock,
                        maxStock: poAttrs.maxStock
                    }]
                };

                return newJob;
            });

                const attempt = {
                signature,
                id: crypto.randomUUID(),
                previous: item.receivedQty || 0,
                drafts: await Promise.all(jobPromises),
                evidenceId: custodyEvidenceId
            };
            retry.current = attempt;
            await saveReceipt(attempt);
        } catch (e: any) {
            logger.error('useReceivingSplit', 'caught error', e as Error);
            addNotification('alert', e.message || "Failed to split receive");
            throw e;
        } finally { receiptLock.current = false; }
    }, [orders, allOrders, jobs, allProducts, activeSite, setJobs, setOrders, setAllOrders, addNotification, products, setProducts, setAllProducts, settings]);

    return { receivePOSplit };
};
