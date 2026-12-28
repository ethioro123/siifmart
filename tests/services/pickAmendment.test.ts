import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pickAdjustmentsService } from '../../services/pick-adjustments.service';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));

const requestId = '00000000-0000-4000-8000-000000000001';
const jobId = '00000000-0000-4000-8000-000000000002';
const savedId = '00000000-0000-4000-8000-000000000003';
const submission = { requestId, jobId, kind: 'amend' as const, reason: 'Verified weighted stock', lines: [{ index: 2, quantity: 1.25 }] };

beforeEach(() => rpc.mockReset());

describe('pick adjustments', () => {
    it('submits the exact decimal, original line index and stable request ID', async () => {
        rpc.mockResolvedValue({ data: { saved: true, requestIds: [savedId] }, error: null });
        await expect(pickAdjustmentsService.submit(submission)).resolves.toEqual({ saved: true, requestIds: [savedId] });
        expect(rpc).toHaveBeenCalledExactlyOnceWith('submit_pick_adjustment_requests', {
            p_batch: requestId, p_job: jobId, p_kind: 'amend', p_reason: submission.reason, p_lines: submission.lines
        });
    });

    it('rejects a zero return before sending a request', async () => {
        await expect(pickAdjustmentsService.submit({ ...submission, kind: 'return', lines: [{ index: 0, quantity: 0 }] })).rejects.toThrow();
        expect(rpc).not.toHaveBeenCalled();
    });

    it('surfaces rejection and incomplete responses without confirming a save', async () => {
        const error = new Error('Recorded quantity exceeded');
        rpc.mockResolvedValueOnce({ data: null, error });
        rpc.mockResolvedValueOnce({ data: { saved: true, requestIds: [savedId] }, error: null });
        await expect(pickAdjustmentsService.submit(submission)).rejects.toThrow(error.message);
        await expect(pickAdjustmentsService.submit({ ...submission, lines: [...submission.lines, { index: 3, quantity: 0.75 }] }))
            .rejects.toThrow('not confirmed');
    });
});
