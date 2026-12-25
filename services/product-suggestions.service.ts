import { supabase } from '../lib/supabase';
import type { ProductSuggestion, ProductSuggestionStatus } from '../types/productSuggestion';

const columns = 'id,submitter_employee_id,site_id,country_code,region_code,product_name,category,brand_or_example,product_details,demand_signal,customer_request_count,status,review_note,reviewed_by_employee_id,reviewed_at,created_at,updated_at';

function clampPageSize(pageSize?: number): number {
  if (!Number.isFinite(pageSize) || !pageSize || pageSize < 1) return 25;
  return Math.min(Math.floor(pageSize), 50);
}

export const productSuggestionsService = {
  async pendingPage(country: string, site: string, page: number): Promise<ProductSuggestion[]> {
    const { data, error } = await supabase.from('product_suggestions').select(columns).eq('country_code', country).eq('site_id', site).in('status', ['Submitted', 'Under Review']).order('created_at').order('id').range((page - 1) * 25, page * 25 - 1);
    if (error) throw error;
    return (data || []) as ProductSuggestion[];
  },
  async list(countryCode: string, page = 1, pageSize = 25): Promise<{ data: ProductSuggestion[]; count: number }> {
    const safePage = Math.max(1, Math.floor(page));
    const safeSize = clampPageSize(pageSize);
    const from = (safePage - 1) * safeSize;
    const to = from + safeSize - 1;
    const { data, error, count } = await supabase.from('product_suggestions')
      .select(columns, { count: 'exact' })
      .eq('country_code', countryCode.toUpperCase())
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw error;
    return {
      data: (data || []) as unknown as ProductSuggestion[],
      count: count ?? (data?.length || 0),
    };
  },

  async create(input: {
    submitterEmployeeId: string;
    siteId: string;
    productName: string;
    category?: string;
    brandOrExample?: string;
    productDetails?: string;
    demandSignal: string;
    customerRequestCount?: number | null;
  }): Promise<ProductSuggestion> {
    const { data, error } = await supabase.from('product_suggestions').insert({
      submitter_employee_id: input.submitterEmployeeId,
      site_id: input.siteId,
      product_name: input.productName.trim(),
      category: input.category?.trim() || null,
      brand_or_example: input.brandOrExample?.trim() || null,
      product_details: input.productDetails?.trim() || null,
      demand_signal: input.demandSignal.trim(),
      customer_request_count: input.customerRequestCount ?? null
    }).select(columns).single();
    if (error) throw error;
    return data as unknown as ProductSuggestion;
  },

  async review(id: string, decision: ProductSuggestionStatus, note: string): Promise<ProductSuggestion> {
    const { data, error } = await supabase.rpc('review_product_suggestion', {
      p_suggestion_id: id,
      p_decision: decision,
      p_note: note.trim() || null
    });
    if (error) throw error;
    return data as ProductSuggestion;
  }
};
