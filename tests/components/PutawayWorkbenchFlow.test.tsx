// @vitest-environment jsdom
import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PutawayScanner } from '../../components/fulfillment/putaway/PutawayScanner';
import { PutawayTab } from '../../components/fulfillment/PutawayTab';
import { FulfillmentProvider, type FulfillmentContextType } from '../../components/fulfillment/FulfillmentContext';
import { usePutawayStock } from '../../components/fulfillment/receive/hooks/usePutawayStock';
import { useJobExecution } from '../../hooks/useJobExecution';
import { wmsJobsService } from '../../services/wms-jobs.service';
import { encodeLocation } from '../../utils/locationEncoder';
import type { Employee, JobItem, Product, User, WMSJob } from '../../types';

const fixture = vi.hoisted(() => ({
    site: { id: 'warehouse', country: 'ET', code: 'ET-23', name: 'Warehouse', barcodePrefix: '0023' },
    user: { id: 'worker', name: 'Hana Receiver', role: 'putaway_operator', siteId: 'warehouse' },
    rpc: vi.fn()
}));
vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        sites: [fixture.site], allProducts: products, effectiveCountry: 'ET',
        settings: { country: 'ET', putawayLogic: 'manual' }
    })
}));
vi.mock('../../contexts/CentralStore', () => ({ useStore: () => ({ user: fixture.user }) }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: fixture.rpc } }));
vi.mock('../../services/wms-jobs.service', () => ({ wmsJobsService: { getHistory: vi.fn(), getById: vi.fn() } }));
vi.mock('../../components/fulfillment/ItemAttributeBadges', () => ({ ItemAttributeBadges: () => null }));
vi.mock('../../utils/audioUtils', () => ({ playBeep: () => undefined }));

const products = [
    { id: 'oil', name: 'Cooking Oil', sku: 'ET-OIL', location: 'Z-01-01', siteId: fixture.site.id },
    { id: 'coffee', name: 'Coffee', sku: 'ET-COFFEE', location: 'A-01-01', siteId: fixture.site.id }
] as Product[];
const lines: JobItem[] = products.map(product => ({
    productId: product.id, name: product.name, sku: product.sku, status: 'Pending', expectedQty: 10,
    pickedQty: 0, batchNumber: `lot-${product.id}`
}));
const original: WMSJob = {
    id: 'job-putaway', jobNumber: 'PUT0001', siteId: fixture.site.id, countryCode: 'ET', type: 'PUTAWAY',
    status: 'Pending', priority: 'Normal', location: 'Receiving Dock', lineItems: lines, items: 2, orderRef: 'PO123'
};
const other: WMSJob = { ...original, id: 'job-replenish', jobNumber: 'REP0001', type: 'REPLENISH' };
const employees = [{ id: fixture.user.id, name: fixture.user.name, code: 'ET-HANA' }] as Employee[];
const t = (key: string, params: Record<string, string | number> = {}) =>
    [key, ...Object.values(params)].join(' ');

function Workbench({ complete }: { complete: FulfillmentContextType['completeJob'] }) {
    const [selected, setSelected] = useState<WMSJob | null>(null);
    const [details, setDetails] = useState(false);
    const [busy, setBusy] = useState(false);
    const [jobs, setJobs] = useState([original, other]);
    const { putawayStock } = usePutawayStock();
    const execution = useJobExecution({
        user: fixture.user as User, filteredProducts: products, setSelectedJob: setSelected,
        setIsDetailsOpen: setDetails, updateJobStatus: vi.fn(), addNotification: vi.fn(),
        setIsScannerMode: vi.fn(), logSystemEvent: vi.fn(), t
    });
    const value = {
        t, user: fixture.user, activeSite: fixture.site, allProducts: products, selectedJob: selected,
        addNotification: vi.fn(), completeJob: async (...args: Parameters<FulfillmentContextType['completeJob']>) => {
            await complete(...args);
            setJobs(previous => previous.filter(job => job.id !== args[0]));
        }, putawayStock
    } as unknown as FulfillmentContextType;
    return <FulfillmentProvider value={value}>
        <PutawayTab filteredJobs={jobs} employees={employees} user={fixture.user} orders={[]} isSubmitting={busy}
            setIsSubmitting={setBusy} refreshData={() => undefined} handleStartJob={execution.startJobExecution}
            selectedJob={selected} setSelectedJob={setSelected} setIsDetailsOpen={setDetails}
            isDetailsOpen={details} resolveOrderRef={ref => ref || ''} sites={[fixture.site]} />
    </FulfillmentProvider>;
}

beforeEach(() => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

async function scan(label: string, value: string) {
    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value } });
    await act(async () => { fireEvent.submit(input.closest('form')!); });
}

const binLabel = 'warehouse.frontlineLocationBarcode';
const itemLabel = 'warehouse.frontlineItemBarcode';
const quantityLabel = 'warehouse.putaway.enterShelvedQuantity';
const bin = (location: string) => encodeLocation(location, fixture.site.barcodePrefix)!;

it('takes a floor worker from the queue through alternate bin, two saved lines, and attributed History', async () => {
    const historyAt = '2026-12-28T08:06:00+00:00';
    const ledger = original.lineItems.map(line => ({ ...line }));
    const persisted: WMSJob = { ...original, lineItems: ledger };
    const completed = vi.fn(async (jobId: string, worker: string, _skip: boolean, local: JobItem[]) => {
        expect(jobId).toBe(original.id);
        expect(worker).toBe(fixture.user.id);
        expect(local).toEqual(ledger);
        persisted.status = 'Completed';
        persisted.completedAt = historyAt;
        persisted.completedBy = worker;
    });
    fixture.rpc.mockImplementation(async (name, params) => {
        expect(name).toBe('place_putaway_stock');
        const { p_job_id, p_item_index, p_quantity, p_location } = params;
        expect(p_job_id).toBe(original.id);
        if (p_location === 'A-01-01') return { data: null, error: { details: 'PUTAWAY_BIN_LOT_CONFLICT' } };
        const line = ledger[p_item_index];
        expect(line.status).toBe('Pending');
        Object.assign(line, { pickedQty: p_quantity, location: p_location, status: p_quantity < line.expectedQty ? 'Short' : 'Picked' });
        return { data: { product_id: line.productId, item_index: p_item_index }, error: null };
    });
    vi.mocked(wmsJobsService.getHistory).mockImplementation(async () => persisted.status === 'Completed' ? [{
        ...persisted, lineItems: [],
        putawaySummary: { placedCount: 11, bins: ['Z-01-03', 'A-01-02'], productName: 'Cooking Oil', productSearch: 'Cooking Oil Coffee ET-OIL ET-COFFEE' }
    }] : []);
    vi.mocked(wmsJobsService.getById).mockResolvedValue(persisted);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><Workbench complete={completed} /></QueryClientProvider>);

    expect(screen.queryByText(/REP0001/)).toBeNull();
    expect(wmsJobsService.getHistory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'warehouse.putaway.jobDetails' }));
    const hub = within(screen.getByRole('dialog', { name: 'warehouse.tabs.putaway' }));
    fireEvent.click(hub.getByRole('button', { name: 'warehouse.putaway.startScanning' }));
    await screen.findByRole('dialog', { name: 'warehouse.putaway.startScanning' });

    await scan(binLabel, bin('A-01-01'));
    await scan(itemLabel, 'ET-COFFEE');
    expect(fixture.rpc).not.toHaveBeenCalled();
    await scan(itemLabel, 'ET-OIL');
    await scan(quantityLabel, '4');
    expect(screen.getByRole('alert').textContent).toBe('warehouse.putaway.binLotConflict');
    expect(ledger[0].status).toBe('Pending');
    expect(completed).not.toHaveBeenCalled();

    await scan(binLabel, bin('Z-01-02'));
    fireEvent.click(screen.getByRole('button', { name: 'warehouse.putaway.scanAnotherBin' }));
    await scan(binLabel, bin('Z-01-03'));
    await scan(itemLabel, 'ET-OIL');
    await scan(quantityLabel, '4');
    expect(ledger[0]).toMatchObject({ sku: 'ET-OIL', pickedQty: 4, status: 'Short', location: 'Z-01-03' });
    expect(ledger[1].pickedQty).toBe(0);
    expect(completed).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('textbox', { name: binLabel })).not.toBeDisabled(), { timeout: 3500 });

    await scan(binLabel, bin('A-01-02'));
    await scan(itemLabel, 'ET-COFFEE');
    await scan(quantityLabel, '7');
    await waitFor(() => expect(completed).toHaveBeenCalledOnce());
    expect(fixture.rpc.mock.calls.map(([, payload]) => [payload.p_item_index, payload.p_location, payload.p_quantity])).toEqual([
        [0, 'A-01-01', 4], [0, 'Z-01-03', 4], [1, 'A-01-02', 7]
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'warehouse.putaway.history' }));
    expect(wmsJobsService.getHistory).toHaveBeenCalledWith(fixture.site.id, 25, fixture.user.id, 'ET', 'PUTAWAY', 0);
    const record = await screen.findByRole('button', { name: /PUT0001.*placedUnits 11.*Hana Receiver/ });
    expect(record.querySelector('time')?.dateTime).toBe(historyAt);
    expect(wmsJobsService.getById).not.toHaveBeenCalled();
    fireEvent.click(record);
    const details = within(screen.getByRole('dialog', { name: 'PUT0001' }));
    await details.findByText('warehouse.putaway.placedUnits 4');
    expect(wmsJobsService.getById).toHaveBeenCalledWith(original.id, { siteId: fixture.site.id, country: 'ET', type: 'PUTAWAY' });
    expect(details.getByText('warehouse.putaway.placedUnits 7')).toBeTruthy();
    expect(details.getByText(/Hana Receiver/)).toBeTruthy();
});


it('confirms an occupied encoded bin once and blocks dismissal during a save', async () => {
    const confirm = vi.fn();
    const close = vi.fn();
    const element = (processing: boolean) => <PutawayScanner job={original} currentItem={original.lineItems[0]}
        activeSiteId={fixture.site.id} expectedPrefix={fixture.site.barcodePrefix} isProcessing={processing}
        allProducts={[{ ...products[0], location: 'Z-01-01', stock: 3 }]}
        onClose={close} onScanLocation={confirm} onScanItem={vi.fn()} t={t} />;
    const view = render(element(false));
    await scan(binLabel, bin('Z-01-01'));
    expect(confirm).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'warehouse.putaway.confirmMerge' })); });
    expect(confirm).toHaveBeenCalledExactlyOnceWith('Z-01-01');
    view.rerender(element(true));
    fireEvent.click(screen.getByRole('button', { name: 'warehouse.dismiss' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).not.toHaveBeenCalled();
});
