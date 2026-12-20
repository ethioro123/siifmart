import { supabase } from '../lib/supabase';
export interface PreparedEmployeeAccess {
    employeeId: string; email: string; accountStatus: 'created' | 'prepared' | 'existing'; temporaryPassword?: string;
}
async function readServerError(error: unknown, data: unknown, fallback: string): Promise<string> {
    if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
        const message = (data as { error: string }).error.trim();
        if (message) return message;
    }
    if (error && typeof error === 'object' && 'context' in error) {
        const context = (error as { context?: unknown }).context;
        if (context && typeof context === 'object' && 'json' in context && typeof (context as Response).json === 'function') {
            try {
                const payload = await (context as Response).clone().json() as { error?: unknown; message?: unknown };
                if (typeof payload?.error === 'string' && payload.error.trim()) return payload.error.trim();
                if (typeof payload?.message === 'string' && payload.message.trim()) return payload.message.trim();
            } catch {
                // Fall back to safe generic message if body is not JSON.
            }
        }
    }
    return fallback;
}
export const employeeAccessService = {
    async prepare(employeeId: string, countryCode: string): Promise<PreparedEmployeeAccess> {
        const { data, error } = await supabase.functions.invoke('employee-access', { body: { action: 'prepare', employeeId, countryCode } });
        if (error || data?.error) throw new Error(await readServerError(error, data, 'Login access was not confirmed. Verify the employee account before retrying.'));
        if (data?.employeeId !== employeeId || !['created', 'prepared', 'existing'].includes(data?.accountStatus) ||
            typeof data?.email !== 'string' || (data.accountStatus !== 'existing' && typeof data.temporaryPassword !== 'string')) throw new Error('Invalid login access confirmation');
        return { employeeId, email: data.email, accountStatus: data.accountStatus, ...(data.accountStatus !== 'existing' ? { temporaryPassword: data.temporaryPassword } : {}) };
    },
    async complete(employeeId: string, countryCode: string): Promise<string> {
        const { data, error } = await supabase.functions.invoke('employee-access', { body: { action: 'complete', employeeId, countryCode } });
        if (error || data?.error) throw new Error(await readServerError(error, data, 'Handover was not saved. Try again.'));
        if (data?.employeeId !== employeeId || typeof data?.handedOverAt !== 'string' || !Number.isFinite(Date.parse(data.handedOverAt))) throw new Error('Handover was not saved. Try again.');
        return data.handedOverAt;
    }
};
