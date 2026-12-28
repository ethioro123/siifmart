import { z } from 'zod';
import { supabase } from '../lib/supabase';

const incidentReceipt = z.object({ id: z.string().uuid(), routed: z.boolean() });

export const driverIncidentsService = {
    async submit(input: { requestId: string; jobId?: string; type: string; description: string }) {
        const { data, error } = await supabase.rpc('submit_driver_incident', {
            p_request: input.requestId, p_job: input.jobId ?? null,
            p_type: input.type, p_description: input.description.trim()
        });
        if (error) throw error;
        const saved = incidentReceipt.parse(data);
        if (saved.id !== input.requestId) throw new Error('Incident save was not confirmed.');
        return saved;
    }
};
