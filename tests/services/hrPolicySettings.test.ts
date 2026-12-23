import { beforeEach, expect, it, vi } from 'vitest';
import { readHRPolicy, readCountryLeaveAllowances, readAccessReviewThreshold, saveHRPolicy } from '../../services/hrPolicySettings';
const db = vi.hoisted(() => ({
    from: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), single: vi.fn(), rpc: vi.fn(),
}));
vi.mock('../../lib/supabase', () => ({ supabase: db }));
const policy = {
    country_code: 'ET', annual_leave_days: 16, sick_leave_days: 30, maternity_leave_days: 120,
    paternity_leave_days: 3, carry_over_max_days: 5, standard_work_hours_per_day: 8, late_grace_period_mins: 15,
    overtime_multiplier: 1.25, geofence_radius_meters: 200, dormant_account_threshold_days: 30,
    two_tier_leave_approval_required: true, require_finance_approval_for_salary: true,
    require_dept_approval_for_transfers: true, require_compliance_approval_for_identity: true,
    updated_at: '2026-12-01T00:00:00Z'
};
beforeEach(() => vi.clearAllMocks());
it('rejects wrong-country and invalid input before writing', async () => {
    await expect(saveHRPolicy('KE', policy, 'Editor')).rejects.toThrow();
    await expect(saveHRPolicy('ET', { ...policy, sick_leave_days: -1 }, 'Editor')).rejects.toThrow();
    expect(db.update).not.toHaveBeenCalled();
});
it('requires a matching policy and a confirmed update', async () => {
    db.single.mockResolvedValueOnce({ data: null, error: { message: 'denied' } })
        .mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: policy });
    await expect(readHRPolicy('ET')).rejects.toThrow();
    await expect(saveHRPolicy('ET', policy, 'Editor')).rejects.toThrow();
    expect(await saveHRPolicy('ET', policy, 'Editor')).toEqual(policy);
    expect(db.eq).toHaveBeenCalledWith('country_code', 'ET');
    expect(db.eq).toHaveBeenCalledWith('updated_at', policy.updated_at);
    expect(db.update.mock.calls[0][0]).not.toHaveProperty('maternity_leave_days');
});

it('reads a confirmed public allowance reference for the selected country only', async () => {
    const kenya = { countryCode: 'KE', annualLeaveDays: 21, sickLeaveDays: 30, maxCarryOverDays: 14 };
    db.rpc.mockResolvedValue({ data: kenya, error: null });
    await expect(readCountryLeaveAllowances('KE')).resolves.toEqual(kenya);
    expect(db.rpc).toHaveBeenCalledWith('read_country_leave_allowances', { p_country: 'KE' });
    await expect(readCountryLeaveAllowances('ET')).rejects.toThrow('wrong country');
});

it('honors a saved zero-day access review threshold and rejects unavailable settings', async () => {
    db.rpc.mockResolvedValueOnce({ data: 0, error: null }).mockResolvedValueOnce({ data: null, error: null });
    await expect(readAccessReviewThreshold('ET')).resolves.toBe(0);
    expect(db.rpc).toHaveBeenCalledWith('read_access_review_threshold', { p_country: 'ET' });
    await expect(readAccessReviewThreshold('ET')).rejects.toThrow();
});
