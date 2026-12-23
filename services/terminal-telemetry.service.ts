import { supabase } from '../lib/supabase';
import { APP_VERSION } from '../lib/app-version';
import { logger } from '../utils/logger';
import {
    detectTerminalPlatform,
    getOrCreateTerminalKey,
    getTerminalDeviceLabel,
    POS_LOCAL_SCHEMA_VERSION,
    type ReleaseChannel,
    type TerminalPlatform,
    type TerminalStatus
} from '../utils/terminalIdentity';

export interface TerminalRecord {
    id: string;
    terminalKey: string;
    siteId: string;
    countryCode: 'ET' | 'KE';
    platform: TerminalPlatform;
    appVersion: string;
    schemaVersion: number;
    releaseChannel: ReleaseChannel;
    pendingSyncCount: number;
    failedSyncCount: number;
    lastSyncError: string | null;
    lastSyncedAt: string | null;
    lastHeartbeatAt: string;
    status: TerminalStatus;
    lastActorId: string | null;
    deviceLabel: string | null;
}

export interface ReleaseFeatureFlags {
    offlineQueueSync: boolean;
    safeUpdateBoundary: boolean;
    strictTerminalTelemetry: boolean;
}

export interface ReleasePolicyRecord {
    id: string;
    countryCode: 'ET' | 'KE';
    releaseChannel: ReleaseChannel;
    targetVersion: string;
    minSupportedVersion: string;
    rolloutPaused: boolean;
    pauseReason: string | null;
    maxSyncErrorRate: number;
    featureFlags: ReleaseFeatureFlags;
    updatedAt: string;
}

export interface HeartbeatResponse {
    terminal: TerminalRecord | null;
    policy: ReleasePolicyRecord | null;
}

export interface HeartbeatInput {
    siteId: string;
    pendingSyncCount: number;
    failedSyncCount: number;
    lastSyncError?: string | null;
    lastSyncedAt?: string | null;
}

interface RawTerminalRow {
    id: string;
    terminal_key: string;
    site_id: string;
    country_code: string;
    platform: TerminalPlatform;
    app_version: string;
    schema_version: number;
    release_channel: ReleaseChannel;
    pending_sync_count: number;
    failed_sync_count: number;
    last_sync_error: string | null;
    last_synced_at: string | null;
    last_heartbeat_at: string;
    status: TerminalStatus;
    last_actor_id: string | null;
    device_label: string | null;
}

interface RawReleasePolicyRow {
    id: string;
    country_code: string;
    release_channel: ReleaseChannel;
    target_version: string;
    min_supported_version: string;
    rollout_paused: boolean;
    pause_reason: string | null;
    max_sync_error_rate: number | string;
    feature_flags: Record<string, unknown> | null;
    updated_at: string;
}

const TERMINAL_SELECT_COLUMNS =
    'id, terminal_key, site_id, country_code, platform, app_version, schema_version, release_channel, pending_sync_count, failed_sync_count, last_sync_error, last_synced_at, last_heartbeat_at, status, last_actor_id, device_label';

const POLICY_SELECT_COLUMNS =
    'id, country_code, release_channel, target_version, min_supported_version, rollout_paused, pause_reason, max_sync_error_rate, feature_flags, updated_at';

function mapTerminalRow(row: RawTerminalRow): TerminalRecord {
    return {
        id: row.id,
        terminalKey: row.terminal_key,
        siteId: row.site_id,
        countryCode: row.country_code?.toUpperCase() === 'KE' ? 'KE' : 'ET',
        platform: row.platform,
        appVersion: row.app_version,
        schemaVersion: Number(row.schema_version) || POS_LOCAL_SCHEMA_VERSION,
        releaseChannel: row.release_channel,
        pendingSyncCount: Number(row.pending_sync_count) || 0,
        failedSyncCount: Number(row.failed_sync_count) || 0,
        lastSyncError: row.last_sync_error || null,
        lastSyncedAt: row.last_synced_at || null,
        lastHeartbeatAt: row.last_heartbeat_at,
        status: row.status,
        lastActorId: row.last_actor_id || null,
        deviceLabel: row.device_label || null
    };
}

function mapPolicyRow(row: RawReleasePolicyRow): ReleasePolicyRecord {
    const flags = row.feature_flags || {};
    return {
        id: row.id,
        countryCode: row.country_code?.toUpperCase() === 'KE' ? 'KE' : 'ET',
        releaseChannel: row.release_channel,
        targetVersion: row.target_version,
        minSupportedVersion: row.min_supported_version,
        rolloutPaused: Boolean(row.rollout_paused),
        pauseReason: row.pause_reason || null,
        maxSyncErrorRate: row.max_sync_error_rate == null ? 5 : Number(row.max_sync_error_rate),
        featureFlags: {
            offlineQueueSync: flags.offlineQueueSync !== false,
            safeUpdateBoundary: flags.safeUpdateBoundary !== false,
            strictTerminalTelemetry: flags.strictTerminalTelemetry !== false
        },
        updatedAt: row.updated_at
    };
}

export const terminalTelemetryService = {
    async reportHeartbeat(input: HeartbeatInput): Promise<HeartbeatResponse> {
        if (!input.siteId) {
            return { terminal: null, policy: null };
        }

        const { data, error } = await supabase.rpc('report_terminal_heartbeat', {
            p_terminal_key: getOrCreateTerminalKey(),
            p_site_id: input.siteId,
            p_platform: detectTerminalPlatform(),
            p_app_version: APP_VERSION,
            p_schema_version: POS_LOCAL_SCHEMA_VERSION,
            p_pending_sync_count: Math.max(0, input.pendingSyncCount),
            p_failed_sync_count: Math.max(0, input.failedSyncCount),
            p_last_sync_error: input.lastSyncError || null,
            p_last_synced_at: input.lastSyncedAt || null,
            p_device_label: getTerminalDeviceLabel()
        });

        if (error) {
            logger.warn('terminalTelemetryService', 'Terminal heartbeat skipped or failed', {
                code: error.code,
                message: error.message
            });
            return { terminal: null, policy: null };
        }

        const payload = data as { terminal?: RawTerminalRow | null; policy?: RawReleasePolicyRow | null } | null;
        return {
            terminal: payload?.terminal ? mapTerminalRow(payload.terminal) : null,
            policy: payload?.policy ? mapPolicyRow(payload.policy) : null
        };
    },

    async fetchTerminals(options: {
        countryCode: 'ET' | 'KE';
        siteId?: string;
        limit?: number;
        offset?: number;
    }): Promise<TerminalRecord[]> {
        const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);
        const offset = Math.max(options.offset ?? 0, 0);

        let query = supabase
            .from('app_terminals')
            .select(TERMINAL_SELECT_COLUMNS)
            .eq('country_code', options.countryCode)
            .order('last_heartbeat_at', { ascending: false })
            .range(offset, offset + limit - 1);

        if (options.siteId) {
            query = query.eq('site_id', options.siteId);
        }

        const { data, error } = await query;
        if (error) throw error;
        return ((data || []) as unknown as RawTerminalRow[]).map(mapTerminalRow);
    },

    async fetchReleasePolicies(countryCode: 'ET' | 'KE'): Promise<ReleasePolicyRecord[]> {
        const { data, error } = await supabase
            .from('app_release_policies')
            .select(POLICY_SELECT_COLUMNS)
            .eq('country_code', countryCode)
            .order('release_channel', { ascending: true });

        if (error) throw error;
        return ((data || []) as unknown as RawReleasePolicyRow[]).map(mapPolicyRow);
    },

    async updateReleasePolicy(input: {
        countryCode: 'ET' | 'KE';
        releaseChannel: ReleaseChannel;
        targetVersion: string;
        minSupportedVersion: string;
        rolloutPaused: boolean;
        pauseReason?: string | null;
        maxSyncErrorRate: number;
        featureFlags: ReleaseFeatureFlags;
    }): Promise<ReleasePolicyRecord> {
        const { data, error } = await supabase.rpc('update_release_policy', {
            p_country_code: input.countryCode,
            p_release_channel: input.releaseChannel,
            p_target_version: input.targetVersion.trim(),
            p_min_supported_version: input.minSupportedVersion.trim(),
            p_rollout_paused: input.rolloutPaused,
            p_pause_reason: input.pauseReason?.trim() || null,
            p_max_sync_error_rate: input.maxSyncErrorRate,
            p_feature_flags: input.featureFlags
        });
        if (error) throw error;
        return mapPolicyRow(data as RawReleasePolicyRow);
    },

    async updateTerminalControl(
        terminalId: string,
        patch: { status?: TerminalStatus; releaseChannel?: ReleaseChannel }
    ): Promise<TerminalRecord> {
        const { data, error } = await supabase.rpc('set_terminal_status_and_channel', {
            p_terminal_id: terminalId,
            p_status: patch.status || null,
            p_release_channel: patch.releaseChannel || null
        });
        if (error) throw error;
        return mapTerminalRow(data as RawTerminalRow);
    }
};
