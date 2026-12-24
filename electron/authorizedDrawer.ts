import { openCashDrawer } from './printer';

export async function openAuthorizedCashDrawer(id: unknown, type: unknown, token: unknown) {
    const denied = { success: false, error: 'Drawer authorization was not confirmed' };
    const projectUrl = import.meta.env.VITE_SUPABASE_URL;
    const publicKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!projectUrl || !publicKey || typeof token !== 'string' || !token ||
        typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
        (type !== 'cash_sale' && type !== 'no_sale_drawer_kick')) return denied;

    try {
        const endpoint = new URL('/rest/v1/rpc/consume_pos_drawer_or_void', projectUrl);
        if (endpoint.protocol !== 'https:') return denied;
        const response = await fetch(endpoint, {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(10_000),
            headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_id: id, p_type: type })
        });
        if (!response.ok || await response.json() !== true) return denied;
        return await openCashDrawer();
    } catch {
        return denied;
    }
}
