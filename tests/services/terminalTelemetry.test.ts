import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpcMock, fromMock, selectMock, eqMock, orderMock, rangeMock } = vi.hoisted(() => ({
    rpcMock: vi.fn(),
    fromMock: vi.fn(),
    selectMock: vi.fn(),
    eqMock: vi.fn(),
    orderMock: vi.fn(),
    rangeMock: vi.fn()
}));

vi.mock('../../lib/supabase', () => ({
    supabase: {
        rpc: rpcMock,
        from: fromMock
    }
}));

import { terminalTelemetryService } from '../../services/terminal-telemetry.service';
import { resetTerminalIdentityForTests } from '../../utils/terminalIdentity';

describe('terminalTelemetryService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        resetTerminalIdentityForTests();

        rangeMock.mockResolvedValue({ data: [], error: null });
        orderMock.mockImplementation(() => ({ range: rangeMock }));
        eqMock.mockImplementation(() => ({
            order: orderMock,
            eq: eqMock
        }));
        selectMock.mockImplementation(() => ({ eq: eqMock }));
        fromMock.mockImplementation(() => ({ select: selectMock }));
    });

    it('maps heartbeat response terminal and policy cleanly', async () => {
        rpcMock.mockResolvedValueOnce({
            data: {
                terminal: {
                    id: '11111111-1111-1111-1111-111111111111',
                    terminal_key: 'term-abc',
                    site_id: '22222222-2222-2222-2222-222222222222',
                    country_code: 'KE',
                    platform: 'android',
                    app_version: '3.6.2',
                    schema_version: 4,
                    release_channel: 'pilot',
                    pending_sync_count: 1,
                    failed_sync_count: 0,
                    last_sync_error: null,
                    last_synced_at: null,
                    last_heartbeat_at: '2026-11-13T10:00:00Z',
                    status: 'active',
                    last_actor_id: '33333333-3333-3333-3333-333333333333',
                    device_label: 'Android Handheld / POS'
                },
                policy: {
                    id: '44444444-4444-4444-4444-444444444444',
                    country_code: 'KE',
                    release_channel: 'pilot',
                    target_version: '3.6.2',
                    min_supported_version: '3.6.0',
                    rollout_paused: false,
                    pause_reason: null,
                    max_sync_error_rate: '10.00',
                    feature_flags: { offlineQueueSync: true, safeUpdateBoundary: true, strictTerminalTelemetry: true },
                    updated_at: '2026-11-13T09:00:00Z'
                }
            },
            error: null
        });

        const res = await terminalTelemetryService.reportHeartbeat({
            siteId: '22222222-2222-2222-2222-222222222222',
            pendingSyncCount: 1,
            failedSyncCount: 0
        });

        expect(rpcMock).toHaveBeenCalledWith(
            'report_terminal_heartbeat',
            expect.objectContaining({
                p_site_id: '22222222-2222-2222-2222-222222222222',
                p_pending_sync_count: 1,
                p_failed_sync_count: 0
            })
        );
        expect(res.terminal?.countryCode).toBe('KE');
        expect(res.terminal?.releaseChannel).toBe('pilot');
        expect(res.policy?.minSupportedVersion).toBe('3.6.0');
        expect(res.policy?.maxSyncErrorRate).toBe(10);
    });

    it('uses explicit projections and bounded pagination when fetching terminals', async () => {
        await terminalTelemetryService.fetchTerminals({
            countryCode: 'ET',
            limit: 25,
            offset: 25
        });

        expect(fromMock).toHaveBeenCalledWith('app_terminals');
        expect(selectMock).toHaveBeenCalledWith(expect.stringContaining('terminal_key'));
        expect(selectMock.mock.calls[0][0]).not.toContain('*');
        expect(eqMock).toHaveBeenCalledWith('country_code', 'ET');
        expect(rangeMock).toHaveBeenCalledWith(25, 49);
    });
});
