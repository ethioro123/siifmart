import { z } from 'zod';
import { supabase } from '../lib/supabase';

export type CustodyStage = 'warehouse_receiving' | 'store_transfer';
export type CustodyOutcome = 'accepted' | 'rejected';
export type CustodyRejectionReason = 'counterfeit' | 'short_weight' | 'near_expiry' | 'seal_broken' | 'other';

const challengeSchema = z.object({
  challengeId: z.string().uuid(), objectPath: z.string().min(10), expiresAt: z.string(), serverTime: z.string()
});
const evidenceSchema = z.object({
  evidenceId: z.string().uuid(), capturedAt: z.string(), distanceM: z.number().nullable(), outcome: z.enum(['accepted', 'rejected'])
});
const pinStatusSchema = z.object({ configured: z.boolean() });

export interface CustodyChallenge extends z.infer<typeof challengeSchema> {}
export interface CustodyEvidenceResult extends z.infer<typeof evidenceSchema> {}

export const custodyEvidenceService = {
  async begin(stage: CustodyStage, referenceId: string): Promise<CustodyChallenge> {
    z.string().uuid().parse(referenceId);
    const { data, error } = await supabase.rpc('begin_optional_location_custody_capture', { p_stage: stage, p_reference: referenceId });
    if (error) throw error;
    return challengeSchema.parse(data);
  },

  async finish(input: {
    challenge: CustodyChallenge; image: Blob; latitude: number; longitude: number; accuracyM: number;
    outcome: CustodyOutcome; rejectionReason?: CustodyRejectionReason; notes?: string;
  }): Promise<CustodyEvidenceResult> {
    const upload = await supabase.storage.from('custody-evidence').upload(input.challenge.objectPath, input.image, {
      contentType: input.image.type || 'image/webp', upsert: false, cacheControl: '3600'
    });
    if (upload.error) throw upload.error;
    const { data, error } = await supabase.rpc('complete_optional_location_custody_capture', {
      p_challenge: input.challenge.challengeId,
      p_object_path: input.challenge.objectPath,
      p_latitude: input.latitude,
      p_longitude: input.longitude,
      p_accuracy_m: Math.round(input.accuracyM),
      p_outcome: input.outcome,
      p_rejection_reason: input.rejectionReason || null,
      p_notes: input.notes?.trim() || null
    });
    if (error) throw error;
    return evidenceSchema.parse(data);
  },

  async pinStatus(): Promise<boolean> {
    const { data, error } = await supabase.rpc('get_custody_pin_status');
    if (error) throw error;
    return pinStatusSchema.parse(data).configured;
  },

  async setPin(pin: string): Promise<void> {
    if (!/^\d{4}$/.test(pin)) throw new Error('Enter exactly four digits');
    const { data, error } = await supabase.rpc('set_custody_acceptance_pin', { p_pin: pin });
    if (error) throw error;
    if (!data?.configured) throw new Error('PIN setup was not confirmed');
  }
};
