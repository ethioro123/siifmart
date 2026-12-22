import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { custodyEvidenceService } from '../services/custody-evidence.service';

export function useCustodyEvidence(stage: 'warehouse_receiving' | 'store_transfer', referenceId: string) {
  const client = useQueryClient();
  const pinKey = ['custody-pin-status', stage, referenceId];
  return {
    begin: useMutation({ mutationFn: () => custodyEvidenceService.begin(stage, referenceId) }),
    finish: useMutation({ mutationFn: custodyEvidenceService.finish }),
    pinStatus: useQuery({ queryKey: pinKey, queryFn: custodyEvidenceService.pinStatus, enabled: stage === 'store_transfer', staleTime: 60_000 }),
    setPin: useMutation({
      mutationFn: custodyEvidenceService.setPin,
      onSuccess: () => client.setQueryData(pinKey, true)
    })
  };
}
