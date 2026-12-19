import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { authService, type UserProfile } from '../../services/auth.service';
const { from, select, eq, maybeSingle, signOut } = vi.hoisted(() => {
    const maybeSingle = vi.fn();
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    return {
        from: vi.fn(() => ({ select })),
        select,
        eq,
        maybeSingle,
        signOut: vi.fn(async () => ({ error: null }))
    };
});
vi.mock('../../lib/supabase', () => ({ supabase: { from, auth: { signOut } } }));
vi.mock('../../services/local-logs.service', () => ({ systemLogsService: { logSecurity: vi.fn() } }));
const current: User = { id: 'worker-b', email: 'worker-b@example.invalid', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' };
const cached: UserProfile = { id: 'worker-a', employeeId: 'worker-a', email: 'worker-a@example.invalid', name: 'Previous worker', role: 'group_ceo' };
beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => JSON.stringify(cached)), setItem: vi.fn(), removeItem: vi.fn() });
    vi.spyOn(authService, 'getCurrentUser').mockResolvedValue(current);
    vi.clearAllMocks();
    maybeSingle.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('does not return another worker from cache after an online profile failure', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: new Error('Profile unavailable') });
    expect(await authService.getCurrentAuthUser()).toBeNull();
});
it('does not restore any cached identity without a current offline session', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    vi.mocked(authService.getCurrentUser).mockResolvedValue(null);
    expect(await authService.getCurrentAuthUser()).toBeNull();
});
it('rejects another worker cache offline instead of falling back after a failed lookup', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    maybeSingle.mockRejectedValue(new Error('Offline'));
    expect(await authService.getCurrentAuthUser()).toBeNull();
});
it('retains offline access only for the matching session identity', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    vi.mocked(authService.getCurrentUser).mockResolvedValue({ ...current, id: cached.id });
    expect(await authService.getCurrentAuthUser()).toEqual(cached);
    expect(from).not.toHaveBeenCalled();
});
it('rejects a database profile belonging to a different auth identity', async () => {
    maybeSingle.mockResolvedValue({ data: { id: 'worker-a', name: 'Previous worker', role: 'group_ceo', status: 'Active' }, error: null });
    expect(await authService.getCurrentAuthUser()).toBeNull();
});
it('loads and caches a verified active employee matching the current session without blocking on avatar', async () => {
    maybeSingle.mockResolvedValue({
        data: { id: current.id, name: 'Current worker', role: 'group_ceo', status: 'Active', site_id: 'hq', scope_level: 'HQ' },
        error: null
    });

    const profile = await authService.getCurrentAuthUser();
    expect(profile).toMatchObject({ id: current.id, employeeId: current.id, role: 'group_ceo', siteId: 'hq', scopeLevel: 'HQ' });
    expect(profile?.avatar_url).toBeUndefined();
    expect(from).toHaveBeenCalledWith('employees');
    expect(select).toHaveBeenCalledWith('id,name,role,status,site_id,job_title,code,region_code,scope_level');
    expect(eq).toHaveBeenCalledWith('id', current.id);
});
it('loads employee avatar separately after employee verification', async () => {
    maybeSingle.mockResolvedValue({ data: { avatar: 'data:image/jpeg;base64,CEO_PHOTO' }, error: null });
    expect(await authService.getEmployeeAvatar(current.id)).toBe('data:image/jpeg;base64,CEO_PHOTO');
    expect(from).toHaveBeenCalledWith('employees');
    expect(select).toHaveBeenCalledWith('avatar');
    expect(eq).toHaveBeenCalledWith('id', current.id);
});
it('signs out a session whose employee record is inactive', async () => {
    maybeSingle.mockResolvedValue({ data: { id: current.id, name: 'Current worker', role: 'group_ceo', status: 'Inactive' }, error: null });
    expect(await authService.getCurrentAuthUser()).toBeNull();
    expect(signOut).toHaveBeenCalledOnce();
});
