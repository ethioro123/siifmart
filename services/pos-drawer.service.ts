import { supabase } from '../lib/supabase';

const cashReceiptsAwaitingDrawer = new Set<string>();

export async function openAuthorizedDrawer(id: string, type: 'cash_sale' | 'no_sale_drawer_kick'): Promise<boolean> {
    if (typeof window === 'undefined' || !window.electronAPI?.isElectron || !window.electronAPI.openAuthorizedCashDrawer) return false;
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;
    const result = await window.electronAPI.openAuthorizedCashDrawer(id, type, data.session.access_token);
    return result.success;
}

export function expectCashReceiptDrawer(id: string) {
    if (typeof window === 'undefined' || !window.electronAPI?.isElectron || !navigator.onLine) return;
    cashReceiptsAwaitingDrawer.add(id);
    window.setTimeout(() => cashReceiptsAwaitingDrawer.delete(id), 90_000);
}

export function openDrawerForPostedCashReceipt(id: string) {
    if (cashReceiptsAwaitingDrawer.delete(id)) {
        void openAuthorizedDrawer(id, 'cash_sale').catch(() => {});
    }
}
