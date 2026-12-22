import { supabase } from '../lib/supabase';
import type { SourcingMode } from '../types/product';

export interface ManufacturerPriceList {
  id: string;
  countryCode: string;
  productMasterId: string;
  supplierId: string;
  unitPrice: number;
  currency: 'ETB' | 'KES';
  effectiveFrom: string;
  effectiveTo?: string;
  status: 'draft' | 'approved' | 'retired';
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
}

interface PriceListRow {
  id: string;
  country_code: string;
  product_master_id: string;
  supplier_id: string;
  unit_price: number;
  currency: 'ETB' | 'KES';
  effective_from: string;
  effective_to: string | null;
  status: 'draft' | 'approved' | 'retired';
  created_by: string;
  approved_by: string | null;
  approved_at: string | null;
}

const priceListColumns = 'id,country_code,product_master_id,supplier_id,unit_price,currency,effective_from,effective_to,status,created_by,approved_by,approved_at';

function mapPriceList(row: PriceListRow): ManufacturerPriceList {
  return {
    id: row.id,
    countryCode: row.country_code,
    productMasterId: row.product_master_id,
    supplierId: row.supplier_id,
    unitPrice: Number(row.unit_price),
    currency: row.currency,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to ?? undefined,
    status: row.status,
    createdBy: row.created_by,
    approvedBy: row.approved_by ?? undefined,
    approvedAt: row.approved_at ?? undefined
  };
}

export const sourcingGuardrailsService = {
  async setSourcingMode(productMasterId: string, mode: SourcingMode): Promise<void> {
    const { error } = await supabase.rpc('set_product_sourcing_mode', {
      p_product_master_id: productMasterId,
      p_mode: mode
    });
    if (error) throw error;
  },

  async getPriceLists(countryCode: string, productMasterId: string, limit = 25): Promise<ManufacturerPriceList[]> {
    const boundedLimit = Math.min(Math.max(limit, 1), 100);
    const { data, error } = await supabase.from('manufacturer_price_lists')
      .select(priceListColumns)
      .eq('country_code', countryCode.toUpperCase())
      .eq('product_master_id', productMasterId)
      .order('effective_from', { ascending: false })
      .limit(boundedLimit);
    if (error) throw error;
    return ((data ?? []) as PriceListRow[]).map(mapPriceList);
  },

  async createPriceList(input: {
    productMasterId: string;
    supplierId: string;
    unitPrice: number;
    effectiveFrom: string;
    effectiveTo?: string;
  }): Promise<ManufacturerPriceList> {
    if (!Number.isInteger(input.unitPrice) || input.unitPrice <= 0) {
      throw new Error('Manufacturer unit price must be a positive whole number.');
    }
    const { data, error } = await supabase.rpc('create_manufacturer_price_list', {
      p_product_master_id: input.productMasterId,
      p_supplier_id: input.supplierId,
      p_unit_price: input.unitPrice,
      p_effective_from: input.effectiveFrom,
      p_effective_to: input.effectiveTo ?? null
    });
    if (error) throw error;
    return mapPriceList(data as PriceListRow);
  },

  async approvePriceList(priceListId: string): Promise<ManufacturerPriceList> {
    const { data, error } = await supabase.rpc('approve_manufacturer_price_list', {
      p_price_list_id: priceListId
    });
    if (error) throw error;
    return mapPriceList(data as PriceListRow);
  }
};
