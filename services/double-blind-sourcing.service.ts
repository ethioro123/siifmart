import { supabase } from '../lib/supabase';

export interface MarketPulseAssignment {
  assignmentId: string;
  productMasterId: string;
  sku: string;
  productName: string;
  brand?: string;
  unit?: string;
  size?: string;
  packQuantity?: number;
  dueAt: string;
  status: 'open' | 'submitted' | 'closed';
}

export interface CompetitiveSourcingWork {
  poId: string;
  poNumber: string;
  poItemId: string;
  productName: string;
  sku: string;
  supplierName: string;
  destination: string;
  currency: string;
  attemptCount: number;
  latestStatus?: 'revision_available' | 'finalized';
}

interface MarketPulseRow {
  assignment_id: string; product_master_id: string; sku: string; product_name: string;
  brand: string | null; unit: string | null; size: string | null; pack_quantity: number | null;
  due_at: string; status: MarketPulseAssignment['status'];
}

interface SourcingWorkRow {
  po_id: string; po_number: string; po_item_id: string; product_name: string; sku: string;
  supplier_name: string; destination: string; currency: string; attempt_count: number;
  latest_status: CompetitiveSourcingWork['latestStatus'] | null;
}

export const doubleBlindSourcingService = {
  async openSourcingWeek(countryCode: string, weekStart: string, deadline: string): Promise<string> {
    const { data, error } = await supabase.rpc('open_sourcing_week', {
      p_country: countryCode.toUpperCase(), p_week_start: weekStart, p_deadline: deadline
    });
    if (error) throw error;
    return data as string;
  },

  async listMarketPulse(offset = 0): Promise<MarketPulseAssignment[]> {
    const { data, error } = await supabase.rpc('list_my_market_pulse', { p_limit: 25, p_offset: Math.max(offset, 0) });
    if (error) throw error;
    return ((data ?? []) as MarketPulseRow[]).map(row => ({
      assignmentId: row.assignment_id, productMasterId: row.product_master_id, sku: row.sku,
      productName: row.product_name, brand: row.brand ?? undefined, unit: row.unit ?? undefined,
      size: row.size ?? undefined, packQuantity: row.pack_quantity == null ? undefined : Number(row.pack_quantity),
      dueAt: row.due_at, status: row.status
    }));
  },

  async submitMarketPulse(input: {
    assignmentId: string; goodsPrice: number; wholesalerName: string; wholesalerPhone: string;
    marketArea: string; stockAvailable: boolean; deliveryMode: 'supplier_free' | 'separate_transport';
    transportFee: number; transporterPhone?: string; vehicleTier?: 'Bajaj' | 'Pickup' | 'Isuzu' | 'FSR' | 'Other';
  }): Promise<void> {
    if (!Number.isInteger(input.goodsPrice) || input.goodsPrice <= 0 || !Number.isInteger(input.transportFee) || input.transportFee < 0) {
      throw new Error('Goods and delivery quotes must be whole numbers.');
    }
    const { error } = await supabase.rpc('submit_market_pulse_quote', {
      p_assignment_id: input.assignmentId, p_goods_price: input.goodsPrice,
      p_wholesaler_name: input.wholesalerName.trim(), p_wholesaler_phone: input.wholesalerPhone.trim(),
      p_market_area: input.marketArea.trim(), p_stock_available: input.stockAvailable,
      p_delivery_mode: input.deliveryMode, p_transport_fee: input.deliveryMode === 'supplier_free' ? 0 : input.transportFee,
      p_transporter_phone: input.transporterPhone?.trim() || null, p_vehicle_tier: input.vehicleTier ?? null,
      p_attachment_url: null
    });
    if (error) throw error;
  },

  async listCompetitiveWork(countryCode: string, offset = 0): Promise<CompetitiveSourcingWork[]> {
    const { data, error } = await supabase.rpc('list_competitive_sourcing_work', {
      p_country: countryCode.toUpperCase(), p_limit: 25, p_offset: Math.max(offset, 0)
    });
    if (error) throw error;
    return ((data ?? []) as SourcingWorkRow[]).map(row => ({
      poId: row.po_id, poNumber: row.po_number, poItemId: row.po_item_id, productName: row.product_name,
      sku: row.sku, supplierName: row.supplier_name, destination: row.destination, currency: row.currency,
      attemptCount: Number(row.attempt_count), latestStatus: row.latest_status ?? undefined
    }));
  },

  async submitCompetitiveOffer(input: {
    poItemId: string; itemPrice: number; deliveryCost: number; vatAmount: number; originMarket: string;
  }): Promise<{ offerId: string; status: 'revision_available' | 'review_required' | 'ready'; attemptsRemaining: number }> {
    if (![input.itemPrice, input.deliveryCost, input.vatAmount].every(Number.isInteger)) {
      throw new Error('Competitive sourcing amounts must be whole numbers.');
    }
    const { data, error } = await supabase.rpc('submit_competitive_offer', {
      p_po_item_id: input.poItemId, p_item_price: input.itemPrice, p_delivery_cost: input.deliveryCost,
      p_vat_amount: input.vatAmount, p_origin_market: input.originMarket.trim()
    });
    if (error) throw error;
    return data as { offerId: string; status: 'revision_available' | 'review_required' | 'ready'; attemptsRemaining: number };
  }
};
