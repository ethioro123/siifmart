import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    terminalTelemetryService,
    type ReleaseFeatureFlags,
    type ReleasePolicyRecord,
    type TerminalRecord
} from '../services/terminal-telemetry.service';
import type { ReleaseChannel, TerminalStatus } from '../utils/terminalIdentity';

export const RELEASE_CONTROL_PAGE_SIZE = 25;

export function releaseControlKeys(countryCode: 'ET' | 'KE', siteId?: string, page = 0) {
    return {
        policies: ['release-control', 'policies', countryCode] as const,
        terminals: ['release-control', 'terminals', countryCode, siteId || 'all', page] as const,
        terminalsPrefix: ['release-control', 'terminals', countryCode] as const
    };
}

export function useReleaseControl(options: {
    countryCode: 'ET' | 'KE';
    siteId?: string;
    page?: number;
}) {
    const { countryCode, siteId, page = 0 } = options;
    const queryClient = useQueryClient();
    const keys = releaseControlKeys(countryCode, siteId, page);

    const policiesQuery = useQuery<ReleasePolicyRecord[]>({
        queryKey: keys.policies,
        queryFn: () => terminalTelemetryService.fetchReleasePolicies(countryCode),
        staleTime: 60_000
    });

    const terminalsQuery = useQuery<TerminalRecord[]>({
        queryKey: keys.terminals,
        queryFn: () =>
            terminalTelemetryService.fetchTerminals({
                countryCode,
                siteId: siteId || undefined,
                limit: RELEASE_CONTROL_PAGE_SIZE,
                offset: page * RELEASE_CONTROL_PAGE_SIZE
            }),
        staleTime: 30_000
    });

    const updatePolicyMutation = useMutation({
        mutationFn: (input: {
            releaseChannel: ReleaseChannel;
            targetVersion: string;
            minSupportedVersion: string;
            rolloutPaused: boolean;
            pauseReason?: string | null;
            maxSyncErrorRate: number;
            featureFlags: ReleaseFeatureFlags;
        }) =>
            terminalTelemetryService.updateReleasePolicy({
                countryCode,
                ...input
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: keys.policies });
        }
    });

    const updateTerminalMutation = useMutation({
        mutationFn: (input: {
            terminalId: string;
            status?: TerminalStatus;
            releaseChannel?: ReleaseChannel;
        }) =>
            terminalTelemetryService.updateTerminalControl(input.terminalId, {
                status: input.status,
                releaseChannel: input.releaseChannel
            }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: keys.terminalsPrefix });
        }
    });

    return {
        policies: policiesQuery.data ?? [],
        terminals: terminalsQuery.data ?? [],
        isLoadingPolicies: policiesQuery.isLoading,
        isLoadingTerminals: terminalsQuery.isLoading,
        policiesError: policiesQuery.error,
        terminalsError: terminalsQuery.error,
        refetchAll: async () => {
            await Promise.all([policiesQuery.refetch(), terminalsQuery.refetch()]);
        },
        updatePolicy: updatePolicyMutation.mutateAsync,
        isUpdatingPolicy: updatePolicyMutation.isPending,
        updateTerminal: updateTerminalMutation.mutateAsync,
        isUpdatingTerminal: updateTerminalMutation.isPending
    };
}
