// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StoreProvider, useStore } from '../../contexts/CentralStore';

const mocks = vi.hoisted(() => {
    let authListener: ((event: string, session: any) => void) | null = null;
    const signIn = vi.fn(async () => {
        const session = { user: { id: 'ceo-1', email: 'ceo@siifmart.com' } };
        authListener?.('SIGNED_IN', session);
        return { user: session.user, session };
    });
    const getSession = vi.fn(async () => null);
    const getCurrentAuthUser = vi.fn();
    const getEmployeeAvatar = vi.fn();
    const recordLoginHistory = vi.fn(async () => {});
    const getById = vi.fn();
    const update = vi.fn();
    const onAuthStateChange = vi.fn((cb: (event: string, session: any) => void) => {
        authListener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    return {
        signIn,
        getSession,
        getCurrentAuthUser,
        getEmployeeAvatar,
        recordLoginHistory,
        getById,
        update,
        onAuthStateChange,
        resetListener: () => { authListener = null; }
    };
});

vi.mock('../../services/auth.service', () => ({
    authService: {
        signIn: mocks.signIn,
        signOut: vi.fn(async () => {}),
        getSession: mocks.getSession,
        getCachedAuthProfile: vi.fn(() => null),
        getCurrentAuthUser: mocks.getCurrentAuthUser,
        getEmployeeAvatar: mocks.getEmployeeAvatar,
        onAuthStateChange: mocks.onAuthStateChange
    }
}));

vi.mock('../../services/employees.service', () => ({
    employeesService: {
        getById: mocks.getById,
        update: mocks.update,
        recordLoginHistory: mocks.recordLoginHistory
    }
}));

vi.mock('../../services/local-logs.service', () => ({
    systemLogsService: { logSecurity: vi.fn(), cleanupOldLogs: vi.fn() }
}));

vi.mock('../../services/supabase.service', () => ({
    systemLogsService: { create: vi.fn(async () => {}) }
}));

vi.mock('../../hooks/useSessionManager', () => ({ useSessionManager: vi.fn() }));
vi.mock('../../hooks/useRealtime', () => ({ usePresence: vi.fn(() => new Set<string>()) }));
vi.mock('../../hooks/useTheme', () => ({
    useTheme: () => ({ theme: 'light', toggleTheme: vi.fn(), themePreference: 'system', setThemePreference: vi.fn() })
}));
vi.mock('../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, wasOffline: false }) }));
vi.mock('../../utils/geolocationHelper', () => ({ fetchLoginLocation: vi.fn(async () => 'Addis HQ') }));
vi.mock('../../utils/geofence', () => ({ evaluateGeofence: vi.fn(() => ({ isForeignAnomaly: false, isOffPremise: false })) }));
vi.mock('../../utils/deviceHelper', () => ({ getDeviceDetails: vi.fn(() => 'Chrome/macOS') }));

describe('CentralStore sign-in deduplication & deferred avatar loading', () => {
    let storeRef: ReturnType<typeof useStore>;

    function Probe() {
        storeRef = useStore();
        return null;
    }

    beforeEach(() => {
        vi.clearAllMocks();
        mocks.resetListener();
        vi.stubGlobal('navigator', { onLine: true });
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it('verifies employee once per sign-in and loads the profile photo after verification completes', async () => {
        mocks.getCurrentAuthUser.mockResolvedValue({
            id: 'ceo-1',
            employeeId: 'ceo-1',
            email: 'ceo@siifmart.com',
            name: 'Shukri Kamal',
            role: 'group_ceo',
            siteId: 'hq-1',
            scopeLevel: 'HQ'
        });

        let resolveAvatar!: (val: string | null) => void;
        mocks.getEmployeeAvatar.mockImplementation(
            () => new Promise<string | null>(resolve => { resolveAvatar = resolve; })
        );

        const queryClient = new QueryClient();
        render(
            <QueryClientProvider client={queryClient}>
                <StoreProvider>
                    <Probe />
                </StoreProvider>
            </QueryClientProvider>
        );

        await waitFor(() => expect(storeRef.loading).toBe(false));

        // Sign-in must resolve immediately once employee verification finishes, without waiting for avatar download
        let loginResult = false;
        await act(async () => {
            loginResult = await storeRef.login('ceo@siifmart.com', 'secret');
        });
        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, 20));
        });

        expect(loginResult).toBe(true);
        expect(mocks.getCurrentAuthUser).toHaveBeenCalledTimes(1);
        expect(mocks.getById).not.toHaveBeenCalled();
        expect(mocks.update).not.toHaveBeenCalled();
        expect(mocks.recordLoginHistory).toHaveBeenCalledWith(
            'ceo-1',
            'Addis HQ',
            'Chrome/macOS',
            expect.any(String)
        );
        expect(storeRef.user?.id).toBe('ceo-1');
        expect(storeRef.user?.avatar).toBe('');
        expect(mocks.getEmployeeAvatar).toHaveBeenCalledTimes(1);
        expect(mocks.getEmployeeAvatar).toHaveBeenCalledWith('ceo-1');

        // Resolving avatar asynchronously hydrates user.avatar post-verification
        await act(async () => {
            resolveAvatar('data:image/jpeg;base64,LARGE_CEO_AVATAR');
        });

        await waitFor(() => {
            expect(storeRef.user?.avatar).toBe('data:image/jpeg;base64,LARGE_CEO_AVATAR');
        });
    });
});
