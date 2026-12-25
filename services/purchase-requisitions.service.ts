import { supabase } from '../lib/supabase';
import { getCountryProfile } from '../utils/localization';
import type { PurchaseRequisition, PurchaseRequisitionItem } from '../types/purchaseRequisition';

const columns = 'id,request_number,requester_employee_id,requester_name,requester_site_id,destination_site_id,country_code,region_code,title,business_reason,items,estimated_total,currency,status,reviewed_by_employee_id,reviewed_at,decision_reason,purchase_order_id,created_at';

function clampPageSize(pageSize?: number): number {
  if (!Number.isFinite(pageSize) || !pageSize || pageSize < 1) return 25;
  return Math.min(Math.floor(pageSize), 50);
}

export const purchaseRequisitionsService = {
  async list(countryCode: string, page = 1, pageSize = 25): Promise<{ data: PurchaseRequisition[]; count: number }> {
    const safePage = Math.max(1, Math.floor(page));
    const safeSize = clampPageSize(pageSize);
    const from = (safePage - 1) * safeSize;
    const to = from + safeSize - 1;
    const { data, error, count } = await supabase.from('purchase_requisitions')
      .select(columns, { count: 'exact' })
      .eq('country_code', countryCode.toUpperCase())
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw error;
    return {
      data: (data || []) as unknown as PurchaseRequisition[],
      count: count ?? (data?.length || 0),
    };
  },

  async listDestinationCatalog(siteId: string, limit = 200): Promise<Array<{ id: string; name: string; sku: string }>> {
    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 500);
    const { data, error } = await supabase.from('products')
      .select('id,name,sku')
      .eq('site_id', siteId)
      .eq('status', 'active')
      .eq('approval_status', 'approved')
      .order('name')
      .limit(safeLimit);
    if (error) throw error;
    return (data || []) as Array<{ id: string; name: string; sku: string }>;
  },

  async pendingPage(countryCode: string, siteId: string, page = 1) {
    const summaryColumns = 'id,request_number,requester_employee_id,requester_name,requester_site_id,destination_site_id,country_code,region_code,title,business_reason,estimated_total,currency,status,reviewed_by_employee_id,reviewed_at,decision_reason,purchase_order_id,created_at';
    const { data, error } = await supabase.from('purchase_requisitions').select(summaryColumns)
      .eq('country_code', countryCode).eq('destination_site_id', siteId).eq('status', 'Submitted')
      .order('created_at', { ascending: true }).order('id').range((page - 1) * 25, page * 25 - 1);
    if (error) throw error;
    return (data || []) as Omit<PurchaseRequisition, 'items'>[];
  },

  async detail(id: string, countryCode: string, siteId: string): Promise<PurchaseRequisition> {
    const { data, error } = await supabase.from('purchase_requisitions').select(columns)
      .eq('id', id).eq('country_code', countryCode).eq('destination_site_id', siteId).single();
    if (error) throw error;
    return data as unknown as PurchaseRequisition;
  },

  async create(input: {
    requesterEmployeeId: string;
    requesterName: string;
    requesterSiteId: string;
    destinationSiteId: string;
    countryCode: string;
    title: string;
    businessReason: string;
    items: PurchaseRequisitionItem[];
  }): Promise<PurchaseRequisition> {
    const { data, error } = await supabase.from('purchase_requisitions').insert({
      requester_employee_id: input.requesterEmployeeId,
      requester_name: input.requesterName,
      requester_site_id: input.requesterSiteId,
      destination_site_id: input.destinationSiteId,
      country_code: input.countryCode.toUpperCase(),
      title: input.title.trim(),
      business_reason: input.businessReason.trim(),
      items: input.items,
      currency: getCountryProfile(input.countryCode).currency
    }).select(columns).single();
    if (error) throw error;
    return data as unknown as PurchaseRequisition;
  },

  async review(id: string, decision: 'Approved' | 'Rejected', reason: string): Promise<PurchaseRequisition> {
    const { data, error } = await supabase.rpc('review_purchase_requisition', {
      p_request_id: id,
      p_decision: decision,
      p_reason: reason.trim() || null
    });
    if (error) throw error;
    return data as PurchaseRequisition;
  }
};
