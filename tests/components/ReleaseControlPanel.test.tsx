// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ReleaseControlPanel } from '../../components/settings/ReleaseControlPanel';

const { updatePolicyMock, updateTerminalMock, showToastMock } = vi.hoisted(() => ({
    updatePolicyMock: vi.fn(),
    updateTerminalMock: vi.fn(),
    showToastMock: vi.fn()
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        effectiveCountry: 'KE',
        sites: [
            { id: 'site-ke-1', name: 'Nairobi Central', country: 'KE', type: 'Store', status: 'Active' },
            { id: 'site-et-1', name: 'Bole Store', country: 'ET', type: 'Store', status: 'Active' }
        ]
    })
}));

vi.mock('../../contexts/CentralStore', () => ({
    useStore: () => ({
        showToast: showToastMock
    })
}));

vi.mock('../../hooks/useReleaseControl', () => ({
    RELEASE_CONTROL_PAGE_SIZE: 25,
    useReleaseControl: () => ({
        policies: [
            {
                id: 'pol-ke-stable',
                countryCode: 'KE',
                releaseChannel: 'stable',
                targetVersion: '3.6.2',
                minSupportedVersion: '3.6.0',
                rolloutPaused: false,
                pauseReason: null,
                maxSyncErrorRate: 5,
                featureFlags: {
                    offlineQueueSync: true,
                    safeUpdateBoundary: true,
                    strictTerminalTelemetry: true
                },
                updatedAt: '2026-11-13T10:00:00Z'
            }
        ],
        terminals: [
            {
                id: 'term-uuid-1',
                terminalKey: 'term-nrb-pos-01',
                siteId: 'site-ke-1',
                countryCode: 'KE',
                platform: 'android',
                appVersion: '3.5.9',
                schemaVersion: 4,
                releaseChannel: 'stable',
                pendingSyncCount: 2,
                failedSyncCount: 1,
                lastSyncError: 'Price drift variance on offline sale: mismatch',
                lastSyncedAt: '2026-11-13T09:50:00Z',
                lastHeartbeatAt: new Date().toISOString(),
                status: 'active',
                lastActorId: null,
                deviceLabel: 'Android Handheld / POS'
            }
        ],
        isLoadingPolicies: false,
        isLoadingTerminals: false,
        policiesError: null,
        terminalsError: null,
        refetchAll: vi.fn(),
        updatePolicy: updatePolicyMock,
        isUpdatingPolicy: false,
        updateTerminal: updateTerminalMock,
        isUpdatingTerminal: false
    })
}));

describe('ReleaseControlPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        updatePolicyMock.mockResolvedValue({});
        updateTerminalMock.mockResolvedValue({});
    });

    afterEach(() => {
        cleanup();
    });

    it('surfaces stop-condition breach, incompatible version, pending queue, and allows policy pause + revocation', () => {
        render(<ReleaseControlPanel />);

        expect(screen.getByText('Release & Terminal Control (KE)')).toBeTruthy();
        expect(screen.getByText(/Exceeds 5% stop threshold/i)).toBeTruthy();
        expect(screen.getByText('term-nrb-pos-01')).toBeTruthy();
        expect(screen.getByText('Min v3.6.0')).toBeTruthy();
        expect(screen.getByText('Price drift variance on offline sale: mismatch')).toBeTruthy();

        const siteFilter = screen.getByLabelText('Filter terminals by site') as HTMLSelectElement;
        const siteOptions = Array.from(siteFilter.options).map(o => o.textContent);
        expect(siteOptions).toContain('Nairobi Central');
        expect(siteOptions).not.toContain('Bole Store');

        const statusSelect = screen.getByLabelText('Status for term-nrb-pos-01');
        fireEvent.change(statusSelect, { target: { value: 'revoked' } });
        expect(updateTerminalMock).toHaveBeenCalledWith({
            terminalId: 'term-uuid-1',
            status: 'revoked'
        });

        const pauseToggle = screen.getByRole('button', { name: /Rollout Active/i });
        fireEvent.click(pauseToggle);
        fireEvent.click(screen.getByRole('button', { name: /Save stable policy/i }));
        expect(updatePolicyMock).toHaveBeenCalledWith(
            expect.objectContaining({
                releaseChannel: 'stable',
                rolloutPaused: true
            })
        );
    });
});
