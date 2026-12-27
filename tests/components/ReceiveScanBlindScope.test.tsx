// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useReceiveScan } from '../../components/fulfillment/receive/hooks/useReceiveScan';
import type { Product, PurchaseOrder, User } from '../../types';

const product = { id: 'p', sku: 'ET001', name: 'Coffee', siteId: 'wh' } as Product;
const line = { id: 'line', productId: 'p', sku: 'ET001', productName: 'Coffee', quantity: 10, unitCost: 1, totalCost: 10 };
const po = { id: 'po', poNumber: 'AAAA0001', siteId: 'wh', status: 'Partially Received', lineItems: [line] } as PurchaseOrder;
const next = { ...po, id: 'other-po', poNumber: 'AAAA0002', supplierName: 'Coffee Supplier' };
const user = { id: 'receiver', role: 'receiver', siteId: 'wh' } as User;

function setup(extra: Partial<Parameters<typeof useReceiveScan>[0]> = {}) {
    const setVariants = vi.fn();
    const notify = vi.fn();
    const open = vi.fn();
    const select = vi.fn();
    const onUnknown = vi.fn();
    const fetchManifest = vi.fn(async (order: PurchaseOrder) => ({ ...order, lineItems: [line] }));
    const deps: Parameters<typeof useReceiveScan>[0] = {
        user, siteId: 'wh', jobs: [], orders: [po], products: [product], allProducts: [product],
        fetchManifest, lookupOrder: vi.fn().mockResolvedValue([]), onUnknown, t: key => key,
        setSplitReceivingItem: vi.fn(), setSplitReceivingPO: select, setSplitVariants: setVariants,
        setIsSplitReceiving: open, addNotification: notify, setReceiveSearch: vi.fn(),
        isSplitReceiving: false, splitReceivingItem: null, splitVariants: [], splitReceivingPO: null,
        ...extra
    };
    return { ...renderHook(() => useReceiveScan(deps)), setVariants, notify, open, select, onUnknown, fetchManifest };
}

describe('blind receiving scan scope', () => {
    it('opens the exact scanned PO, loads summary lines, and starts a blind count on that PO', async () => {
        const { result, setVariants, open, select, fetchManifest, onUnknown } = setup({
            orders: [{ ...po, lineItems: [] }, { ...next, lineItems: [] }]
        });
        await act(async () => result.current.handleGlobalScan(' aaaa0002 '));
        expect(result.current.activePO?.id).toBe(next.id);
        expect(fetchManifest).toHaveBeenCalledWith(expect.objectContaining({ id: next.id }));
        expect(onUnknown).not.toHaveBeenCalled();
        await act(async () => result.current.handleGlobalScan(product.sku));
        expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: next.id }));
        expect(open).toHaveBeenCalledWith(true);
        expect(setVariants).toHaveBeenCalledWith([expect.objectContaining({ quantity: 0 })]);
    });

    it('asks the receiver to choose when a product is on multiple POs, including unloaded ones', async () => {
        const { result, open, select } = setup({ orders: [po, { ...next, lineItems: [] }] });
        await act(async () => result.current.handleGlobalScan(product.sku));
        expect(open).not.toHaveBeenCalled();
        expect(result.current.choice?.orders.map(order => order.id)).toEqual([po.id, next.id]);
        await act(async () => result.current.chooseOrder(next));
        expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: next.id }));
    });

    it('looks up an exact PO outside the first page', async () => {
        const lookupOrder = vi.fn().mockResolvedValue([next]);
        const { result, onUnknown } = setup({ lookupOrder });
        await act(async () => result.current.handleGlobalScan(next.poNumber!));
        expect(lookupOrder).toHaveBeenCalledWith(next.poNumber);
        expect(onUnknown).not.toHaveBeenCalled();
    });

    it('counts a legacy serialized barcode without revealing or capping blind quantity', async () => {
        const variants = [{ sku: 'ET001', quantity: 10, barcodes: '{"LEGACY","OTHER"}' }];
        const { result, setVariants, notify } = setup({ isSplitReceiving: true, splitReceivingItem: line, splitReceivingPO: po, splitVariants: variants });
        await act(async () => result.current.handleGlobalScan('LEGACY'));
        const update = setVariants.mock.calls[0][0] as (v: typeof variants) => typeof variants;
        expect(update(variants)[0].quantity).toBe(11);
        expect(notify).not.toHaveBeenCalledWith('alert', expect.any(String));
    });

    it('opens barcode resolution for an unresolved barcode without using another facility product', async () => {
        const { result, open, onUnknown } = setup({ products: [], allProducts: [{ ...product, sku: 'OTHER', siteId: 'other' }] });
        await act(async () => result.current.handleGlobalScan('OTHER'));
        expect(open).not.toHaveBeenCalled();
        expect(onUnknown).toHaveBeenCalledWith('OTHER');
    });

    it('does not treat two missing product IDs as a matching scan', async () => {
        const { result, setVariants } = setup({
            products: [], allProducts: [], isSplitReceiving: true, splitReceivingPO: po,
            splitReceivingItem: { ...line, productId: undefined }, splitVariants: [{ sku: 'ET001', quantity: 1, barcodes: [] }]
        });
        await act(async () => result.current.handleGlobalScan('UNKNOWN'));
        expect(setVariants).not.toHaveBeenCalled();
    });
});
