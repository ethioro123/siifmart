import { supabase } from '../lib/supabase';

interface StoreExpenseRequest {
    requestId: string;
    siteId: string;
    country: string;
    category: string;
    description: string;
    amount: number;
    payee?: string;
    pettyCategory?: string;
}

export async function submitStoreExpenseRequest(request: StoreExpenseRequest) {
    const { data, error } = await supabase.rpc('submit_store_expense', {
        p_request: request.requestId,
        p_site: request.siteId,
        p_country: request.country,
        p_category: request.category,
        p_description: request.description,
        p_amount: request.amount,
        p_payee: request.payee,
        p_petty_category: request.pettyCategory,
    });
    if (error) throw error;
    if (data !== request.requestId) throw new Error('Store expense request was not confirmed');
}
