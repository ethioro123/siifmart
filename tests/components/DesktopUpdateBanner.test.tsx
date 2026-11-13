// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DesktopUpdateBanner } from '../../components/DesktopUpdateBanner';
import {
    acquireTransactionLock,
    releaseTransactionLock,
    resetUpdateSafetyForTests,
} from '../../utils/updateSafety';
import type { TerminalRecord, ReleasePolicyRecord } from '../../services/terminal-telemetry.service';
const activation = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock('../../services/release-activation.service', () => ({ authorizeReleaseActivation: activation.authorize }));
vi.mock('../../hooks/useUpdateQueueGuard', () => ({ useUpdateQueueGuard: () => {} }));
import { setTerminalServerSnapshot } from '../../utils/terminalTelemetryState';

vi.mock('../../contexts/LanguageContext', () => ({
    useLanguage: () => ({
        t: (key: string) => {
            const labels: Record<string, string> = {
                'common.updateReady': 'Update ready',
                'common.updateRestartToApply': 'Restart to apply',
                'common.updateApplyWhenIdle': 'Apply when done',
                'common.updateQueuedForIdle': 'Will update when safe',
                'common.updatePausedActiveWork': 'Waiting for active work & sync to finish',
                'common.updateDismiss': 'Dismiss update notification',
            };
            return labels[key] || key;
        },
    }),
}));

describe('DesktopUpdateBanner', () => {
    const applyUpdate = vi.fn();

    beforeEach(() => {
        resetUpdateSafetyForTests();
        activation.authorize.mockResolvedValue(true);
        setTerminalServerSnapshot({ id: 'terminal', siteId: 'site', countryCode: 'ET', releaseChannel: 'stable', status: 'active', pendingSyncCount: 0, failedSyncCount: 0 } as TerminalRecord, { countryCode: 'ET', releaseChannel: 'stable', targetVersion: '3.6.3', rolloutPaused: false } as ReleasePolicyRecord);
        applyUpdate.mockReset();
        applyUpdate.mockResolvedValue({ applied: true });
        (window as unknown as Record<string, unknown>).electronAPI = {
            getUpdateStatus: vi.fn().mockResolvedValue({
                status: 'downloaded',
                currentVersion: '3.6.2',
                availableVersion: '3.6.3',
            }),
            onUpdateStatus: vi.fn().mockReturnValue(() => {}),
            applyUpdate,
        };
    });

    afterEach(() => {
        cleanup();
        delete (window as unknown as Record<string, unknown>).electronAPI;
    });

    it('permits immediate restart when no transactions are active', async () => {
        render(<DesktopUpdateBanner />);
        const restartBtn = await screen.findByRole('button', { name: /Restart to apply/i });
        fireEvent.click(restartBtn);
        await waitFor(() => expect(applyUpdate).toHaveBeenCalledTimes(1));
    });

    it('defers restart during an active transaction and applies once safe', async () => {
        acquireTransactionLock('pos:checkout', 'Active POS checkout in progress');
        render(<DesktopUpdateBanner />);

        expect(await screen.findByText(/Waiting for active work/i)).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Restart to apply/i })).toBeNull();

        const queueBtn = screen.getByRole('button', { name: /Apply when done/i });
        fireEvent.click(queueBtn);
        expect(screen.getByRole('button', { name: /Will update when safe/i })).toBeTruthy();
        expect(applyUpdate).not.toHaveBeenCalled();

        act(() => {
            releaseTransactionLock('pos:checkout');
        });
        await waitFor(() => expect(applyUpdate).toHaveBeenCalledTimes(1));
    });

    it('hides update prompt when release channel rollout is paused', async () => {
        setTerminalServerSnapshot(null, {
            id: 'pol-1',
            countryCode: 'ET',
            releaseChannel: 'stable',
            targetVersion: '3.6.3',
            minSupportedVersion: '3.6.0',
            rolloutPaused: true,
            pauseReason: 'Auto-paused due to sync error rate',
            maxSyncErrorRate: 5,
            featureFlags: {
                offlineQueueSync: true,
                safeUpdateBoundary: true,
                strictTerminalTelemetry: true
            },
            updatedAt: '2026-11-13T10:00:00Z'
        });

        render(<DesktopUpdateBanner />);
        await act(async () => {
            await Promise.resolve();
        });
        expect(screen.queryByRole('button', { name: /Restart to apply/i })).toBeNull();
    });
    it('does not restart after a fresh server denial and permits retry', async () => {
        activation.authorize.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        render(<DesktopUpdateBanner />);
        fireEvent.click(await screen.findByRole('button', { name: /Restart to apply/i }));
        await screen.findByRole('alert');
        expect(applyUpdate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: /Restart to apply/i }));
        await waitFor(() => expect(applyUpdate).toHaveBeenCalledTimes(1));
    });
    it('rechecks active work after waiting for authorization', async () => {
        let resolve!: (value: boolean) => void;
        activation.authorize.mockReturnValueOnce(new Promise<boolean>(done => { resolve = done; }));
        render(<DesktopUpdateBanner />);
        fireEvent.click(await screen.findByRole('button', { name: /Restart to apply/i }));
        act(() => acquireTransactionLock('late-sale', 'Checkout started'));
        await act(async () => resolve(true));
        expect(applyUpdate).not.toHaveBeenCalled();
    });

});
