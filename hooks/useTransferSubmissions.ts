import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
    try { previous = localStorage.getItem(key); } catch { /* In-memory retry remains available. */ }
    const id = previous || pendingKeys.get(key) || crypto.randomUUID();
    pendingKeys.set(key, id);
    try { localStorage.setItem(key, id); } catch { /* In-memory retry remains available. */ }
    return { id, clear: () => {
        pendingKeys.delete(key);
        try { localStorage.removeItem(key); } catch { /* The recorded server response remains replayable. */ }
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
            const expectedJobs = new Set(allocations.map(allocation => allocation.destination_id)).size;
            if (ids.length !== expectedJobs || new Set(ids).size !== expectedJobs) throw new Error('Incomplete distribution confirmation');
            request.clear();
            return ids;
        },
    });
}

export function useReceivedTransferQuantities(jobId?: string, itemIndex?: number, actorId?: string) {
    return useQuery({
        queryKey: ['received-transfer-quantities', actorId, jobId, itemIndex],
        enabled: Boolean(jobId && actorId && itemIndex !== undefined),
        queryFn: async () => {
            const { data, error } = await supabase.rpc('get_received_transfer_line_quantities', {
                p_job_id: jobId, p_item_index: itemIndex,
            });
            if (error) throw error;
            return z.object({ expected: z.number().nullable(), received: z.number().nullable() }).parse(data);
        },
    });
}

export function useRecordedTransferDecisions(jobId?: string, actorId?: string, siteId?: string) {
    return useQuery({
        queryKey: ['transfer-decisions', jobId, actorId, siteId],
        enabled: Boolean(jobId && actorId && siteId),
        queryFn: async () => {
            if (!jobId || !siteId) throw new Error('Transfer and destination are required');
            const { data, error } = await supabase.from('discrepancy_resolutions')
                .select('line_item_index,resolution_type,resolution_status')
                .eq('transfer_id', jobId)
                .eq('site_id', siteId)
                .in('resolution_type', ['accept', 'reject', 'adjust', 'dispose', 'replace'])
                .neq('resolution_status', 'rejected')
                .order('line_item_index')
                .limit(500);
            if (error) throw error;
            return new Set((data || []).map(row => row.line_item_index));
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
            if ((input.action === 'claim' && !result.claimId) || (input.action === 'replace' && !result.replacementId)) {
                throw new Error('Incomplete discrepancy confirmation');
            }
            request.clear();
            return result;
        },
        onSuccess: (result, input) => {
            void cache.invalidateQueries({ queryKey: ['transfer-decisions', input.jobId] });
            if (result.adjustmentId) {
                void cache.invalidateQueries({ queryKey: ['inventory_requests'] });
                void cache.invalidateQueries({ queryKey: [PRODUCT_APPROVAL_INBOX_KEY] });
            }
        },
    });
}
