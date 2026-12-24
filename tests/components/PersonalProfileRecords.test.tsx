// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import DocumentsTab from '../../components/staff-profile/tabs/DocumentsTab';
import TimeOffTab from '../../components/staff-profile/tabs/TimeOffTab';
import PayrollTab from '../../components/staff-profile/tabs/PayrollTab';
import type { Employee } from '../../types';

const mocks = vi.hoisted(() => ({
    docs: vi.fn(), upload: vi.fn(), leaves: vi.fn(), submit: vi.fn(), toast: vi.fn()
}));
vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({ user: { id: 'my-id', name: 'Profile Fixture', role: 'cashier' }, showToast: mocks.toast })
}));
vi.mock('../../services/employee-documents.service', () => ({
    employeeDocumentsService: { listDocumentSummaries: mocks.docs, addDocument: mocks.upload }
}));
vi.mock('../../services/leave-requests.service', () => ({
    leaveRequestsService: { fetchLeaves: mocks.leaves, createLeave: mocks.submit }
}));
vi.mock('../../services/hrPolicySettings', () => ({
    readCountryLeaveAllowances: async () => ({ annualLeaveDays: 16, sickLeaveDays: 30 })
}));

const employee = { id: 'my-id', name: 'Profile Fixture', siteId: 'site-1', country: 'ET', salary: 15000 } as Employee;

function show(component: React.ReactNode) {
    return render(<QueryClientProvider client={new QueryClient()}>{component}</QueryClientProvider>);
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it('restores saved documents and leaves rejected uploads out of the list', async () => {
    mocks.docs.mockResolvedValue([{ id: 'doc-1', name: 'Saved contract.pdf', doc_type: 'Employment Contract', created_at: '2026-12-20', verified: true }]);
    mocks.upload.mockRejectedValue(new Error('Denied'));
    show(<DocumentsTab employeeId={employee.id} country="ET" canUpload />);
    expect(await screen.findByText('Saved contract.pdf')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Choose a personnel document'), {
        target: { files: [new File(['%PDF-1.4'], 'rejected.pdf', { type: 'application/pdf' })] }
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload failed');
    expect(screen.queryByText('rejected.pdf')).toBeNull();
    expect(mocks.toast).not.toHaveBeenCalledWith('Document uploaded', 'success');
    expect(mocks.docs).toHaveBeenCalledWith('my-id', 'ET');
});

it('retains the leave form after a failed save and reloads after a confirmed retry', async () => {
    mocks.leaves.mockResolvedValueOnce([]).mockResolvedValue([{
        id: 'leave-1', leave_type: 'Annual Leave', status: 'Pending', start_date: '2026-12-28', end_date: '2026-12-28', days: 1
    }]);
    mocks.submit.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ id: 'leave-1' });
    show(<TimeOffTab employee={employee} isOwnProfile country="ET" canReview={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Request time off' }));
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: 'Test leave' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be submitted');
    expect(screen.getByLabelText(/Reason/)).toHaveValue('Test leave');
    expect(mocks.toast).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Pending')).toBeTruthy();
    expect(mocks.submit).toHaveBeenLastCalledWith(expect.objectContaining({ employee_id: 'my-id', site_id: 'site-1', leave_type: 'Annual Leave' }));
});

it('shows base pay without creating downloadable payroll statements from it', () => {
    show(<PayrollTab employee={employee} canManageEmployees={false} handleEditSalary={vi.fn()} currency="ETB" />);
    expect(screen.getByText('ETB 15,000')).toBeTruthy();
    expect(screen.getByText(/individual payroll statements are not available/i)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
});
