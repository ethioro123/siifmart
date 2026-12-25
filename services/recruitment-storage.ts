import type { JobRequisition, JobCandidate } from '../types/hr-advanced';

const LEGACY_STORAGE_REQS = 'siifmart_job_reqs_backup';
const LEGACY_STORAGE_CANDS = 'siifmart_candidates_backup';

// Security cleanup: purge legacy unencrypted candidate/requisition PII from localStorage.
if (typeof localStorage !== 'undefined') {
    try {
        localStorage.removeItem(LEGACY_STORAGE_REQS);
        localStorage.removeItem(LEGACY_STORAGE_CANDS);
    } catch {
        // Storage may be unavailable
    }
}

// Transient in-memory cache only (never persisted to disk/localStorage)
let inMemoryReqs: JobRequisition[] = [];
let inMemoryCands: JobCandidate[] = [];

export const getLocalReqs = (): JobRequisition[] => inMemoryReqs;

export const saveLocalReqs = (records: JobRequisition[]): void => {
    const map = new Map<string, JobRequisition>();
    for (const r of inMemoryReqs) map.set(r.id, r);
    for (const r of records) map.set(r.id, r);
    inMemoryReqs = Array.from(map.values());
};

export const getLocalCands = (): JobCandidate[] => inMemoryCands;

export const saveLocalCands = (records: JobCandidate[]): void => {
    const map = new Map<string, JobCandidate>();
    for (const c of inMemoryCands) map.set(c.id, c);
    for (const c of records) map.set(c.id, c);
    inMemoryCands = Array.from(map.values());
};

type DbRow = Record<string, unknown>;

const asString = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const asOptionalString = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

export const mapDBToReq = (row: DbRow): JobRequisition => ({
    id: asString(row.id),
    country_code: (asString(row.country_code) || 'ET').toUpperCase(),
    site_id: asString(row.site_id),
    title: asString(row.title),
    department: asString(row.department),
    role: asString(row.role) as JobRequisition['role'],
    headcount: Number(row.headcount) || 1,
    target_salary: Number(row.target_salary) || 0,
    status: row.status as JobRequisition['status'],
    justification: asString(row.justification),
    requested_by: asString(row.requested_by),
    requested_by_role: asString(row.requested_by_role),
    approved_by: asOptionalString(row.approved_by),
    approved_at: asOptionalString(row.approved_at),
    created_at: asString(row.created_at),
    updated_at: asString(row.updated_at)
});

export const mapDBToCand = (row: DbRow): JobCandidate => ({
    created_by_id: asOptionalString(row.created_by_id),
    hr_approved_by_id: asOptionalString(row.hr_approved_by_id),
    finance_approved_by_id: asOptionalString(row.finance_approved_by_id),
    hiring_manager_approved_by_id: asOptionalString(row.hiring_manager_approved_by_id),
    cmd_approved_by_id: asOptionalString(row.cmd_approved_by_id),
    id: asString(row.id),
    requisition_id: asOptionalString(row.requisition_id),
    country_code: (asString(row.country_code) || 'ET').toUpperCase(),
    site_id: asOptionalString(row.site_id),
    role: asOptionalString(row.role) as JobCandidate['role'],
    name: asString(row.name),
    email: asString(row.email),
    phone: asString(row.phone),
    stage: row.stage as JobCandidate['stage'],
    interview_score: Number(row.interview_score) || 0,
    technical_score: Number(row.technical_score) || 0,
    culture_fit_score: Number(row.culture_fit_score) || 0,
    interviewer_notes: asOptionalString(row.interviewer_notes),
    offered_salary: row.offered_salary ? Number(row.offered_salary) : undefined,
    resume_url: asOptionalString(row.resume_url),
    hr_approved_by: asOptionalString(row.hr_approved_by),
    hr_approved_at: asOptionalString(row.hr_approved_at),
    hr_notes: asOptionalString(row.hr_notes),
    finance_approved_by: asOptionalString(row.finance_approved_by),
    finance_approved_at: asOptionalString(row.finance_approved_at),
    finance_notes: asOptionalString(row.finance_notes),
    hiring_manager_approved_by: asOptionalString(row.hiring_manager_approved_by),
    hiring_manager_approved_at: asOptionalString(row.hiring_manager_approved_at),
    hiring_manager_notes: asOptionalString(row.hiring_manager_notes),
    is_salary_exception: Boolean(row.is_salary_exception),
    is_quota_exception: Boolean(row.is_quota_exception),
    cmd_approved_by: asOptionalString(row.cmd_approved_by),
    cmd_approved_at: asOptionalString(row.cmd_approved_at),
    cmd_notes: asOptionalString(row.cmd_notes),
    group_approved_by: asOptionalString(row.group_approved_by),
    group_approved_at: asOptionalString(row.group_approved_at),
    group_notes: asOptionalString(row.group_notes),
    hired_employee_id: asOptionalString(row.hired_employee_id),
    created_at: asString(row.created_at),
    updated_at: asString(row.updated_at)
});
