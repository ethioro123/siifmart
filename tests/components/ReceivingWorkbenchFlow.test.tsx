// @vitest-environment jsdom
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReceiveTab } from '../../components/fulfillment/ReceiveTab';
import { useReceivingSplit } from '../../components/fulfillment/useReceivingSplit';
import { receivingWorkbenchService } from '../../services/receiving-workbench.service';
import { receivingTransactionService } from '../../services/receiving-transaction.service';
import { purchaseOrdersService } from '../../services/purchase-orders.service';
import type { Product, PurchaseOrder, User, WMSJob } from '../../types';

const fixture = vi.hoisted(() => ({
    site: { id: 'warehouse', country: 'ET', name: 'Warehouse' },
    user: { id: 'worker', name: 'Receiver Hana', role: 'receiver', siteId: 'warehouse', email: 'receiver@example.test' },
    rpc: vi.fn()
}));
vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({ activeSite: fixture.site, effectiveCountry: 'ET', refreshData: vi.fn() })
}));
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: fixture.user }) }));
vi.mock('../../services/purchase-orders.service', () => ({ purchaseOrdersService: { getById: vi.fn() } }));
vi.mock('../../services/supabase.service', async () => ({
    purchaseOrdersService: (await import('../../services/purchase-orders.service')).purchaseOrdersService,
    productsService: { getBySKU: vi.fn() },
    inventoryRequestsService: {}
}));
vi.mock('../../services/receiving-workbench.service', () => ({ receivingWorkbenchService: { history: vi.fn(), findOrder: vi.fn() } }));
vi.mock('../../services/receiving-transaction.service', () => ({ receivingTransactionService: { save: vi.fn() } }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: fixture.rpc } }));
vi.mock('../../components/fulfillment/custody/LiveCustodyCapture', () => ({
    LiveCustodyCapture: ({ onCaptured }: { onCaptured: (id: string, outcome: 'accepted') => void }) =>
        <button onClick={() => onCaptured('custody-photo', 'accepted')}>Capture fixture custody</button>
}));

import { FulfillmentProvider, type FulfillmentContextType } from '../../components/fulfillment/FulfillmentContext';
const product = { id: 'product', sku: 'ET-COFFEE', name: 'Coffee', siteId: fixture.site.id } as Product;
const orders = ['AAAA0001', 'AAAA0002'].map((poNumber, index) => ({
    id: `po-${index + 1}`, siteId: fixture.site.id, countryCode: 'ET', poNumber, status: 'Approved',
    supplierName: `Supplier ${index + 1}`, supplierId: `supplier-${index + 1}`, date: '2026-12-28', totalAmount: 10, expectedDelivery: null, itemsCount: 1, lineItems: []
} as PurchaseOrder));
const detail = (order: PurchaseOrder) => ({
    ...order, lineItems: [{ id: `line-${order.id}`, productId: product.id, productName: product.name, sku: product.sku, quantity: 10, totalCost: 10, unitCost: 1 }]
});
const t = (key: string) => key;

function Workbench() {
    const [currentOrders, setOrders] = React.useState(orders);
    const [jobs, setJobs] = React.useState<WMSJob[]>([]);
    const [isSubmitting, setIsSubmitting] = React.useState(false);
    const receiver = useReceivingSplit({
        orders: currentOrders, allOrders: currentOrders, jobs, products: [product], allProducts: [product],
        activeSite: fixture.site, setJobs, setOrders, setAllOrders: () => undefined, addNotification: vi.fn()
    });
    const context = {
        t, user: fixture.user as User, orders: currentOrders, products: [product], allProducts: [product],
        jobs, historicalJobs: [], sites: [fixture.site], employees: [], activeTab: 'RECEIVE',
        refreshJobs: vi.fn(), loadHistoricalJobs: vi.fn(), resolveOrderRef: (ref: string) => ref,
        addNotification: vi.fn(), setIsSubmitting, isSubmitting, receivePOSplit: receiver.receivePOSplit
    } as unknown as FulfillmentContextType;
    return <FulfillmentProvider value={context}><ReceiveTab /></FulfillmentProvider>;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('receives a scanned delivery as a floor worker and reports each saved receipt with its own actor and time', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const saved = [
        { id: 'earlier', po_number: 'AAAA0002', product_name: 'Coffee', sku: 'ET-COFFEE', employee_name: 'Receiver Sami', created_at: '2026-12-28T07:05:00+00:00' }
    ];
    vi.mocked(purchaseOrdersService.getById).mockImplementation(async id => detail(orders.find(order => order.id === id)!));
    vi.mocked(receivingWorkbenchService.history).mockImplementation(async () => [...saved]);
    vi.mocked(receivingTransactionService.save).mockImplementation(async (_id, po, _line, _previous, drafts) => {
        expect(po).toBe('po-2');
        saved.unshift({ id: 'latest', po_number: 'AAAA0002', product_name: 'Coffee', sku: 'ET-COFFEE', employee_name: fixture.user.name, created_at: '2026-12-28T08:06:00+00:00' });
        return drafts.map((draft, index) => ({ ...draft, id: `putaway-${index}` } as WMSJob));
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><Workbench /></QueryClientProvider>);

    const scan = screen.getByRole('textbox', { name: 'warehouse.frontlineDeliveryLookup' });
    fireEvent.change(scan, { target: { value: product.sku } });
    fireEvent.submit(scan.closest('form')!);
    const choose = await screen.findByRole('dialog', { name: 'warehouse.receivingChooseOrder' });
    fireEvent.click(within(choose).getByRole('button', { name: /AAAA0002/ }));
    const receiving = await screen.findByRole('dialog', { name: /warehouse.receiveAction/ });
    expect(within(receiving).getByText(/AAAA0002/)).toBeTruthy();
    fireEvent.click(within(receiving).getByRole('button', { name: 'warehouse.startQualityAndCount' }));
    const count = within(receiving).getByRole('spinbutton', { name: 'warehouse.quantityToReceive' });
    fireEvent.change(count, { target: { value: '3' } });
    fireEvent.click(within(receiving).getByRole('button', { name: 'warehouse.reviewAndHandover' }));
    const submit = within(receiving).getByRole<HTMLButtonElement>('button', { name: 'warehouse.custodySaveReceipt' });
    expect(submit.disabled).toBe(true);
    fireEvent.click(within(receiving).getByRole('button', { name: 'Capture fixture custody' }));
    fireEvent.click(submit);
    await waitFor(() => expect(receivingTransactionService.save).toHaveBeenCalledExactlyOnceWith(
        expect.any(String), 'po-2', 'line-po-2', 0, [expect.objectContaining({ orderRef: 'po-2' })], 'custody-photo'
    ));
    const reprint = await screen.findByRole('dialog', { name: 'warehouse.advancedPrinting' });
    fireEvent.click(within(reprint).getByRole('button', { name: 'warehouse.dismiss' }));
    fireEvent.click(screen.getByRole('button', { name: 'warehouse.history' }));
    const history = within(screen.getByRole('region', { name: 'warehouse.receivingRecordedReceipts' }));
    await history.findByText(/Receiver Hana/);
    expect(history.getByText(/Receiver Sami/)).toBeTruthy();
    expect(Array.from(history.getAllByText(/Receiver/).flatMap(row => Array.from(row.querySelectorAll('time'))), row => row.dateTime)).toEqual([
        '2026-12-28T08:06:00+00:00', '2026-12-28T07:05:00+00:00'
    ]);
});
