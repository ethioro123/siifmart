import { supabase } from '../lib/supabase';
import { getDeviceId } from '../utils/deviceIdentifier';
import { getCachedAuditLocation } from '../utils/geolocationHelper';
import { logger } from '../utils/logger';

export interface SystemLogPayload {
    user_name?: string;
    action: string;
    details?: string | Record<string, unknown>;
    module?: string;
    ip_address?: string;
    site_id?: string;
    country_code?: string;
    employee_id?: string;
    device_id?: string;
    gps_location?: string;
    entity_type?: string;
    entity_id?: string;
    performed_by?: string;
    metadata?: Record<string, unknown>;
}

interface RawSystemLogRow {
    id: string;
    created_at: string;
    user_name?: string | null;
    action: string;
    details?: string | null;
    module: string;
    ip_address?: string | null;
    site_id?: string | null;
    country_code?: string | null;
    employee_id?: string | null;
    device_id?: string | null;
    gps_location?: string | null;
}

export interface AuditHistoryScope {
    country: string;
    siteId?: string;
    page: number;
    pageSize: number;
    module: string;
    search: string;
}

export const systemLogsService = {
    /**
     * Creates an immutable audit trail entry in Supabase system_logs.
     * Complies with Zero-Trust Rule 5: captures employee ID, site ID, device ID, and GPS coordinates.
     */
    async create(log: SystemLogPayload) {
        const userName = (log.user_name && String(log.user_name).trim()) || 'System';
        const action = (log.action && String(log.action).trim()) || 'SYSTEM_EVENT';
        const module = (log.module && String(log.module).trim()) || 'General';
        const deviceId = log.device_id || getDeviceId();
        const siteId = log.site_id || null;
        const employeeId = log.employee_id || null;
        const countryCode = log.country_code || 'ET';

        // Resolve GPS coordinates (cached or fallback)
        let gpsLocation = log.gps_location;
        if (!gpsLocation) {
            try {
                gpsLocation = await getCachedAuditLocation();
            } catch {
                gpsLocation = 'GPS: Unavailable';
            }
        }

        // Format details: if string, wrap in audit envelope; if object, enrich with Rule 5 metadata
        let formattedDetails: string;
        let metadata: Record<string, unknown> = log.metadata || {};

        if (typeof log.details === 'object' && log.details !== null) {
            metadata = { ...metadata, ...log.details };
            formattedDetails = JSON.stringify({
                employeeId,
                siteId,
                deviceId,
                gpsLocation,
                countryCode,
                ...log.details,
            });
        } else {
            formattedDetails = JSON.stringify({
                employeeId,
                siteId,
                deviceId,
                gpsLocation,
                countryCode,
                message: log.details || '',
            });
        }

        // Verify active session for Zero-Trust remote logging
        let sessionUserId: string | null = null;
        try {
            const { data: sessionData } = await supabase.auth.getSession();
            sessionUserId = sessionData?.session?.user?.id || null;
        } catch {
            sessionUserId = null;
        }

        const effectiveActorId = sessionUserId || employeeId || null;

        const dbLog = {
            user_name: userName,
            action,
            details: formattedDetails,
            module,
            ip_address: log.ip_address || null,
            site_id: siteId,
            country_code: countryCode,
            employee_id: employeeId || effectiveActorId,
            device_id: deviceId,
            gps_location: gpsLocation,
            entity_type: log.entity_type || null,
            entity_id: log.entity_id || null,
            performed_by: effectiveActorId || log.performed_by || userName,
            metadata: {
                ...metadata,
                performed_by_display: log.performed_by || userName
            },
        };

        try {
            let { error } = await supabase
                .from('system_logs')
                .insert(dbLog);

            if (error) {
                // Check if error is due to missing columns in schema cache or restrictive module check constraint
                const isSchemaCacheError = error.message?.includes('schema cache') || error.message?.includes('column');
                const isModuleCheckError = error.message?.includes('system_logs_module_check') || error.message?.includes('check constraint');
                const isRlsError = error.code === '42501' || error.message?.includes('row-level security');

                if (isSchemaCacheError || isModuleCheckError) {
                    const fallbackLog = {
                        user_name: userName,
                        action,
                        details: formattedDetails,
                        module: isModuleCheckError ? 'General' : module,
                        ip_address: log.ip_address || null
                    };

                    let { error: fallbackError } = await supabase
                        .from('system_logs')
                        .insert(fallbackLog);

                    // If 'General' was also rejected by legacy module check, try 'POS'
                    if (fallbackError && (fallbackError.message?.includes('system_logs_module_check') || fallbackError.message?.includes('check constraint'))) {
                        const posFallback = await supabase
                            .from('system_logs')
                            .insert({ ...fallbackLog, module: 'POS' });
                        fallbackError = posFallback.error;
                    }

                    if (fallbackError && !(isRlsError && !sessionUserId)) {
                        logger.warn('systemLogsService', 'Non-blocking system_logs fallback warning:', { error: fallbackError.message });
                    }
                } else if (isRlsError && !sessionUserId) {
                    // Expected when user is not authenticated yet (e.g. login attempt, password reset).
                    // Suppress warning from cluttering console since local-logs service records it.
                } else {
                    logger.warn('systemLogsService', 'Non-blocking system_logs insert warning:', { error: error.message });
                }
            }
        } catch (insertErr) {
            logger.warn('systemLogsService', 'Non-blocking system_logs network failure:', { error: insertErr instanceof Error ? insertErr.message : String(insertErr) });
        }

        return {
            id: crypto.randomUUID(),
            created_at: new Date().toISOString(),
            user_name: dbLog.user_name,
            action: dbLog.action,
            details: dbLog.details,
            module: dbLog.module,
            ip_address: dbLog.ip_address,
            site_id: dbLog.site_id,
            country_code: dbLog.country_code,
            employee_id: dbLog.employee_id,
            device_id: dbLog.device_id,
            gps_location: dbLog.gps_location,
        };
    },

    async getHistoryPage(scope: AuditHistoryScope, signal?: AbortSignal) {
        const from = (scope.page - 1) * scope.pageSize;
        let query = supabase.from('system_logs')
            .select('id,created_at,user_name,action,module', { count: 'exact' })
            .eq('country_code', scope.country)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(from, from + scope.pageSize - 1);
        if (scope.siteId) query = query.eq('site_id', scope.siteId);
        if (scope.module !== 'all') query = query.ilike('module', scope.module);
        const search = scope.search.trim().slice(0, 100);
        if (search) {
            const pattern = '%' + search.replace(/[\\%_]/g, '\\$&') + '%';
            const quoted = '"' + pattern.replace(/[\\"]/g, '\\$&') + '"';
            query = query.or(`action.ilike.${quoted},user_name.ilike.${quoted}`);
        }
        const { data, count, error } = await (signal ? query.abortSignal(signal) : query);
        if (error) throw new Error(error.message);
        return { rows: data ?? [], total: count ?? 0 };
    },

    async getAll(module?: string, limit: number = 25, countryCode?: string) {
        try {
            // RULE 10: 25-record shelf limit
            let query = supabase
                .from('system_logs')
                .select('id,created_at,user_name,action,details,module,ip_address,site_id,country_code,employee_id,device_id,gps_location')
                .order('created_at', { ascending: false })
                .limit(limit);

            if (countryCode) query = query.eq('country_code', countryCode);
            if (module) {
                query = query.eq('module', module);
            }

            const { data, error } = await query;
            if (error) {
                return [];
            }

            return ((data || []) as RawSystemLogRow[]).map((l) => ({
                id: l.id,
                created_at: l.created_at,
                user_name: l.user_name || 'System',
                action: l.action,
                details: l.details || '',
                module: l.module,
                ip_address: l.ip_address || null,
                site_id: l.site_id || null,
                country_code: l.country_code || null,
                employee_id: l.employee_id || null,
                device_id: l.device_id || null,
                gps_location: l.gps_location || null,
            }));
        } catch {
            return [];
        }
    },
};
