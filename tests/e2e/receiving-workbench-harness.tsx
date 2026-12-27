import React, { useRef, useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { ReceiveHeader } from '../../components/fulfillment/receive/ReceiveHeader';
import { ReceivingScanOrderPicker } from '../../components/fulfillment/receive/ReceivingScanOrderPicker';
import { ReceivingReceiptHistory } from '../../components/fulfillment/receive/ReceivingReceiptHistory';
import { useReceiveScan } from '../../components/fulfillment/receive/hooks/useReceiveScan';
import type { Product, PurchaseOrder, User } from '../../types';

const siteId = '00000000-0000-4000-8000-000000000010';
const user = { id: 'worker', siteId, role: 'receiver' } as User;
const product = { id: 'coffee', sku: 'ET-COFFEE', name: 'Coffee', siteId } as Product;
const orders = ['AAAA0001', 'AAAA0002'].map(poNumber => ({
    id: poNumber, poNumber, siteId, status: 'Ordered',
    supplierName: 'Regional Coffee Cooperative', supplierId: 'supplier', date: '2026-12-28', totalAmount: 10, itemsCount: 1, expectedDelivery: null, lineItems: []
} as PurchaseOrder));

export function ReceivingWorkbenchHarness() {
    const { t } = useLanguage();
    const ref = useRef<HTMLInputElement>(null);
    const [view, setView] = useState<'Process' | 'History'>('Process');
    const [search, setSearch] = useState('');
    const [countOrder, setCountOrder] = useState<PurchaseOrder | null>(null);
    const scan = useReceiveScan({
        user, siteId, jobs: [], orders, products: [product], allProducts: [product], t,
        fetchManifest: async order => ({ ...order, lineItems: [{
            id: `line-${order.id}`, productId: product.id, sku: product.sku, productName: product.name,
            quantity: 10, unitCost: 1, totalCost: 10
        }] }),
        lookupOrder: async () => [],
        onUnknown: () => undefined, setSplitReceivingItem: () => undefined, setSplitReceivingPO: setCountOrder,
        setSplitVariants: () => undefined, setIsSplitReceiving: () => undefined, addNotification: () => undefined,
        setReceiveSearch: setSearch, isSplitReceiving: false, splitReceivingItem: null, splitVariants: [], splitReceivingPO: null
    });
    return <>
        <ReceiveHeader scanInputRef={ref} handleGlobalScan={scan.handleGlobalScan} filteredReceiveOrders={orders}
            receiveSearch={search} setReceiveSearch={setSearch} viewMode={view} setViewMode={setView} t={t} isSubmitting={scan.finding} />
        {scan.choice && <ReceivingScanOrderPicker orders={scan.choice.orders} busy={scan.finding}
            choose={po => void scan.chooseOrder(po)} close={scan.dismissChoice} t={t} />}
        <output data-selected-po>{scan.activePO?.poNumber}</output>
        <output data-count-po>{countOrder?.poNumber}</output>
        {view === 'History' && <ReceivingReceiptHistory site={siteId} actor={user.id} role={user.role} country="ET" t={t} />}
    </>;
}
