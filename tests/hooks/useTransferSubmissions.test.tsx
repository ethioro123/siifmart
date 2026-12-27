// @vitest-environment jsdom
import React, { type PropsWithChildren } from 'react';
import { webcrypto } from 'node:crypto';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useBulkTransferSubmission, useTransferDiscrepancySubmission } from '../../hooks/useTransferSubmissions';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));

const first = '4e59f829-39d9-4344-a5e2-a0f0a63de661';
const second = '4e59f829-39d9-4344-a5e2-a0f0a63de662';
const third = '4e59f829-39d9-4344-a5e2-a0f0a63de663';
const wrapper = ({ children }: PropsWithChildren) =>
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

beforeEach(() => {
    rpc.mockReset();
    vi.stubGlobal('crypto', webcrypto);
});
afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
});

it('replays the same bulk request after the connection drops and the dialog reopens', async () => {
    const original = renderHook(() => useBulkTransferSubmission('employee'), { wrapper });
    const allocations = [
        { destination_id: first, product_id: third, quantity: 3, measure: false },
        { destination_id: second, product_id: third, quantity: 2, measure: false },
    ];
    rpc.mockResolvedValueOnce({ data: null, error: new Error('Response lost') });
    await act(async () => {
        await expect(original.result.current.mutateAsync({ source: third, allocations })).rejects.toThrow('Response lost');
    });
    original.unmount();

    rpc.mockResolvedValueOnce({ data: [first, second], error: null });
    const retry = renderHook(() => useBulkTransferSubmission('employee'), { wrapper });
    await act(async () => {
        await expect(retry.result.current.mutateAsync({ source: third, allocations: [...allocations].reverse() }))
            .resolves.toEqual([first, second]);
    });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0][1]).toEqual(rpc.mock.calls[1][1]);
    expect(rpc.mock.calls[0][0]).toBe('submit_bulk_distribution');
});

it('requires the related claim in the atomic confirmation and keeps the key on failure', async () => {
    const { result } = renderHook(() => useTransferDiscrepancySubmission('employee'), { wrapper });
    const input = { jobId: first, itemIndex: 0, discrepancy: 'shortage', action: 'claim', quantity: 0.25,
        notes: 'Verified receipt', reason: 'COUNT_ERROR', amount: 100 } as const;
    const response = { resolutionId: second, claimId: null, replacementId: null, adjustmentId: null };
    rpc.mockResolvedValueOnce({ data: response, error: null });
    rpc.mockResolvedValueOnce({ data: { ...response, claimId: third }, error: null });

    await act(async () => {
        await expect(result.current.mutateAsync(input)).rejects.toThrow('Incomplete discrepancy confirmation');
        await expect(result.current.mutateAsync(input)).resolves.toMatchObject({ claimId: third });
    });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1]);
    expect(rpc.mock.calls[0][0]).toBe('submit_transfer_discrepancy');
    expect(rpc.mock.calls[0][1].p_quantity).toBe(0.25);
});
