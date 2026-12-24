import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  rpcCalls: [] as Array<{ fn: string; args: any }>,
  rpcResponse: null as any,
  sitesSingleResponse: null as any,
  candidateSitesResponse: [] as any[],
  productsResponse: [] as any[],
  sitesFilters: [] as Array<{ op: string; col: string; val: unknown }>,
  productsFilters: [] as Array<{ op: string; col: string; val: unknown }>,
}));

vi.mock('../../lib/supabase', () => {
  const createSitesBuilder = () => {
    let isSingle = false;
    const builder: any = {
      select: vi.fn(() => builder),
      eq: vi.fn((col: string, val: unknown) => {
        state.sitesFilters.push({ op: 'eq', col, val });
        return builder;
      }),
      or: vi.fn((val: unknown) => {
        state.sitesFilters.push({ op: 'or', col: 'or', val });
        return builder;
      }),
      single: vi.fn(async () => {
        isSingle = true;
        return { data: state.sitesSingleResponse, error: null };
      }),
      then: (resolve: (val: any) => void, reject?: (err: any) => void) => {
        if (isSingle) return Promise.resolve({ data: state.sitesSingleResponse, error: null }).then(resolve, reject);
        return Promise.resolve({ data: state.candidateSitesResponse, error: null }).then(resolve, reject);
      },
    };
    return builder;
  };

  const createProductsBuilder = () => {
    const builder: any = {
      select: vi.fn(() => builder),
      in: vi.fn((col: string, val: unknown) => {
        state.productsFilters.push({ op: 'in', col, val });
        return builder;
      }),
      eq: vi.fn((col: string, val: unknown) => {
        state.productsFilters.push({ op: 'eq', col, val });
        return builder;
      }),
      then: (resolve: (val: any) => void, reject?: (err: any) => void) =>
        Promise.resolve({ data: state.productsResponse, error: null }).then(resolve, reject),
    };
    return builder;
  };

  return {
    supabase: {
      rpc: vi.fn(async (fn: string, args: any) => {
        state.rpcCalls.push({ fn, args });
        return { data: state.rpcResponse, error: null };
      }),
      from: vi.fn((table: string) => {
        if (table === 'sites') return createSitesBuilder();
        if (table === 'products') return createProductsBuilder();
        throw new Error(`Unexpected table mock: ${table}`);
      }),
    },
  };
});

import { salesService } from '../../services/sales.service';

describe('salesService misc items & fulfillment plan', () => {
  beforeEach(() => {
    state.rpcCalls = [];
    state.rpcResponse = null;
    state.sitesSingleResponse = null;
    state.candidateSitesResponse = [];
    state.productsResponse = [];
    state.sitesFilters = [];
    state.productsFilters = [];
  });

  it('maps both new and legacy MISC-* queued items cleanly for create_pos_sale_atomic', async () => {
    state.rpcResponse = {
      id: 'sale-1',
      site_id: 'site-et-1',
      sale_date: '2026-11-13T10:00:00Z',
      subtotal: 350,
      tax: 0,
      total: 350,
      payment_method: 'Cash',
      status: 'Completed',
      amount_tendered: 350,
      change: 0,
      cashier_name: 'Abebe',
      receipt_number: 'ET-001',
      items: [
        { product_id: 'prod-cat-1', product_name: 'Ethiopian Coffee 500g', quantity: 1, price: 300, cost_price: 200 },
        { product_id: null, product_name: 'Gift Wrap Bag', quantity: 1, price: 50, cost_price: 0, is_misc: true },
      ],
    };

    const created = await salesService.create(
      {
        id: 'sale-1',
        siteId: 'site-et-1',
        date: '2026-11-13T10:00:00Z',
        subtotal: 350,
        tax: 0,
        total: 350,
        method: 'Cash',
        status: 'Completed',
        items: [],
      },
      [
        { id: 'prod-cat-1', productId: 'prod-cat-1', name: 'Ethiopian Coffee 500g', quantity: 1, price: 300 },
        { id: 'MISC-1731450000000', name: 'Gift Wrap Bag', quantity: 1, price: 50, sku: 'MISC' },
      ]
    );

    expect(state.rpcCalls).toHaveLength(1);
    expect(state.rpcCalls[0].fn).toBe('create_pos_sale_atomic');
    expect(state.rpcCalls[0].args.p_items).toEqual([
      { product_id: 'prod-cat-1', quantity: 1, entry_method: 'manual_lookup' },
      { product_id: null, is_misc: true, product_name: 'Gift Wrap Bag', price: 50, quantity: 1, entry_method: 'manual_lookup' },
    ]);
    expect(created.items[1]).toMatchObject({
      id: 'MISC-sale-1-1',
      product_id: null,
      name: 'Gift Wrap Bag',
      price: 50,
      isMisc: true,
      sku: 'MISC',
    });
  });

  it('scopes candidate fulfillment nodes by country and resolves sibling warehouse stock by SKU', async () => {
    state.sitesSingleResponse = {
      id: 'store-et-1',
      country: 'ET',
      fulfillment_strategy: 'NEAREST',
      latitude: 9.0,
      longitude: 38.7,
    };
    state.candidateSitesResponse = [
      { id: 'wh-et-1', country: 'ET', latitude: 9.01, longitude: 38.71, type: 'Warehouse', is_fulfillment_node: true, status: 'Active' },
      { id: 'wh-ke-1', country: 'KE', latitude: -1.29, longitude: 36.82, type: 'Warehouse', is_fulfillment_node: true, status: 'Active' },
    ];
    state.productsResponse = [
      { id: 'prod-wh-et-coffee', sku: 'ET-COF-500', site_id: 'wh-et-1', stock: 25, status: 'active', approval_status: 'approved' },
      { id: 'prod-wh-ke-coffee', sku: 'ET-COF-500', site_id: 'wh-ke-1', stock: 500, status: 'active', approval_status: 'approved' },
    ];

    const plan = await salesService.calculateFulfillmentPlan('store-et-1', [
      { id: 'prod-store-et-coffee', sku: 'ET-COF-500', name: 'Coffee 500g', quantity: 3 },
      { id: 'MISC-99', sku: 'MISC', name: 'Box Packing Fee', quantity: 1, isMisc: true },
    ]);

    expect(state.sitesFilters).toContainEqual({ op: 'eq', col: 'country', val: 'ET' });
    expect(state.productsFilters).toContainEqual({ op: 'in', col: 'site_id', val: ['wh-et-1'] });
    expect(state.productsFilters).toContainEqual({ op: 'in', col: 'sku', val: ['ET-COF-500'] });
    expect(plan).toHaveLength(1);
    expect(plan[0].items).toEqual([
      {
        productId: 'prod-wh-et-coffee',
        sku: 'ET-COF-500',
        name: 'Coffee 500g',
        quantity: 3,
        sourceSiteId: 'wh-et-1',
      },
      {
        productId: 'MISC-99',
        sku: 'MISC',
        name: 'Box Packing Fee',
        quantity: 1,
        sourceSiteId: 'store-et-1',
      },
    ]);
  });

  it('supports SPLIT strategy using country-scoped sibling warehouse SKU matches', async () => {
    state.sitesSingleResponse = {
      id: 'store-ke-1',
      country: 'KE',
      fulfillment_strategy: 'SPLIT',
      latitude: -1.29,
      longitude: 36.82,
    };
    state.candidateSitesResponse = [
      { id: 'wh-ke-near', country: 'KE', latitude: -1.30, longitude: 36.83, type: 'Warehouse', is_fulfillment_node: true, status: 'Active' },
      { id: 'wh-ke-far', country: 'KE', latitude: -4.04, longitude: 39.66, type: 'Warehouse', is_fulfillment_node: true, status: 'Active' },
    ];
    state.productsResponse = [
      { id: 'prod-ke-near-oil', sku: 'KE-OIL-5L', site_id: 'wh-ke-near', stock: 10, status: 'active', approval_status: 'approved' },
      { id: 'prod-ke-near-tea', sku: 'KE-TEA-50G', site_id: 'wh-ke-near', stock: 1, status: 'active', approval_status: 'approved' },
      { id: 'prod-ke-far-tea', sku: 'KE-TEA-50G', site_id: 'wh-ke-far', stock: 30, status: 'active', approval_status: 'approved' },
    ];

    const plan = await salesService.calculateFulfillmentPlan('store-ke-1', [
      { id: 'store-oil', sku: 'KE-OIL-5L', name: 'Cooking Oil 5L', quantity: 2 },
      { id: 'store-tea', sku: 'KE-TEA-50G', name: 'Tea Leaves 50g', quantity: 5 },
    ]);

    expect(plan).toHaveLength(2);
    expect(plan.every(p => p.isSplit)).toBe(true);
    expect(plan.flatMap(p => p.items)).toEqual([
      { productId: 'prod-ke-near-oil', sku: 'KE-OIL-5L', name: 'Cooking Oil 5L', quantity: 2, sourceSiteId: 'wh-ke-near' },
      { productId: 'prod-ke-far-tea', sku: 'KE-TEA-50G', name: 'Tea Leaves 50g', quantity: 5, sourceSiteId: 'wh-ke-far' },
    ]);
  });
});
