import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { doubleBlindSourcingService } from '../services/double-blind-sourcing.service';

export function useMarketPulse() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['market-pulse'], queryFn: () => doubleBlindSourcingService.listMarketPulse(), staleTime: 60_000 });
  const submit = useMutation({
    mutationFn: doubleBlindSourcingService.submitMarketPulse,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['market-pulse'] })
  });
  return { query, submit };
}

export function useCompetitiveSourcing(countryCode: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['competitive-sourcing', countryCode],
    queryFn: () => doubleBlindSourcingService.listCompetitiveWork(countryCode),
    staleTime: 30_000
  });
  const submit = useMutation({
    mutationFn: doubleBlindSourcingService.submitCompetitiveOffer,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['competitive-sourcing', countryCode] })
  });
  const openWeek = useMutation({
    mutationFn: ({ weekStart, deadline }: { weekStart: string; deadline: string }) =>
      doubleBlindSourcingService.openSourcingWeek(countryCode, weekStart, deadline),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['competitive-sourcing', countryCode] })
  });
  return { query, submit, openWeek };
}
