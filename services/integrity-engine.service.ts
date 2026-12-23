import { z } from 'zod';
import { supabase } from '../lib/supabase';

const callSchema = z.object({
  callId: z.string().uuid(), status: z.enum(['pending', 'in_progress', 'completed']), priority: z.enum(['normal', 'high', 'urgent']),
  reasonCode: z.string(), result: z.enum(['confirmed', 'discrepancy', 'fake', 'unreachable']).nullish(), assignedTo: z.string().uuid().nullish(),
  traderName: z.string(), traderPhone: z.string(), marketArea: z.string(), declaredPrice: z.coerce.number().int(), stockAvailable: z.boolean(),
  productName: z.string(), sku: z.string(), createdAt: z.string()
});
const caseSchema = z.object({
  caseId: z.string().uuid(), riskScore: z.number().int().min(0).max(100), incidentCount: z.number().int().nonnegative(),
  enforcementMode: z.enum(['silent', 'block']), status: z.enum(['monitoring', 'referred_hr', 'closed']), employeeId: z.string().uuid(),
  employeeName: z.string(), employeeCode: z.string().nullish(), role: z.string(), firstObservedAt: z.string(), lastObservedAt: z.string()
});
const rewardSchema = z.object({
  rewardId: z.string().uuid(), zone: z.enum(['zone1', 'zone2', 'zone3', 'zone4']), entryType: z.enum(['bonus', 'strike', 'eligibility']),
  amount: z.coerce.number().int().nonnegative(), status: z.enum(['pending', 'payable', 'cleared', 'forfeited']), reasonCode: z.string(),
  employeeId: z.string().uuid(), employeeName: z.string(), createdAt: z.string(), vestAfter: z.string().nullish()
});
const refreshSchema = z.object({ queued: z.number().int().nonnegative(), activeCases: z.number().int().nonnegative(), openRewards: z.number().int().nonnegative(), refreshedAt: z.string() });
const packetSchema = z.object({ packetId: z.string().uuid(), sha256: z.string().length(64), createdAt: z.string(), packet: z.record(z.string(), z.unknown()) });

export type IntegrityVerificationCall = z.infer<typeof callSchema>;
export type IntegrityCase = z.infer<typeof caseSchema>;
export type IntegrityReward = z.infer<typeof rewardSchema>;
export type IntegrityEvidencePacket = z.infer<typeof packetSchema>;
export type IntegrityCallResult = 'confirmed' | 'discrepancy' | 'fake' | 'unreachable';

function country(value: string): 'ET' | 'KE' { return z.enum(['ET', 'KE']).parse(value.toUpperCase()); }

export const integrityEngineService = {
  async refresh(countryCode: string) {
    const { data, error } = await supabase.rpc('refresh_integrity_engine', { p_country: country(countryCode) });
    if (error) throw error; return refreshSchema.parse(data);
  },
  async listCalls(countryCode: string, offset = 0): Promise<IntegrityVerificationCall[]> {
    const { data, error } = await supabase.rpc('list_integrity_verification_queue', { p_country: country(countryCode), p_limit: 25, p_offset: Math.max(0, offset) });
    if (error) throw error; return z.array(callSchema).parse(data ?? []);
  },
  async claimCall(callId: string): Promise<void> {
    const id = z.string().uuid().parse(callId); const { data, error } = await supabase.rpc('claim_integrity_verification_call', { p_call: id });
    if (error) throw error; if (data?.callId !== id || data?.status !== 'in_progress') throw new Error('Verification call claim was not confirmed');
  },
  async resolveCall(input: { callId: string; result: IntegrityCallResult; notes: string }): Promise<void> {
    const parsed = z.object({ callId: z.string().uuid(), result: z.enum(['confirmed', 'discrepancy', 'fake', 'unreachable']), notes: z.string().max(2000) }).parse(input);
    const { data, error } = await supabase.rpc('resolve_integrity_verification_call', { p_call: parsed.callId, p_result: parsed.result, p_notes: parsed.notes.trim() });
    if (error) throw error; if (data?.callId !== parsed.callId || data?.status !== 'completed' || data?.result !== parsed.result) throw new Error('Verification result was not confirmed');
  },
  async listCases(countryCode: string, offset = 0): Promise<IntegrityCase[]> {
    const { data, error } = await supabase.rpc('list_integrity_vault', { p_country: country(countryCode), p_limit: 25, p_offset: Math.max(0, offset) });
    if (error) throw error; return z.array(caseSchema).parse(data ?? []);
  },
  async listRewards(countryCode: string, offset = 0): Promise<IntegrityReward[]> {
    const { data, error } = await supabase.rpc('list_integrity_rewards', { p_country: country(countryCode), p_limit: 25, p_offset: Math.max(0, offset) });
    if (error) throw error; return z.array(rewardSchema).parse(data ?? []);
  },
  async createEvidencePacket(caseId: string): Promise<IntegrityEvidencePacket> {
    const id = z.string().uuid().parse(caseId); const { data, error } = await supabase.rpc('create_integrity_evidence_packet', { p_case: id });
    if (error) throw error; return packetSchema.parse(data);
  }
};
