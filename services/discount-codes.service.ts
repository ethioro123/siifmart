import { supabase } from '../lib/supabase';
import type { DiscountCode } from '../types';
import { logger } from '../utils/logger';
import { getCountryProfile } from '../utils/localization';
import { DiscountCodeSchema, DiscountCodeUpdateSchema } from '../schemas/discount-code.schema';

const DISCOUNT_CODE_COLUMNS = 'id, code, name, type, value, min_purchase_amount, max_discount_amount, valid_from, valid_until, usage_limit, usage_count, per_customer_limit, status, applicable_sites, description, created_by, created_at, updated_at, country_code, currency';

interface DiscountCodeRow {
  id: string;
  code: string;
  name: string;
  type: string;
  value: number | string;
  country_code?: string | null;
  currency?: string | null;
  min_purchase_amount?: number | string | null;
  max_discount_amount?: number | string | null;
  valid_from: string;
  valid_until: string;
  usage_limit?: number | string | null;
  usage_count?: number | string | null;
  per_customer_limit?: number | string | null;
  status?: string | null;
  applicable_sites?: string[] | null;
  description?: string | null;
  created_by?: string | null;
  created_at?: string | null;
}

export function mapDiscountCodeRow(row: DiscountCodeRow): DiscountCode {
  const countryCode = (row.country_code || 'ET').toUpperCase();
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    type: row.type as 'PERCENTAGE' | 'FIXED',
    value: Number(row.value) || 0,
    country: countryCode,
    country_code: countryCode,
    currency: row.currency || getCountryProfile(countryCode).currencySymbol,
    minPurchaseAmount: row.min_purchase_amount != null ? Number(row.min_purchase_amount) : undefined,
    maxDiscountAmount: row.max_discount_amount != null ? Number(row.max_discount_amount) : undefined,
    validFrom: row.valid_from,
    validUntil: row.valid_until,
    usageLimit: row.usage_limit != null ? Number(row.usage_limit) : undefined,
    usageCount: Number(row.usage_count) || 0,
    perCustomerLimit: row.per_customer_limit != null ? Number(row.per_customer_limit) : undefined,
    status: (row.status || 'Active') as DiscountCode['status'],
    applicableSites: Array.isArray(row.applicable_sites) ? row.applicable_sites : undefined,
    description: row.description || undefined,
    createdBy: row.created_by || 'System',
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export const discountCodesService = {
  /**
   * Fetch discount codes scoped strictly to target country.
   */
  async getAll(targetCountry: string = 'ET', limit: number = 100): Promise<DiscountCode[]> {
    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
    try {
      const { data, error } = await supabase
        .from('discount_codes')
        .select(DISCOUNT_CODE_COLUMNS)
        .eq('country_code', targetCountry.toUpperCase())
        .order('created_at', { ascending: false })
        .limit(safeLimit);

      if (error) {
        logger.error('discountCodesService.getAll', 'Failed to fetch discount codes', error);
        throw error;
      }

      return ((data || []) as DiscountCodeRow[]).map(mapDiscountCodeRow);
    } catch (err) {
      logger.error('discountCodesService.getAll', 'Unexpected error fetching discount codes', err);
      throw err;
    }
  },

  /**
   * Validate a promotional discount code at checkout.
   * Strictly enforces country isolation and validity parameters.
   */
  async validateCode(
    code: string,
    targetCountry: string = 'ET',
    siteId?: string,
    subtotal?: number,
    customerId?: string
  ): Promise<{ valid: boolean; discountCode?: DiscountCode; error?: string }> {
    const cleanCode = code.toUpperCase().trim();
    if (!cleanCode) {
      return { valid: false, error: 'Discount code cannot be empty' };
    }

    try {
      const { data, error } = await supabase
        .from('discount_codes')
        .select(DISCOUNT_CODE_COLUMNS)
        .eq('code', cleanCode)
        .eq('country_code', targetCountry.toUpperCase())
        .maybeSingle();

      if (error) {
        logger.error('discountCodesService.validateCode', 'Query error validating discount code', error);
        return { valid: false, error: 'Error verifying discount code' };
      }

      if (!data) {
        return { valid: false, error: 'Invalid discount code for this market' };
      }

      const discountCode = mapDiscountCodeRow(data);

      if (discountCode.status !== 'Active') {
        return { valid: false, error: 'This discount code is not active' };
      }

      const now = new Date();
      const validFrom = new Date(discountCode.validFrom);
      const validUntil = new Date(discountCode.validUntil);

      if (now < validFrom) {
        return { valid: false, error: 'This discount code is not yet valid' };
      }

      if (now > validUntil) {
        return { valid: false, error: 'This discount code has expired' };
      }

      if (discountCode.usageLimit !== undefined && discountCode.usageCount >= discountCode.usageLimit) {
        return { valid: false, error: 'This discount code has reached its usage limit' };
      }

      if (
        discountCode.minPurchaseAmount !== undefined &&
        subtotal !== undefined &&
        subtotal < discountCode.minPurchaseAmount
      ) {
        return {
          valid: false,
          error: `Minimum purchase of ${discountCode.currency || ''} ${discountCode.minPurchaseAmount} required`,
        };
      }

      if (discountCode.applicableSites && discountCode.applicableSites.length > 0 && siteId) {
        if (!discountCode.applicableSites.includes(siteId)) {
          return { valid: false, error: 'This discount code is not valid at this location' };
        }
      }

      if (discountCode.perCustomerLimit !== undefined) {
        if (!customerId) {
          return { valid: false, error: 'Customer selection is required for this discount code' };
        }
        const { data: customerRedemptions, error: redemptionError } = await supabase.rpc(
          'get_customer_discount_redemptions',
          {
            p_discount_id: discountCode.id,
            p_customer_id: customerId,
          }
        );
        if (redemptionError) {
          logger.error('discountCodesService.validateCode', 'Failed checking per-customer redemptions', redemptionError);
          return { valid: false, error: 'Error verifying customer discount eligibility' };
        }
        if (Number(customerRedemptions || 0) >= discountCode.perCustomerLimit) {
          return { valid: false, error: 'Discount code usage limit reached for this customer' };
        }
      }

      return { valid: true, discountCode };
    } catch (err) {
      logger.error('discountCodesService.validateCode', 'Unexpected validation error', err);
      return { valid: false, error: 'Failed to validate discount code' };
    }
  },

  /**
   * Create a new authorized discount code with explicit allowlist & Zod validation.
   */
  async create(rawInput: unknown): Promise<void> {
    const validated = DiscountCodeSchema.parse(rawInput);
    const id = validated.id || `DC-${Date.now()}`;
    const country = validated.country || validated.country_code || 'ET';

    const insertPayload = {
      id,
      code: validated.code.toUpperCase().trim(),
      name: validated.name.trim(),
      type: validated.type,
      value: validated.value,
      country_code: country,
      currency: validated.currency || (country === 'KE' ? 'KSh' : 'ETB'),
      min_purchase_amount: validated.minPurchaseAmount ?? 0,
      max_discount_amount: validated.maxDiscountAmount ?? null,
      valid_from: validated.validFrom,
      valid_until: validated.validUntil,
      usage_limit: validated.usageLimit ?? null,
      usage_count: validated.usageCount ?? 0,
      per_customer_limit: validated.perCustomerLimit ?? null,
      status: validated.status ?? 'Active',
      applicable_sites: validated.applicableSites ?? null,
      description: validated.description ?? null,
      created_by: validated.createdBy || 'HQ Admin',
    };

    const { error } = await supabase.from('discount_codes').insert(insertPayload);

    if (error) {
      logger.error('discountCodesService.create', 'Failed to insert discount code', error);
      throw error;
    }

    logger.info('discountCodesService.create', `Discount code ${validated.code} created for market ${country}`);
  },

  /**
   * Update an existing discount code within its country partition using an explicit allowlist.
   */
  async update(id: string, rawInput: unknown, targetCountry?: string): Promise<void> {
    const validated = DiscountCodeUpdateSchema.parse(rawInput);
    const resolvedCountry = (targetCountry || validated.country || validated.country_code || '').trim().toUpperCase();
    if (!resolvedCountry) {
      throw new Error('Country scope is required to update a discount code');
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (validated.name !== undefined) updatePayload.name = validated.name.trim();
    if (validated.type !== undefined) updatePayload.type = validated.type;
    if (validated.value !== undefined) updatePayload.value = validated.value;
    if (validated.minPurchaseAmount !== undefined) updatePayload.min_purchase_amount = validated.minPurchaseAmount;
    if (validated.maxDiscountAmount !== undefined) updatePayload.max_discount_amount = validated.maxDiscountAmount;
    if (validated.validFrom !== undefined) updatePayload.valid_from = validated.validFrom;
    if (validated.validUntil !== undefined) updatePayload.valid_until = validated.validUntil;
    if (validated.usageLimit !== undefined) updatePayload.usage_limit = validated.usageLimit;
    if (validated.perCustomerLimit !== undefined) updatePayload.per_customer_limit = validated.perCustomerLimit;
    if (validated.status !== undefined) updatePayload.status = validated.status;
    if (validated.applicableSites !== undefined) updatePayload.applicable_sites = validated.applicableSites;
    if (validated.description !== undefined) updatePayload.description = validated.description;

    const { error } = await supabase
      .from('discount_codes')
      .update(updatePayload)
      .eq('id', id)
      .eq('country_code', resolvedCountry);

    if (error) {
      logger.error('discountCodesService.update', `Failed to update discount code ${id}`, error);
      throw error;
    }

    logger.info('discountCodesService.update', `Discount code ${id} updated for market ${resolvedCountry}`);
  },

  /**
   * Delete a discount code within its country partition.
   */
  async delete(id: string, targetCountry?: string): Promise<void> {
    const resolvedCountry = (targetCountry || '').trim().toUpperCase();
    if (!resolvedCountry) {
      throw new Error('Country scope is required to delete a discount code');
    }

    const { error } = await supabase
      .from('discount_codes')
      .delete()
      .eq('id', id)
      .eq('country_code', resolvedCountry);

    if (error) {
      logger.error('discountCodesService.delete', `Failed to delete discount code ${id}`, error);
      throw error;
    }

    logger.info('discountCodesService.delete', `Discount code ${id} deleted for market ${resolvedCountry}`);
  },

  /**
   * Atomically increment code usage count via guarded Postgres RPC.
   */
  async incrementUsage(codeId: string): Promise<void> {
    const { error } = await supabase.rpc('increment_discount_usage', { code_id: codeId });
    if (error) {
      logger.error('discountCodesService.incrementUsage', 'Failed to increment discount code usage', error);
      throw error;
    }
  },
};
