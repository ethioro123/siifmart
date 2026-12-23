import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { integrityEngineService, type IntegrityCallResult } from '../services/integrity-engine.service';

export function useIntegrityVerificationQueue(countryCode: string) {
  const client = useQueryClient(); const key = ['integrity-verification-calls', countryCode];
  return {
    query: useQuery({ queryKey: key, queryFn: () => integrityEngineService.listCalls(countryCode), staleTime: 15_000 }),
    claim: useMutation({ mutationFn: integrityEngineService.claimCall, onSuccess: () => client.invalidateQueries({ queryKey: key }) }),
    resolve: useMutation({ mutationFn: (input: { callId: string; result: IntegrityCallResult; notes: string }) => integrityEngineService.resolveCall(input), onSuccess: () => client.invalidateQueries({ queryKey: key }) })
  };
}

export function useExecutiveIntegrityVault(countryCode: string) {
  const client = useQueryClient(); const caseKey = ['integrity-cases', countryCode]; const rewardKey = ['integrity-rewards', countryCode];
  const refreshAll = () => Promise.all([client.invalidateQueries({ queryKey: caseKey }), client.invalidateQueries({ queryKey: rewardKey })]);
  return {
    cases: useQuery({ queryKey: caseKey, queryFn: () => integrityEngineService.listCases(countryCode), staleTime: 15_000 }),
    rewards: useQuery({ queryKey: rewardKey, queryFn: () => integrityEngineService.listRewards(countryCode), staleTime: 15_000 }),
    refresh: useMutation({ mutationFn: () => integrityEngineService.refresh(countryCode), onSuccess: refreshAll }),
    packet: useMutation({ mutationFn: integrityEngineService.createEvidencePacket })
  };
}
