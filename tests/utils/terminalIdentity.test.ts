// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
    compareSemver,
    getOrCreateTerminalKey,
    isVersionSupported,
    resetTerminalIdentityForTests,
    TERMINAL_KEY_STORAGE
} from '../../utils/terminalIdentity';

describe('terminalIdentity', () => {
    beforeEach(() => {
        resetTerminalIdentityForTests();
        if (typeof window !== 'undefined') {
            window.localStorage.removeItem(TERMINAL_KEY_STORAGE);
        }
    });

    it('creates and reuses a durable non-secret terminal key', () => {
        const first = getOrCreateTerminalKey();
        const second = getOrCreateTerminalKey();
        expect(first).toMatch(/^term-/);
        expect(second).toBe(first);
        expect(window.localStorage.getItem(TERMINAL_KEY_STORAGE)).toBe(first);
    });

    it('compares semantic versions accurately', () => {
        expect(compareSemver('3.6.2', '3.6.0')).toBe(1);
        expect(compareSemver('3.6.2', '3.6.2')).toBe(0);
        expect(compareSemver('3.5.9', '3.6.0')).toBe(-1);
        expect(compareSemver('v3.10.0', '3.6.2')).toBe(1);
    });

    it('checks minimum supported version while allowing development builds', () => {
        expect(isVersionSupported('3.6.2', '3.6.0')).toBe(true);
        expect(isVersionSupported('3.6.0', '3.6.0')).toBe(true);
        expect(isVersionSupported('3.5.4', '3.6.0')).toBe(false);
        expect(isVersionSupported('development', '3.6.0')).toBe(true);
    });
});
