// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DesktopUpdateBanner } from '../../components/DesktopUpdateBanner';
import {
    acquireTransactionLock,
    releaseTransactionLock,
    resetUpdateSafetyForTests,
} from '../../utils/updateSafety';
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
        setTerminalServerSnapshot(null, null);
        applyUpdate.mockReset();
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
        expect(applyUpdate).toHaveBeenCalledTimes(1);
    });

    it('defers restart during an active transaction and applies once safe', async () => {
        acquireTransactionLock('pos:checkout', 'Active POS checkout in progress');
        render(<DesktopUpdateBanner />);

        expect(await screen.findByText(/Active POS checkout in progress/i)).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Restart to apply/i })).toBeNull();

        const queueBtn = screen.getByRole('button', { name: /Apply when done/i });
        fireEvent.click(queueBtn);
        expect(screen.getByRole('button', { name: /Will update when safe/i })).toBeTruthy();
        expect(applyUpdate).not.toHaveBeenCalled();

        act(() => {
            releaseTransactionLock('pos:checkout');
        });
        expect(applyUpdate).toHaveBeenCalledTimes(1);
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
});
