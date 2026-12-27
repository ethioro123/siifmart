import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { supabase } from '../lib/supabase';
import type { DiscrepancyType, ResolutionType } from '../types';
import { PRODUCT_APPROVAL_INBOX_KEY } from '../utils/approvalInbox';

export interface BulkTransferAllocation {
    destination_id: string;
    product_id: string;
    quantity: number;
    measure: boolean;
}

interface DiscrepancySubmission {
    jobId: string;
    itemIndex: number;
    discrepancy: DiscrepancyType;
    action: ResolutionType;
    quantity: number;
    notes: string;
    reason: string;
    amount: number | null;
}

const pendingKeys = new Map<string, string>();

async function submissionKey(actorId: string, operation: string, payload: unknown) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
    const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const key = `siifmart:transfer:${actorId}:${operation}:${fingerprint}`;
    let previous: string | null | undefined;
    try { previous = sessionStorage.getItem(key); } catch { /* In-memory retry remains available. */ }
    const id = previous || pendingKeys.get(key) || crypto.randomUUID();
    pendingKeys.set(key, id);
    try { sessionStorage.setItem(key, id); } catch { /* In-memory retry remains available. */ }
    return { id, clear: () => {
        pendingKeys.delete(key);
        try { sessionStorage.removeItem(key); } catch { /* The recorded server response remains replayable. */ }
    } };
}

export function useBulkTransferSubmission(actorId?: string) {
    return useMutation({
        mutationFn: async ({ source, allocations }: { source: string; allocations: BulkTransferAllocation[] }) => {
            if (!actorId) throw new Error('Authenticated employee required');
            const ordered = [...allocations].sort((a, b) => a.destination_id.localeCompare(b.destination_id)
                || a.product_id.localeCompare(b.product_id) || a.quantity - b.quantity || Number(a.measure) - Number(b.measure));
            const request = await submissionKey(actorId, 'bulk', [source, ordered]);
            const { data, error } = await supabase.rpc('submit_bulk_distribution', {
                p_request_id: request.id, p_source: source, p_allocations: ordered,
            });
            if (error) throw error;
            const ids = z.array(z.string().uuid()).min(1).parse(data);
            if (new Set(ids).size !== new Set(allocations.map(allocation => allocation.destination_id)).size
                || ids.length !== new Set(ids).size) throw new Error('Incomplete distribution confirmation');
            request.clear();
            return ids;
        },
    });
}

export function useTransferDiscrepancySubmission(actorId?: string) {
    const cache = useQueryClient();
    return useMutation({
        mutationFn: async (input: DiscrepancySubmission) => {
            if (!actorId) throw new Error('Authenticated employee required');
            const request = await submissionKey(actorId, 'discrepancy', input);
            const { data, error } = await supabase.rpc('submit_transfer_discrepancy', {
                p_request_id: request.id, p_job_id: input.jobId, p_item_index: input.itemIndex,
                p_discrepancy: input.discrepancy, p_action: input.action, p_quantity: input.quantity,
                p_notes: input.notes, p_reason: input.reason, p_claim_amount: input.amount,
            });
            if (error) throw error;
            const result = z.object({
                resolutionId: z.string().uuid(), claimId: z.string().uuid().nullable(),
                replacementId: z.string().uuid().nullable(), adjustmentId: z.string().uuid().nullable(),
            }).parse(data);
            if (input.action === 'claim' && !result.claimId || input.action === 'replace' && !result.replacementId) {
                throw new Error('Incomplete discrepancy confirmation');
            }
            request.clear();
            return result;
        },
        onSuccess: result => {
            if (result.adjustmentId) {
                void cache.invalidateQueries({ queryKey: ['inventory_requests'] });
                void cache.invalidateQueries({ queryKey: [PRODUCT_APPROVAL_INBOX_KEY] });
            }
        },
    });
}
