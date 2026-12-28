import { z } from 'zod';
import { supabase } from '../lib/supabase';

const entry = z.object({
    index: z.number().int().nonnegative(),
    quantity: z.number().finite().nonnegative().lt(1_000_000_000),
    reason: z.string().max(120).optional(),
    condition: z.string().max(80).optional()
});
const request = z.object({
    requestId: z.string().uuid(), jobId: z.string().uuid(), kind: z.enum(['return', 'amend']),
    reason: z.string().trim().min(4).max(1200), lines: z.array(entry).min(1).max(25)
}).strict();
const result = z.object({ saved: z.literal(true), requestIds: z.array(z.string().uuid()).min(1) });
export type PickAdjustmentInput = z.infer<typeof request>;

export const pickAdjustmentsService = {
    async submit(input: PickAdjustmentInput) {
        const value = request.parse(input);
        if (value.kind === 'return' && value.lines.some(line => line.quantity <= 0)) {
            throw new Error('A return needs a positive recorded picked quantity.');
        }
        const { data, error } = await supabase.rpc('submit_pick_adjustment_requests', {
            p_batch: value.requestId, p_job: value.jobId, p_kind: value.kind, p_reason: value.reason, p_lines: value.lines
        });
        if (error) throw error;
        const saved = result.parse(data);
        if (saved.requestIds.length !== value.lines.length) throw new Error('The pick requests were not confirmed.');
        return saved;
    }
};
