import { z } from 'zod';
import { supabase } from '../lib/supabase';
const intakeConfirmation = z.object({
 saved: z.literal(true), jobId: z.string().uuid(), siteId: z.string().uuid(),
 countryCode: z.string().regex(/^[A-Z]{2}$/), receivedAt: z.string(), hasDiscrepancy: z.boolean()
});
export const transferIntakeService = {
 async accept(input: { jobId: string; evidenceId: string; pin: string }) {
  const { jobId, evidenceId, pin } = input;
  z.string().uuid().parse(jobId);
  z.string().uuid().parse(evidenceId);
  if (!/^\d{4}$/.test(pin)) throw new Error('Enter your four-digit acceptance PIN');
  const { data, error } = await supabase.rpc('accept_transfer_with_custody', { p_job: jobId, p_evidence: evidenceId, p_pin: pin });
  if (error) throw error;
  const confirmed = intakeConfirmation.parse(data);
  if (confirmed.jobId !== jobId) throw new Error('Receipt confirmation does not match the shipment');
  return confirmed;
 }
};
