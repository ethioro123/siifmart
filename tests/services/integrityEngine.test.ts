import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../lib/supabase', () => ({ supabase: mock }));
import { integrityEngineService } from '../../services/integrity-engine.service';

const callId = '11111111-1111-4111-8111-111111111111';
const caseId = '22222222-2222-4222-8222-222222222222';

beforeEach(() => vi.clearAllMocks());

describe('integrity engine service boundaries', () => {
  it('loads a bounded country-scoped verifier queue', async () => {
    mock.rpc.mockResolvedValue({ data: [], error: null });
    await expect(integrityEngineService.listCalls('et')).resolves.toEqual([]);
    expect(mock.rpc).toHaveBeenCalledWith('list_integrity_verification_queue', { p_country: 'ET', p_limit: 25, p_offset: 0 });
  });
  it('requires server confirmation for call claims and results', async () => {
    mock.rpc.mockResolvedValueOnce({ data: { callId, status: 'in_progress' }, error: null });
    await integrityEngineService.claimCall(callId);
    expect(mock.rpc).toHaveBeenLastCalledWith('claim_integrity_verification_call', { p_call: callId });
    mock.rpc.mockResolvedValueOnce({ data: { callId, status: 'completed', result: 'confirmed' }, error: null });
    await integrityEngineService.resolveCall({ callId, result: 'confirmed', notes: '' });
    expect(mock.rpc).toHaveBeenLastCalledWith('resolve_integrity_verification_call', { p_call: callId, p_result: 'confirmed', p_notes: '' });
  });
  it('rejects mismatched confirmations and invalid countries', async () => {
    mock.rpc.mockResolvedValue({ data: { callId: caseId, status: 'in_progress' }, error: null });
    await expect(integrityEngineService.claimCall(callId)).rejects.toThrow('not confirmed');
    await expect(integrityEngineService.listCases('US')).rejects.toThrow();
  });
  it('creates an immutable evidence snapshot through the dedicated RPC', async () => {
    const response = { packetId: callId, sha256: 'a'.repeat(64), createdAt: '2026-12-23T00:00:00Z', packet: { case: caseId } };
    mock.rpc.mockResolvedValue({ data: response, error: null });
    await expect(integrityEngineService.createEvidencePacket(caseId)).resolves.toEqual(response);
    expect(mock.rpc).toHaveBeenCalledWith('create_integrity_evidence_packet', { p_case: caseId });
  });
});
