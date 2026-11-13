import { expect, it } from 'vitest';
import { isReleaseEligible } from '../../utils/releaseEligibility';
import type { TerminalTelemetryState } from '../../utils/terminalTelemetryState';
const state = { terminal: { countryCode: 'ET', releaseChannel: 'pilot', status: 'active', pendingSyncCount: 0, failedSyncCount: 0 }, policy: { countryCode: 'ET', releaseChannel: 'pilot', targetVersion: '3.6.3', rolloutPaused: false } } as TerminalTelemetryState;
it('only exposes the explicitly approved country and channel target', () => {
    expect(isReleaseEligible(state, '3.6.3')).toBe(true);
    expect(isReleaseEligible(state, '3.6.4')).toBe(false);
    expect(isReleaseEligible({ ...state, policy: null }, '3.6.3')).toBe(false);
    expect(isReleaseEligible({ ...state, policy: { ...state.policy!, countryCode: 'KE' } }, '3.6.3')).toBe(false);
    expect(isReleaseEligible({ ...state, policy: { ...state.policy!, releaseChannel: 'stable' } }, '3.6.3')).toBe(false);
});
it('blocks paused, revoked and unsynchronized terminals', () => {
    expect(isReleaseEligible({ ...state, policy: { ...state.policy!, rolloutPaused: true } }, '3.6.3')).toBe(false);
    expect(isReleaseEligible({ ...state, terminal: { ...state.terminal!, status: 'revoked' } }, '3.6.3')).toBe(false);
    expect(isReleaseEligible({ ...state, terminal: { ...state.terminal!, pendingSyncCount: 1 } }, '3.6.3')).toBe(false);
});
