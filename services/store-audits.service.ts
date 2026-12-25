import { supabase } from '../lib/supabase';
import type { StoreOperationsAudit, StoreAuditType, StoreAuditStatus } from '../components/dashboard/types';
import { systemLogsService } from './system-logs.service';
import { logger } from '../utils/logger';

const STORE_AUDIT_COLUMNS = [
    'id',
    'country_code',
    'site_id',
    'site_name',
    'auditor_id',
    'auditor_name',
    'manager_on_duty_id',
    'manager_on_duty_name',
    'audit_type',
    'planogram_score',
    'planogram_notes',
    'shelf_hygiene_score',
    'halal_catalog_compliant',
    'cash_counted',
    'cash_expected',
    'cash_variance',
    'register_id',
    'findings',
    'corrective_actions',
    'status',
    'created_at',
    'updated_at',
].join(',');

interface StoreAuditRow {
    id: string;
    country_code: string | null;
    site_id: string;
    site_name: string | null;
    auditor_id: string;
    auditor_name: string;
    manager_on_duty_id: string | null;
    manager_on_duty_name: string | null;
    audit_type: string | null;
    planogram_score: number | string | null;
    planogram_notes: string | null;
    shelf_hygiene_score: number | string | null;
    halal_catalog_compliant: boolean | null;
    cash_counted: number | string | null;
    cash_expected: number | string | null;
    cash_variance: number | string | null;
    register_id: string | null;
    findings: string | null;
    corrective_actions: string | null;
    status: string | null;
    created_at: string;
    updated_at: string | null;
}

const mapDBToAudit = (row: StoreAuditRow): StoreOperationsAudit => ({
    id: row.id,
    country_code: (row.country_code || '').toUpperCase(),
    site_id: row.site_id,
    site_name: row.site_name || undefined,
    auditor_id: row.auditor_id,
    auditor_name: row.auditor_name,
    manager_on_duty_id: row.manager_on_duty_id || undefined,
    manager_on_duty_name: row.manager_on_duty_name || undefined,
    audit_type: (row.audit_type || 'unannounced_walkthrough') as StoreAuditType,
    planogram_score: Number(row.planogram_score ?? 100),
    planogram_notes: row.planogram_notes || undefined,
    shelf_hygiene_score: Number(row.shelf_hygiene_score ?? 100),
    halal_catalog_compliant: Boolean(row.halal_catalog_compliant ?? true),
    cash_counted: row.cash_counted !== null && row.cash_counted !== undefined ? Number(row.cash_counted) : undefined,
    cash_expected: row.cash_expected !== null && row.cash_expected !== undefined ? Number(row.cash_expected) : undefined,
    cash_variance: row.cash_variance !== null && row.cash_variance !== undefined ? Number(row.cash_variance) : undefined,
    register_id: row.register_id || undefined,
    findings: row.findings || undefined,
    corrective_actions: row.corrective_actions || undefined,
    status: (row.status || 'passed') as StoreAuditStatus,
    created_at: row.created_at,
    updated_at: row.updated_at || undefined,
});

export const storeAuditsService = {
    async fetchAudits(countryCode: string, limit = 25): Promise<StoreOperationsAudit[]> {
        const country = countryCode.trim().toUpperCase();
        if (!country) {
            throw new Error('Country code is required to fetch store audits.');
        }

        const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
        const { data, error } = await supabase
            .from('store_operations_audits')
            .select(STORE_AUDIT_COLUMNS)
            .eq('country_code', country)
            .order('created_at', { ascending: false })
            .limit(safeLimit);

        if (error) {
            logger.error('storeAuditsService', 'Failed to fetch store audits', { message: error.message, country });
            throw new Error(`Could not load store audits: ${error.message}`);
        }

        return ((data || []) as unknown as StoreAuditRow[]).map(mapDBToAudit);
    },

    async createAudit(auditData: Omit<StoreOperationsAudit, 'id' | 'created_at'>): Promise<StoreOperationsAudit> {
        const country = auditData.country_code.trim().toUpperCase();
        if (!country) {
            throw new Error('Country code is required to save a store audit.');
        }

        const payload = {
            id: typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `audit-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
            country_code: country,
            site_id: auditData.site_id,
            site_name: auditData.site_name ?? null,
            auditor_id: auditData.auditor_id,
            auditor_name: auditData.auditor_name,
            manager_on_duty_id: auditData.manager_on_duty_id ?? null,
            manager_on_duty_name: auditData.manager_on_duty_name ?? null,
            audit_type: auditData.audit_type,
            planogram_score: auditData.planogram_score,
            planogram_notes: auditData.planogram_notes ?? null,
            shelf_hygiene_score: auditData.shelf_hygiene_score,
            halal_catalog_compliant: auditData.halal_catalog_compliant,
            cash_counted: auditData.cash_counted ?? null,
            cash_expected: auditData.cash_expected ?? null,
            cash_variance: auditData.cash_variance ?? null,
            register_id: auditData.register_id ?? null,
            findings: auditData.findings ?? null,
            corrective_actions: auditData.corrective_actions ?? null,
            status: auditData.status,
            created_at: new Date().toISOString(),
        };

        const { data, error } = await supabase
            .from('store_operations_audits')
            .insert([payload])
            .select(STORE_AUDIT_COLUMNS)
            .single();

        if (error || !data) {
            logger.error('storeAuditsService', 'Failed to persist store audit', { message: error?.message, country });
            throw new Error(error?.message ? `Could not save store audit: ${error.message}` : 'Store audit was not saved by the server.');
        }

        const saved = mapDBToAudit(data as unknown as StoreAuditRow);

        try {
            await systemLogsService.create({
                user_name: saved.auditor_name,
                action: 'STORE_OPERATIONS_AUDIT_COMPLETED',
                module: 'Operations',
                details: JSON.stringify({
                    auditId: saved.id,
                    siteId: saved.site_id,
                    siteName: saved.site_name,
                    auditType: saved.audit_type,
                    planogramScore: saved.planogram_score,
                    cashVariance: saved.cash_variance,
                    status: saved.status,
                    managerOnDuty: saved.manager_on_duty_name,
                    countryCode: country,
                }),
            });
        } catch (logErr) {
            logger.warn('storeAuditsService', 'Failed to log audit action to system_logs', { error: String(logErr) });
        }

        return saved;
    },
};
