import { z } from 'zod';
import { supabase } from '../lib/supabase';
import type { HRCountryPolicy } from '../types/hr-advanced';

const days = z.number().int().nonnegative();
const editable = z.object({
    annual_leave_days: days, sick_leave_days: days, carry_over_max_days: days,
    standard_work_hours_per_day: z.number().positive().max(24),
    late_grace_period_mins: days, geofence_radius_meters: days, dormant_account_threshold_days: days,
    two_tier_leave_approval_required: z.boolean(),
    require_finance_approval_for_salary: z.boolean(),
    require_dept_approval_for_transfers: z.boolean(),
    require_compliance_approval_for_identity: z.boolean(),
});
const columns = 'country_code,annual_leave_days,sick_leave_days,maternity_leave_days,paternity_leave_days,carry_over_max_days,standard_work_hours_per_day,late_grace_period_mins,overtime_multiplier,geofence_radius_meters,dormant_account_threshold_days,two_tier_leave_approval_required,require_finance_approval_for_salary,require_dept_approval_for_transfers,require_compliance_approval_for_identity,updated_at';

export async function readHRPolicy(country: string): Promise<HRCountryPolicy> {
    const { data, error } = await supabase.from('hr_country_policies').select(columns).eq('country_code', country).single();
    if (error || !data || data.country_code !== country) throw new Error('Could not load the workforce policy.');
    return data;
}

export async function saveHRPolicy(country: string, policy: HRCountryPolicy, editor: string): Promise<HRCountryPolicy> {
    if (country !== policy.country_code || !policy.updated_at) throw new Error('Reload the workforce policy before saving.');
    const changes = editable.safeParse(policy);
    if (!changes.success) throw new Error('Use nonnegative whole days, minutes and metres, and work hours above zero up to 24.');
    const { data, error } = await supabase.from('hr_country_policies')
        .update({ ...changes.data, updated_at: new Date().toISOString(), updated_by: editor })
        .eq('country_code', country).eq('updated_at', policy.updated_at).select(columns).single();
    if (error || !data || data.country_code !== country) throw new Error('Could not confirm the workforce policy update. Reload and check the current values.');
    return data;
}

const allowanceSchema = z.object({
    countryCode: z.string(),
    annualLeaveDays: days,
    sickLeaveDays: days,
    maxCarryOverDays: days,
});

export async function readCountryLeaveAllowances(country: string) {
    const { data, error } = await supabase.rpc('read_country_leave_allowances', { p_country: country });
    if (error) throw new Error(error.message);
    const allowances = allowanceSchema.parse(data);
    if (allowances.countryCode !== country) throw new Error('Leave allowances have the wrong country.');
    return allowances;
}

export async function readAccessReviewThreshold(country: string) {
    const { data, error } = await supabase.rpc('read_access_review_threshold', { p_country: country });
    if (error) throw new Error(error.message);
    return days.parse(data);
}
