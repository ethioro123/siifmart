import type { TerminalTelemetryState } from './terminalTelemetryState';

/** A cached policy only controls the prompt; activation still needs fresh server authorization. */
export function isReleaseEligible(state: TerminalTelemetryState, version?: string): boolean {
    const { terminal, policy } = state;
    return Boolean(version && /^\d+\.\d+\.\d+$/.test(version) && terminal && policy &&
        terminal.status !== 'revoked' && terminal.countryCode === policy.countryCode &&
        terminal.releaseChannel === policy.releaseChannel && !policy.rolloutPaused &&
        policy.targetVersion === version && terminal.pendingSyncCount === 0 &&
        terminal.failedSyncCount === 0);
}
