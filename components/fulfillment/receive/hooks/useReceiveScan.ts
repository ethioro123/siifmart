import { useRef, useState } from 'react';
import { logger } from '../../../../utils/logger';
import { canProcessReceivingOrder } from '../../../../utils/purchaseOrderReceiving';
import type { PurchaseOrder, Product, PurchaseOrderItem, User, WMSJob } from '../../../../types';
import { convertToSellableUnits } from '../../useReceiving';
import type { SplitVariant } from '../ReceiveSplitCard';
import { generateBatchNumber } from '../../../../utils/batchNumber';

interface UseReceiveScanDeps {
    user?: User | null;
    siteId?: string;
    blind?: boolean;
    jobs: WMSJob[];
    orders: PurchaseOrder[];
    products: Product[];
    allProducts: Product[];
    lookupOrder: (reference: string) => Promise<PurchaseOrder[]>;
    fetchManifest: (po: PurchaseOrder) => Promise<PurchaseOrder>;
    onUnknown: (barcode: string) => void;
    t: (key: string, params?: Record<string, string | number>) => string;
    setSplitReceivingItem: (val: PurchaseOrderItem) => void;
    setSplitReceivingPO: (val: PurchaseOrder) => void;
    setSplitVariants: React.Dispatch<React.SetStateAction<SplitVariant[]>>;
    setIsSplitReceiving: (val: boolean) => void;
    addNotification: (type: 'success' | 'alert' | 'info' | 'error', message: string) => void;
    setReceiveSearch: (val: string) => void;
    isSplitReceiving: boolean;
    splitReceivingItem: PurchaseOrderItem | null;
    splitVariants: (Omit<SplitVariant, 'id' | 'skuType' | 'barcodes'> & { barcodes?: unknown })[];
    splitReceivingPO: PurchaseOrder | null;
}

export const useReceiveScan = (deps: UseReceiveScanDeps) => {
    const {
        user, siteId, blind = true,
        jobs,
        orders,
        products,
        allProducts,
        fetchManifest, lookupOrder, onUnknown, t,
        setSplitReceivingItem,
        setSplitReceivingPO,
        setSplitVariants,
        setIsSplitReceiving,
        addNotification,
        setReceiveSearch,
        isSplitReceiving,
        splitReceivingItem,
        splitVariants,
        splitReceivingPO
    } = deps;

    const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);
    const [choice, setChoice] = useState<{ orders: PurchaseOrder[]; barcode: string } | null>(null);
    const [finding, setFinding] = useState(false);
    const request = useRef(false);
    const eligible = (po: PurchaseOrder) => Boolean(siteId) && canProcessReceivingOrder(po, jobs, user, siteId);
    const availableOrders = orders.filter(eligible);
    const activePO = selectedPO && availableOrders.find(po => po.id === selectedPO.id);
    const openManifest = async (po: PurchaseOrder, onLoaded: (detail: PurchaseOrder) => void) => {
        if (request.current || !eligible(po)) return;
        request.current = true;
        setFinding(true);
        try {
            const detail = await fetchManifest(po);
            if (!eligible(detail)) {
                setChoice(null);
                addNotification('alert', t('warehouse.receivingOrderUnavailable'));
                return;
            }
            setSelectedPO(detail);
            setChoice(null);
            setReceiveSearch('');
            onLoaded(detail);
        } catch (error) {
            logger.error('ReceiveScan', 'Could not open receiving manifest', error);
            addNotification('error', t('warehouse.receivingManifestRetry'));
        } finally {
            request.current = false;
            setFinding(false);
        }
    };
    const normSku = (value: string) => value.trim().toUpperCase();
    const getBarcodesArray = (barcodes: unknown): string[] => {
        if (Array.isArray(barcodes)) return barcodes.filter((value): value is string => typeof value === 'string');
        if (typeof barcodes !== 'string') return [];
        const value = barcodes.trim();
        if (value.startsWith('[') && value.endsWith(']')) {
            try { return getBarcodesArray(JSON.parse(value)); } catch { /* Handle older serialized lists below. */ }
        }
        if (/^\{.*\}$|^\[.*\]$/.test(value)) {
            return value.slice(1, -1).split(',').map(alias => alias.trim().replace(/^"|"$/g, ''));
        }
        return value ? [value] : [];
    };
    const productMatches = (product: Product, barcode: string) => siteId && (product.siteId || product.site_id) === siteId &&
        [product.sku, product.barcode, ...getBarcodesArray(product.barcodes)].some(code => code && normSku(code) === barcode);
    const matchingLines = (po: PurchaseOrder, barcode: string) => {
        const ids = new Set([...products, ...allProducts].filter(product => productMatches(product, barcode)).map(product => product.id));
        return po.lineItems?.filter(line => !line.receiptComplete &&
            ((line.productId && ids.has(line.productId)) || (line.sku && normSku(line.sku) === barcode))) || [];
    };
    const openLine = (po: PurchaseOrder, barcode: string) => {
        const lines = matchingLines(po, normSku(barcode));
        if (lines.length !== 1) {
            addNotification('info', t(lines.length === 0 ? 'warehouse.receivingScanNoLine' : 'warehouse.receivingScanChooseLine'));
            return;
        }
        const [line] = lines;
        const product = [...products, ...allProducts].find(p => p.id === line.productId && (p.siteId || p.site_id) === siteId);
        const sku = line.sku || product?.sku;
        if (!sku) {
            addNotification('info', t('warehouse.receivingScanChooseLine'));
            return;
        }
        setSplitReceivingItem(line);
        setSplitReceivingPO(po);
        setSplitVariants([{
            id: `variant-${Date.now()}`, sku, skuType: 'existing', quantity: blind ? 0 : 1,
            productId: line.productId, productName: line.productName, barcode,
            batchNumber: generateBatchNumber({ sku, sequence: 1 })
        }]);
        setIsSplitReceiving(true);
    };
    const handleGlobalScan = async (value: string) => {
        const val = value.trim();
        if (!val || request.current || choice) return;
        const normalizedVal = val.toUpperCase().trim();

        if (isSplitReceiving && splitReceivingItem && splitReceivingPO && splitVariants.length > 0) {
            const scannedProduct = [...products, ...allProducts].find(product => productMatches(product, normalizedVal));

            const splitItemSku = splitReceivingItem.sku?.trim().toUpperCase();
            const isSameProduct = Boolean(scannedProduct && scannedProduct.id === splitReceivingItem.productId) ||
                normalizedVal === splitItemSku ||
                splitVariants.some(v => {
                    const vSku = v.sku?.trim().toUpperCase();
                    const vBarcode = v.barcode?.trim().toUpperCase();
                    const aliases = getBarcodesArray(v.barcodes).map(normSku);
                    return vSku === normalizedVal || vBarcode === normalizedVal || aliases.includes(normalizedVal) ||
                        normSku(val) === normSku(vSku || '') ||
                        normSku(val) === normSku(vBarcode || '') ||
                        aliases.some((b: string) => normSku(b) === normSku(val));
                });

            if (isSameProduct) {
                // Compute previously received quantity
                const poJobs = jobs.filter(j => j.orderRef && [splitReceivingPO.id, splitReceivingPO.poNumber, splitReceivingPO.po_number].includes(j.orderRef) && j.type === 'PUTAWAY');
                let prevCount = 0;
                poJobs.forEach(job => {
                    job.lineItems.forEach((item) => {
                        if (item.productId === splitReceivingItem.productId || item.sku === splitReceivingItem.sku) {
                            prevCount += (item.expectedQty || 0);
                        }
                    });
                });

                const totalCurrentlyAllocated = splitVariants.reduce((sum, v) => sum + v.quantity, 0);
                const maxAllowed = convertToSellableUnits(splitReceivingItem.quantity,splitReceivingItem) - prevCount;

                if (blind || totalCurrentlyAllocated < maxAllowed) {
                    const targetIdx = splitVariants.findIndex(v => {
                        const vSku = v.sku?.trim().toUpperCase();
                        const vBarcode = v.barcode?.trim().toUpperCase();
                        const aliases = getBarcodesArray(v.barcodes).map(normSku);
                        return vSku === normalizedVal || vBarcode === normalizedVal || aliases.includes(normalizedVal) ||
                            normSku(val) === normSku(vSku || '') ||
                            normSku(val) === normSku(vBarcode || '') ||
                            aliases.some((b: string) => normSku(b) === normSku(val));
                    });
                    const idxToUpdate = targetIdx === -1 ? 0 : targetIdx;
                    setSplitVariants(prev => prev.map((v, idx) =>
                        idx === idxToUpdate ? { ...v, quantity: v.quantity + 1, barcode: v.barcode || val } : v
                    ));
                    addNotification('success', t('warehouse.receivingScanCounted', { product: splitReceivingItem.productName, count: totalCurrentlyAllocated + 1 }));
                } else {
                    addNotification('alert', t('warehouse.receivingScanLimit', { count: maxAllowed }));
                }
                setReceiveSearch('');
                return;
            } else {
                addNotification('alert', t('warehouse.receivingScanWrongItem', { product: splitReceivingItem.productName }));
                setReceiveSearch('');
                return;
            }
        }

        const byReference = availableOrders.filter(po =>
            [po.id, po.poNumber, po.po_number].some(ref => ref && normSku(ref) === normalizedVal));
        if (byReference.length === 1) {
            await openManifest(byReference[0], () => undefined);
            return;
        }
        if (byReference.length > 1) {
            setChoice({ orders: byReference, barcode: '' });
            return;
        }

        if (/^(?:[A-Z]{4}\d{4}|[A-Z]{2}-PO-\d+|[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12})$/.test(normalizedVal)) {
            request.current = true;
            setFinding(true);
            try {
                const found = (await lookupOrder(normalizedVal)).filter(eligible);
                if (found.length === 1) {
                    setSelectedPO(found[0]);
                    setReceiveSearch('');
                    return;
                }
                if (found.length > 1) {
                    setChoice({ orders: found, barcode: '' });
                    return;
                }
                addNotification('alert', t('warehouse.receivingOrderUnavailable'));
            } catch (error) {
                logger.error('ReceiveScan', 'Could not look up the delivery reference', error);
                addNotification('error', t('warehouse.receivingManifestRetry'));
            } finally {
                request.current = false;
                setFinding(false);
            }
            return;
        }

        const knownProduct = [...products, ...allProducts].some(product => productMatches(product, normalizedVal));
        const matches = availableOrders.filter(po => matchingLines(po, normalizedVal).length > 0);
        if (activePO && selectedPO && (knownProduct || matches.length > 0 || matchingLines(selectedPO, normalizedVal).length > 0)) {
            await openManifest(activePO, detail => openLine(detail, val));
            return;
        }
        if (knownProduct || matches.length > 0) {
            const candidates = availableOrders.filter(po => !po.lineItems?.length || matches.includes(po));
            if (candidates.length) {
                setChoice({ orders: candidates, barcode: val });
                return;
            }
            addNotification('info', t('warehouse.receivingScanNoLine'));
        } else if (!availableOrders.some(po => po.supplierName?.toUpperCase().includes(normalizedVal))) {
            onUnknown(val);
        } else {
            return; // Keep a supplier search visible in the receiving queue.
        }
        setReceiveSearch('');
    };

    return {
        handleGlobalScan, activePO, clearPO: () => setSelectedPO(null), finding, choice,
        dismissChoice: () => setChoice(null),
        chooseOrder: (po: PurchaseOrder) => openManifest(po, detail => {
            if (choice?.barcode) openLine(detail, choice.barcode);
        })
    };
};
