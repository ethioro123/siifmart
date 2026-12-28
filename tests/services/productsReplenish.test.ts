import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../../types';

const state = vi.hoisted(() => ({
  sourceRows: [] as Array<{ source_site_id: string }>,
  siteMeta: null as { country?: string; replenishment_source_id?: string | null } | null,
  siblingProducts: [] as Array<{ size: string; unit: string | null; custom_attributes?: Record<string, unknown> }>,
  existingDrafts: [] as Array<{ id: string; transfer_status?: string; line_items: any[] }>,
  inFlightTransfers: [] as Array<{ id: string; transfer_status?: string; line_items: any[] }>,
  insertedDrafts: [] as any[],
  updatedDrafts: [] as any[],
  siblingSiteFilter: undefined as string[] | undefined,
}));

vi.mock('../../lib/supabase', () => {
  const createBuilder = (table: string) => {
    const filters: Record<string, unknown> = {};
    let isInsert = false;
    let isUpdate = false;
    let payload: any = null;

    const builder: any = {
      select: vi.fn(() => builder),
      eq: vi.fn((col: string, val: unknown) => {
        filters[col] = val;
        return builder;
      }),
      in: vi.fn((col: string, vals: unknown[]) => {
        filters[col] = vals;
        if (table === 'products' && col === 'site_id' && Array.isArray(vals)) {
          state.siblingSiteFilter = vals as string[];
        }
        return builder;
      }),
      not: vi.fn(() => builder),
      gt: vi.fn(() => builder),
      order: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      maybeSingle: vi.fn(async () => {
        if (table === 'sites') return { data: state.siteMeta, error: null };
        return { data: null, error: null };
      }),
      insert: vi.fn((row: any) => {
        isInsert = true;
        payload = row;
        return builder;
      }),
      update: vi.fn((row: any) => {
        isUpdate = true;
        payload = row;
        return builder;
      }),
      then: (resolve: (val: any) => void, reject?: (err: any) => void) => {
        if (table === 'site_replenishment_sources') {
          return Promise.resolve({ data: state.sourceRows, error: null }).then(resolve, reject);
        }
        if (table === 'products') {
          return Promise.resolve({ data: state.siblingProducts, error: null }).then(resolve, reject);
        }
        if (table === 'wms_jobs') {
          if (isInsert) {
            state.insertedDrafts.push(payload);
            return Promise.resolve({ data: payload, error: null }).then(resolve, reject);
          }
          if (isUpdate) {
            state.updatedDrafts.push(payload);
            return Promise.resolve({ data: payload, error: null }).then(resolve, reject);
          }
          if (Array.isArray(filters['transfer_status'])) {
            return Promise.resolve({ data: state.inFlightTransfers, error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: state.existingDrafts, error: null }).then(resolve, reject);
        }
        return Promise.resolve({ data: [], error: null }).then(resolve, reject);
      },
    };
    return builder;
  };

  return {
    supabase: {
      from: vi.fn((table: string) => createBuilder(table)),
    },
  };
});

import { handleAutoReplenish } from '../../services/products/products-replenish';

const baseProduct = (overrides: Partial<Product>): Product => ({
  id: 'prod-1',
  siteId: 'store-1',
  name: 'Ethiopian Roasted Coffee',
  sku: 'ET-COF-500',
  category: 'Beverages',
  price: 450,
  stock: 2,
  minStock: 10,
  maxStock: 20,
  status: 'low_stock',
  ...overrides,
} as Product);

describe('handleAutoReplenish', () => {
  beforeEach(() => {
    state.sourceRows = [{ source_site_id: 'wh-1' }];
    state.siteMeta = null;
    state.siblingProducts = [];
    state.existingDrafts = [];
    state.inFlightTransfers = [];
    state.insertedDrafts = [];
    state.updatedDrafts = [];
    state.siblingSiteFilter = undefined;
  });

  it('triggers replenish for 500g Coffee priced per KG and converts requestedMeasureQty to KG', async () => {
    await handleAutoReplenish(baseProduct({
      name: 'Ethiopian Coffee 500g',
      sku: 'ET-COF-500G',
      unit: 'KG',
      size: '500g',
      stock: 2,
      minStock: 10,
      maxStock: 20,
    }));

    expect(state.insertedDrafts).toHaveLength(1);
    const line = state.insertedDrafts[0].line_items[0];
    expect(line.expectedQty).toBe(12); // Math.round(20 * 0.7) - 2
    expect(line.requestedMeasureQty).toBe(6); // 12 * 0.5 KG
  });

  it('combines unitless size with customAttributes.physical.sizeType for 250ml Juice in L', async () => {
    await handleAutoReplenish(baseProduct({
      name: 'Mango Juice 250ml',
      sku: 'ET-JUI-250ML',
      unit: 'L',
      size: '250',
      customAttributes: { physical: { sizeType: 'ml' } },
      stock: 4,
      minStock: 10,
      maxStock: 20,
    }));

    expect(state.insertedDrafts).toHaveLength(1);
    const line = state.insertedDrafts[0].line_items[0];
    expect(line.expectedQty).toBe(10); // 14 - 4
    expect(line.requestedMeasureQty).toBe(2.5); // 10 * 0.25 L
  });

  it('orders full unit deficit up to target for 5L Cooking Oil instead of under-ordering below minStock', async () => {
    await handleAutoReplenish(baseProduct({
      name: 'Cooking Oil 5L',
      sku: 'ET-OIL-5L',
      unit: 'L',
      size: '5',
      stock: 2,
      minStock: 10,
      maxStock: 20,
    }));

    expect(state.insertedDrafts).toHaveLength(1);
    const line = state.insertedDrafts[0].line_items[0];
    expect(line.expectedQty).toBe(12);
    expect(line.requestedMeasureQty).toBe(60); // 12 * 5 L
  });

  it('preserves 3-decimal quantities for loose bulk measured items and omits requestedMeasureQty on count items', async () => {
    await handleAutoReplenish(baseProduct({
      name: 'Loose Cane Sugar',
      sku: 'ET-SUG-BULK',
      unit: 'KG',
      size: '',
      stock: 2.5,
      minStock: 10,
      maxStock: 20,
    }));

    expect(state.insertedDrafts).toHaveLength(1);
    expect(state.insertedDrafts[0].line_items[0].expectedQty).toBe(11.5);
    expect(state.insertedDrafts[0].line_items[0].requestedMeasureQty).toBe(11.5);

    state.insertedDrafts = [];
    await handleAutoReplenish(baseProduct({
      name: 'Baby Formula Can',
      sku: 'KE-FRM-400',
      unit: 'UNIT',
      size: '12',
      stock: 3,
      minStock: 8,
      maxStock: 0,
    }));

    expect(state.insertedDrafts).toHaveLength(1);
    expect(state.insertedDrafts[0].line_items[0].expectedQty).toBe(13); // (8 * 2) - 3
    expect(state.insertedDrafts[0].line_items[0].requestedMeasureQty).toBeUndefined();
  });

  it('scopes sibling product metadata lookup to the active replenishment topology sites', async () => {
    state.siblingProducts = [{
      size: '50',
      unit: 'KG',
      custom_attributes: { physical: { sizeType: 'g' } },
    }];

    await handleAutoReplenish(baseProduct({
      name: 'Tea Leaves 50g',
      sku: 'KE-TEA-50G',
      siteId: 'store-ke-1',
      unit: 'KG',
      size: '',
      stock: 1,
      minStock: 5,
      maxStock: 10,
    }));

    expect(state.siblingSiteFilter).toEqual(['store-ke-1', 'wh-1']);
    expect(state.insertedDrafts).toHaveLength(1);
    expect(state.insertedDrafts[0].line_items[0].expectedQty).toBe(6); // Math.round(10 * 0.7) - 1
    expect(state.insertedDrafts[0].line_items[0].requestedMeasureQty).toBe(0.3); // 6 * 0.05 KG
  });

  it('resolves country_code from the destination site and skips creating drafts when an in-flight transfer already exists', async () => {
    state.siteMeta = { country: 'KE' };
    await handleAutoReplenish(baseProduct({
      sku: 'GEN-OIL-1L',
      siteId: 'store-ke-1',
      stock: 1,
      minStock: 5,
      maxStock: 20,
    }));

    expect(state.insertedDrafts).toHaveLength(1);
    expect(state.insertedDrafts[0].country_code).toBe('KE');

    state.insertedDrafts = [];
    state.inFlightTransfers = [{
      id: 'tr-active-1',
      transfer_status: 'In Transit',
      line_items: [{ productId: 'prod-1', sku: 'GEN-OIL-1L', expectedQty: 10 }],
    }];

    await handleAutoReplenish(baseProduct({
      sku: 'GEN-OIL-1L',
      siteId: 'store-ke-1',
      stock: 1,
      minStock: 5,
      maxStock: 20,
    }));

    expect(state.insertedDrafts).toHaveLength(0);
    expect(state.updatedDrafts).toHaveLength(0);
  });
});
