// @vitest-environment jsdom
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PickTab } from '../../components/fulfillment/PickTab';
import { PickScanner } from '../../components/fulfillment/pick/PickScanner';
import { PickJobModal } from '../../components/fulfillment/pick/PickJobModal';
import { PickHistory } from '../../components/fulfillment/pick/PickHistory';
import { PickAmendModal } from '../../components/fulfillment/pick/PickAmendModal';
import { ReturnToWarehouseModal } from '../../components/fulfillment/returns/ReturnToWarehouseModal';
import { FloorDiscrepancyModal } from '../../components/fulfillment/discrepancies/FloorDiscrepancyModal';
import { FulfillmentSuccessScreen } from '../../components/fulfillment/FulfillmentSuccessScreen';
import { useCompletePickJob } from '../../hooks/useCompletePickJob';
import { useJobAssignment } from '../../hooks/useJobAssignment';
import { encodeLocation } from '../../utils/locationEncoder';
import type { Employee, JobItem, Product, User, WMSJob } from '../../types';

const mocks = vi.hoisted(() => ({
    context: {} as Record<string, unknown>, rpc: vi.fn(), assign: vi.fn(), report: vi.fn(), submitReturn: vi.fn(),
    getDetails: vi.fn(), load: vi.fn(), settings: {} as Record<string, unknown>
}));
const t = (key: string, params: Record<string, unknown> = {}) => [key, ...Object.values(params)].join(' ');
vi.mock('../../contexts/LanguageContext', () => ({ useLanguage: () => ({ t }) }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({ effectiveCountry: 'ET', settings: mocks.settings }) }));
vi.mock('../../components/fulfillment/FulfillmentContext', () => ({ useFulfillment: () => mocks.context }));
vi.mock('../../components/fulfillment/ItemAttributeBadges', () => ({ ItemAttributeBadges: () => null }));
vi.mock('../../services/supabase.service', () => ({ inventoryRequestsService: {} }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('../../utils/audioUtils', () => ({ playBeep: () => undefined }));
vi.mock('../../services/wms-jobs.service', async importOriginal => ({
    ...await importOriginal<typeof import('../../services/wms-jobs.service')>(),
    wmsJobsService: { getHistory: mocks.load, getById: mocks.getDetails }
}));
vi.mock('../../hooks/useInventoryRequestMutations', () => ({
    useCreateInventoryRequestMutation: () => ({ mutateAsync: mocks.submitReturn }),
    useCreateReceivingReturnBatchMutation: () => ({ mutateAsync: vi.fn() })
}));
vi.mock('../../hooks/useFloorDiscrepancies', () => ({
    useFloorDiscrepancies: () => ({ history: { data: [], isSuccess: true }, report: { mutateAsync: mocks.report }, resolve: { mutateAsync: vi.fn() } })
}));

const id = '00000000-0000-4000-8000-000000000010';
const site = { id: 'dc', name: 'Warehouse', barcodePrefix: '1234', country: 'ET' };
const user = { id: 'picker', employeeId: 'picker', role: 'picker', name: 'Picker Hana', email: 'hana@example.test', siteId: site.id } as User;
const manager = { ...user, role: 'warehouse_manager' } as User;
const item: JobItem = { productId: 'coffee', sku: 'ET-COFFEE', name: 'Coffee', location: 'A-01-01',
    expectedQty: 2, pickedQty: 0, status: 'Pending', batchNumber: 'COFFEE-LOT', expiryDate: '2029-01-01' };
const product = { id: item.productId, name: item.name, sku: item.sku, siteId: site.id, location: item.location } as Product;
const base: WMSJob = { id, jobNumber: 'PICK0001', siteId: site.id, countryCode: 'ET', type: 'PICK', status: 'Pending',
    priority: 'Normal', orderRef: 'SALE1', location: 'A-01-01', assignedTo: user.id, lineItems: [item], items: 1 };
const employee = { id: user.id, name: user.name, code: 'ET-HANA', email: user.email } as Employee;
const barcode = encodeLocation('A-01-01', '1234')!;
const time = '2026-12-27T07:12:00+00:00';

beforeEach(() => {
    let now = 100000;
    vi.spyOn(Date, 'now').mockImplementation(() => now += 1000);
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    mocks.settings = {};
    mocks.load.mockResolvedValue([]);
    mocks.getDetails.mockResolvedValue(null);
    mocks.context = { user, jobs: [], addNotification: vi.fn(), refreshData: vi.fn() };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function Workbench({ client, job, history }: { client: QueryClient; job: WMSJob; history: WMSJob[] }) {
    const [selected, setSelected] = useState<WMSJob | null>(null);
    const [details, setDetails] = useState(false);
    const [jobs, setJobs] = useState([job]);
    const complete = useCompletePickJob({ setJobs, queryClient: client, addNotification: vi.fn() });
    Object.assign(mocks.context, {
        user, activeSite: site, filteredJobs: jobs, jobs, historicalJobs: history, employees: [employee], sites: [site], products: [product],
        selectedJob: selected, setSelectedJob: setSelected, isDetailsOpen: details, setIsDetailsOpen: setDetails,
        resolveOrderRef: (ref: string) => ref, handleStartJob: vi.fn(), isSubmitting: false, loadHistoricalJobs: mocks.load,
        completeJob: complete, deleteJob: vi.fn(), refreshJobs: vi.fn()
    });
    return <PickTab />;
}
const row = (job: WMSJob) => ({ ...job, site_id: job.siteId, country_code: job.countryCode, job_number: job.jobNumber,
    completed_by: job.completedBy, completed_at: job.completedAt, order_ref: job.orderRef, assigned_to: job.assignedTo,
    line_items: job.lineItems });
async function scan(label: string, value: string) {
    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value } });
    await act(async () => { fireEvent.submit(input.closest('form')!); });
}

it('takes an assigned floor worker through FEFO, scanned count, completion and History with fixture RPCs', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const assigned = useAssignmentFixture();
    await assigned();
    expect(mocks.assign).toHaveBeenCalledExactlyOnceWith(id, user.id);
    const prepared = { ...base, status: 'In-Progress' } as WMSJob;
    const picked = { ...prepared, lineItems: [{ ...item, status: 'Picked' as const, pickedQty: 2 }] };
    const completed = { ...picked, status: 'Completed' as const, completedAt: time, completedBy: user.id };
    mocks.rpc.mockImplementation(async (name: string) => ({
        data: name === 'prepare_fefo_pick' ? row(prepared) : name === 'verify_pick_lot_and_record' ? row(picked)
            : { job: row(completed), pack: row({ ...base, id: 'pack', type: 'PACK' }) },
        error: null
    }));
    mocks.load.mockResolvedValue([{ ...completed, lineItems: [], pickSummary: { productName: 'Coffee', productSearch: 'Coffee ET-COFFEE' } }]);
    mocks.getDetails.mockResolvedValue(completed);
    render(<QueryClientProvider client={client}><Workbench client={client} job={base} history={[completed]} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: /warehouse.startJob/ }));
    const hub = within(screen.getByRole('dialog', { name: 'warehouse.tabs.pick' }));
    fireEvent.click(hub.getByRole('button', { name: 'warehouse.picking.startScanning' }));
    await screen.findByLabelText('warehouse.frontlineLocationBarcode');
    await scan('warehouse.frontlineLocationBarcode', barcode);
    await scan('warehouse.frontlineItemBarcode', item.sku);
    fireEvent.change(screen.getByLabelText('warehouse.fefoPhysicalBatch'), { target: { value: item.batchNumber } });
    fireEvent.change(screen.getByLabelText('warehouse.fefoPhysicalExpiry'), { target: { value: item.expiryDate } });
    fireEvent.click(screen.getByLabelText('warehouse.fefoPhysicalConfirmation'));
    const quantity = screen.getByRole('spinbutton');
    fireEvent.change(quantity, { target: { value: '2' } });
    await act(async () => { fireEvent.submit(quantity.closest('form')!); });
    expect(mocks.rpc).toHaveBeenCalledWith('verify_pick_lot_and_record', expect.objectContaining({
        p_job_id: id, p_item_index: 0, p_location_barcode: barcode, p_item_barcode: item.sku, p_quantity: 2, p_lot_verified: true
    }));
    const finish = await screen.findByRole('button', { name: /warehouse.*(complete|finish|finalize)/i });
    await act(async () => { fireEvent.click(finish); });
    const success = await screen.findByRole('dialog', { name: 'warehouse.picking.pickCompletedTitle' });
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
        'prepare_fefo_pick', 'verify_pick_lot_and_record', 'complete_pick_job'
    ]);
    expect(mocks.rpc).toHaveBeenCalledWith('complete_pick_job', { p_job_id: id });
    fireEvent.click(within(success).getByRole('button', { name: 'warehouse.history' }));
    await screen.findByRole('button', { name: /PICK0001/ });
    fireEvent.change(screen.getByRole('searchbox', { name: 'warehouse.picking.searchPickHistory' }), { target: { value: 'ET-COFFEE' } });
    const entry = screen.getByRole('button', { name: /PICK0001/ });
    expect(mocks.load).toHaveBeenCalledWith(site.id, 25, user.id, 'ET', 'PICK', 0);
    expect(within(entry).getByText(/Picker Hana/)).toBeTruthy();
    expect(entry.querySelector('time')?.getAttribute('datetime')).toBe(time);
    fireEvent.click(entry);
    const details = within(await screen.findByRole('dialog', { name: 'PICK0001' }));
    await details.findByText('Coffee');
    expect(mocks.getDetails).toHaveBeenCalledWith(id, { siteId: site.id, country: 'ET', type: 'PICK' });
    expect(details.getByText(/Picker Hana/)).toBeTruthy();
    expect(details.queryByRole('button', { name: 'warehouse.picking.amendQuantities' })).toBeNull();
});
function useAssignmentFixture() {
    mocks.assign.mockResolvedValue(undefined);
    const assignment = renderHook(() => useJobAssignment({ user, assignJob: mocks.assign, addNotification: vi.fn(), t }));
    return () => assignment.result.current.checkAndAssignJob({ ...base, assignedTo: undefined });
}

it('prevents dismissing the hub while a command is pending', () => {
    const close = vi.fn();
    render(<PickJobModal isOpen onClose={close} job={base} user={user} sites={[]} products={[product]} employees={[employee]}
        onStartPick={vi.fn()} onCompleteJob={vi.fn()} isSubmitting currentItem={item} resolveOrderRef={ref => ref || ''} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'warehouse.dismiss' })[0]);
    expect(close).not.toHaveBeenCalled();
});

it('leaves missing completion evidence blank and opens History from a keyboard-accessible button', () => {
    const openJob = vi.fn();
    const historical = { ...base, status: 'Completed' as const, updatedAt: time };
    render(<PickHistory historicalJobs={[historical]} openJob={openJob} resolveOrderRef={ref => ref || ''}
        employees={[employee]} user={user} t={t} loading={false} error={false} hasMore={false} onRetry={vi.fn()} onLoadMore={vi.fn()} />);
    expect(screen.queryByText(/Picker Hana/)).toBeNull();
    const entry = screen.getByRole('button', { name: /PICK0001/ });
    expect(entry.querySelector('time')).toBeNull();
    fireEvent.click(entry);
    expect(openJob).toHaveBeenCalledWith(historical);
});

it('submits only the changed decimal and preserves an untouched weighted line', async () => {
    const completed = { ...base, status: 'Completed' as const, lineItems: [
        { ...item, pickedQty: 1.5, status: 'Short' as const },
        { ...item, pickedQty: 1.75, status: 'Short' as const }
    ] };
    const notify = vi.fn();
    mocks.rpc.mockResolvedValue({ data: { saved: true, requestIds: [id] }, error: null });
    render(<QueryClientProvider client={new QueryClient()}><PickAmendModal isOpen onClose={vi.fn()} job={completed} currentUser={manager}
        addNotification={notify} refreshData={vi.fn().mockResolvedValue(undefined)} /></QueryClientProvider>);
    const quantities = screen.getAllByLabelText<HTMLInputElement>('warehouse.picking.amendedQuantity');
    expect(quantities.map(input => input.value)).toEqual(['1.5', '1.75']);
    fireEvent.change(screen.getByPlaceholderText('warehouse.picking.reasonPlaceholder'), { target: { value: 'Verified weighted quantity' } });
    const review = screen.getByRole<HTMLButtonElement>('button', { name: 'warehouse.picking.reviewChanges' });
    expect(review.disabled).toBe(true);
    fireEvent.change(quantities[0], { target: { value: '1.25' } });
    fireEvent.click(review);
    fireEvent.click(screen.getByRole('button', { name: 'warehouse.picking.submitAmendmentAndStockRequests' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('submit_pick_adjustment_requests', expect.objectContaining({
        p_job: id, p_kind: 'amend', p_lines: [{ index: 0, quantity: 1.25 }]
    })));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('success', 'warehouse.picking.amendmentRequested 1'));
});

it('offers no return action or stock request for a completed zero pick', () => {
    render(<QueryClientProvider client={new QueryClient()}><ReturnToWarehouseModal job={{ ...base, status: 'Completed', lineItems: [{ ...item, status: 'Short' }] }}
        user={user} products={[product]} addNotification={vi.fn()} onClose={vi.fn()} /></QueryClientProvider>);
    expect(screen.getByText('warehouse.picking.noPickedStockToReturn')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.submitReturn).not.toHaveBeenCalled();
});

it('submits a partial decimal return against the original positive line index', async () => {
    const notify = vi.fn();
    const completed = { ...base, status: 'Completed' as const, lineItems: [item, { ...item, pickedQty: 1.5 }] };
    mocks.rpc.mockResolvedValue({ data: { saved: true, requestIds: [id] }, error: null });
    render(<QueryClientProvider client={new QueryClient()}><ReturnToWarehouseModal job={completed}
        user={user} products={[product]} addNotification={notify} onClose={vi.fn()} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'warehouse.selectItem: Coffee' }));
    const quantity = screen.getByRole('spinbutton', { name: 'warehouse.returnQtyLabel' });
    fireEvent.change(quantity, { target: { value: '1.75' } });
    const review = screen.getByRole<HTMLButtonElement>('button', { name: 'warehouse.reviewCountButton 1' });
    expect(review.disabled).toBe(true);
    fireEvent.change(quantity, { target: { value: '0.25' } });
    fireEvent.click(review);
    fireEvent.click(screen.getByRole('button', { name: 'warehouse.submitForApprovalButton' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('submit_pick_adjustment_requests', expect.objectContaining({
        p_job: id, p_kind: 'return', p_lines: [{ index: 1, quantity: 0.25, reason: 'Wrong Item Picked', condition: 'Good' }]
    })));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('success', 'warehouse.itemsSubmittedForReturnApproval 1'));
    expect(mocks.submitReturn).not.toHaveBeenCalled();
});

it('reports a Picking discrepancy only after recount and a reason', async () => {
    mocks.report.mockResolvedValue({});
    render(<FloorDiscrepancyModal isOpen onClose={vi.fn()} job={{ ...base, status: 'In-Progress' }}
        user={user} initialCount={1} addNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recount independently' }));
    expect(mocks.report).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Second physical count'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Observed issue'), { target: { value: 'One unit on the shelf' } });
    fireEvent.click(screen.getByRole('button', { name: 'Report difference and hold job' }));
    await waitFor(() => expect(mocks.report).toHaveBeenCalledWith({
        jobId: id, itemIndex: 0, firstCount: 1, recount: 1, reason: 'One unit on the shelf'
    }));
});

it('does not claim a packing station when no packing job was returned', () => {
    render(<FulfillmentSuccessScreen isOpen onClose={vi.fn()} jobData={{ id, type: 'PICK' }} />);
    expect(screen.queryByText(/Packing Station/)).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
});


it('keeps the job hub open for retry when FEFO preparation fails', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Preparation rejected' } });
    render(<QueryClientProvider client={client}><Workbench client={client} job={base} history={[]} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: /warehouse.startJob/ }));
    const hub = within(screen.getByRole('dialog', { name: 'warehouse.tabs.pick' }));
    fireEvent.click(hub.getByRole('button', { name: 'warehouse.picking.startScanning' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('prepare_fefo_pick', { p_job: id }));
    expect(screen.queryByLabelText('warehouse.frontlineLocationBarcode')).toBeNull();
    expect(hub.getByRole('button', { name: 'warehouse.picking.startScanning' })).toBeTruthy();
});


it('keeps automatic quantity fill and prompts for lot proof without a false scan failure', async () => {
    mocks.settings = { requirePickQuantityEntry: false };
    const save = vi.fn();
    render(<PickScanner job={base} currentItem={item} currentProduct={product} products={[product]} onClose={vi.fn()}
        onScanLocation={vi.fn()} onScanItem={save} isProcessing={false} expectedPrefix="1234" />);
    await scan('warehouse.frontlineLocationBarcode', barcode);
    await scan('warehouse.frontlineItemBarcode', item.sku);
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByText('warehouse.fefoVerifyRequired')).toBeNull();
    expect(screen.getByLabelText('warehouse.fefoPhysicalConfirmation')).toBeTruthy();
});
