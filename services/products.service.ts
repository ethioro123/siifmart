import { supabase } from '../lib/supabase';
import type { Product } from '../types';
import { _mapProduct, _calculateStatus } from './products/products-helpers';
import { handleAutoReplenish } from './products/products-replenish';
import {
    createProduct,
    updateProduct,
    deleteProduct,
    cascadeDeleteProduct,
    clearLocationForEmptyProducts,
    deleteGhostPlaceholders,
    updatePriceBySku
} from './products/products-mutations';
import { ensureTransferReceiptProduct } from './products/products-transfer-receipt';

export const PRODUCT_SELECT_COLUMNS: string = 'id,site_id,name,sku,category,price,cost_price,sale_price,is_on_sale,stock,status,location,expiry_date,batch_number,shelf_position,competitor_price,sales_velocity,image,created_at,updated_at,barcode,barcode_type,brand,size,unit,pack_quantity,approval_status,barcodes,price_updated_at,old_price,product_id,custom_attributes,description,min_stock,max_stock,pos_received_at,pos_received_by';

export const productsService = {
    // Re-export helper methods for backward compatibility / context usages
    _mapProduct,
    _calculateStatus,
    handleAutoReplenish,
    updatePriceBySku,
    ensureTransferReceiptProduct,

    async getAll(siteId?: string, limit?: number, offset?: number, filters?: any, sort?: { key: string, direction: 'asc' | 'desc' }, includeExactCount: boolean = true) {
        let query = supabase
            .from(filters?.inventorySummary ? 'inventory_product_summary' : 'products')
            .select(filters?.forecast ? 'id,site_id,name,sku,category,price,cost_price,stock,status,expiry_date,min_stock,max_stock,pack_quantity,unit,size,brand,custom_attributes' : PRODUCT_SELECT_COLUMNS + (filters?.inventorySummary ? ',location_stock,location_count' : ''), includeExactCount ? { count: 'exact' } : undefined);

        if (filters?.inventorySummary) {
            query = query.eq('country_code', filters.country);
            query = filters.status === 'Archived' ? query.eq('status', 'archived') : query.neq('status', 'archived');
        }
        if (sort && sort.key) {
            let column = sort.key;
            if (sort.key === 'createdAt') column = 'created_at';
            else if (sort.key === 'costPrice') column = 'cost_price';
            else if (sort.key === 'salePrice') column = 'sale_price';
            else if (sort.key === 'siteId') column = 'site_id';
            else if (sort.key === 'assetValue') column = 'cost_price';
            else if (sort.key === 'abc') column = 'price';
            query = query.order(column, { ascending: sort.direction === 'asc' });
        } else {
            query = query.order('created_at', { ascending: false });
        }

        if (filters?.siteIds && Array.isArray(filters.siteIds)) {
            if (filters.siteIds.length === 0) return { data: [], count: 0 };
            query = query.in('site_id', filters.siteIds);
        } else if (siteId && siteId !== 'All') {
            query = query.eq('site_id', siteId);
        }

        if (filters) {
            if (filters.search) {
                const cleanSearch = filters.search.trim().replace(/['"\\]/g, '');
                if (cleanSearch) {
                    query = query.or(`name.ilike.%${cleanSearch}%,sku.ilike.%${cleanSearch}%,${filters?.inventorySummary ? 'location_search' : 'location'}.ilike.%${cleanSearch}%,barcode.ilike.%${cleanSearch}%,brand.ilike.%${cleanSearch}%`);
                }
            }
            if (filters.category && filters.category !== 'All') {
                query = query.eq('category', filters.category);
            }
            if (filters.brand && filters.brand !== 'All' && filters.brand.trim() !== '') {
                query = query.ilike('brand', `%${filters.brand.trim()}%`);
            }
            if (filters.minPrice !== undefined && filters.minPrice !== '' && !isNaN(Number(filters.minPrice))) {
                query = query.gte('price', Number(filters.minPrice));
            }
            if (filters.maxPrice !== undefined && filters.maxPrice !== '' && !isNaN(Number(filters.maxPrice))) {
                query = query.lte('price', Number(filters.maxPrice));
            }
            if (filters.minStock !== undefined && filters.minStock !== '' && !isNaN(Number(filters.minStock))) {
                query = query.gte('stock', Number(filters.minStock));
            }
            if (filters.maxStock !== undefined && filters.maxStock !== '' && !isNaN(Number(filters.maxStock))) {
                query = query.lte('stock', Number(filters.maxStock));
            }
            if (filters.locationStatus === 'missing') {
                query = query.or('location.is.null,location.eq.');
            } else if (filters.locationStatus === 'assigned') {
                query = query.not('location', 'is', null).neq('location', '');
            }
            if (filters.approvalStatus && filters.approvalStatus !== 'All') {
                query = query.eq('approval_status', filters.approvalStatus);
            }
            if (filters.hasBarcode === 'with_barcode') {
                query = query.not('barcode', 'is', null).neq('barcode', '');
            } else if (filters.hasBarcode === 'no_barcode') {
                query = query.or('barcode.is.null,barcode.eq.');
            }
            if (filters.stockHealth && filters.stockHealth !== 'All') {
                if (filters.stockHealth === 'out_of_stock') query = query.lte('stock', 0);
                else if (filters.stockHealth === 'low_stock') query = query.or('status.eq.low_stock,and(stock.gt.0,stock.lte.10)');
                else if (filters.stockHealth === 'in_stock') query = query.gt('stock', 0);
                else if (filters.stockHealth === 'overstocked') query = query.gte('stock', 100);
            } else if (filters.status && filters.status !== 'All') {
                if (filters.status === 'Active' || filters.status === 'In Stock') query = query.gt('stock', 0);
                else if (filters.status === 'Low Stock') query = query.or('status.eq.low_stock,and(stock.gt.0,stock.lte.10)');
                else if (filters.status === 'Out of Stock') query = query.lte('stock', 0);
                else if (filters.status === 'Archived') query = query.eq('status', 'archived');
            } else if (!filters.includeArchived) {
                query = query.neq('status', 'archived');
            }
        } else {
            query = query.neq('status', 'archived');
        }

        if (limit) {
            const from = offset || 0;
            const to = from + limit - 1;
            query = query.range(from, to);
        }

        const { data, error, count } = await query;
        if (error) throw error;

        const mappedData = (data as unknown as Record<string, unknown>[]).map((p) => this._mapProduct(filters?.inventorySummary ? { ...p, stock: Number(p.location_stock), inventorySummary: { stock: Number(p.stock), locationCount: Number(p.location_count) } } : p));
        return { data: mappedData, count: count || 0 };
    },

    async getInventory(siteId: string | undefined, country: string, limit = 25, offset = 0, filters: Record<string, unknown> = {}, sort?: { key: string; direction: 'asc' | 'desc' }) {
        if (!/^[A-Z]{2}$/.test(country)) throw new Error('Active country required');
        if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) throw new Error('Bounded inventory page required');
        return this.getAll(siteId, limit, offset, { ...filters, forecast: false, inventorySummary: true, country }, sort);
    },

    async getMetrics(siteId?: string, countryCode?: string) {
        const { data, error } = await supabase.rpc('get_inventory_metrics', {
            p_site_id: siteId && siteId !== 'All' ? siteId : null,
            p_country_code: countryCode || null
        });
        if (error) throw error;
        return data;
    },

    async getFinancialMetrics(siteId?: string, startDate?: string, endDate?: string, countryCode?: string) {
        const { data, error } = await supabase.rpc('get_financial_metrics', {
            p_site_id: siteId && siteId !== 'All' ? siteId : null,
            p_start_date: startDate,
            p_end_date: endDate,
            p_country_code: countryCode || 'ET'
        });
        if (error) throw error;
        return data;
    },

    async getByBarcode(barcode: string, siteId?: string) {
        let query = supabase.from('products').select(PRODUCT_SELECT_COLUMNS);
        if (siteId) {
            query = query.eq('site_id', siteId);
        }
        const { data, error } = await query.or(`barcode.eq.${barcode},barcodes.cs.{${barcode}}`);
        if (error) throw error;
        return data.map((p: any) => this._mapProduct(p));
    },

    async search(term: string, siteId?: string, limit: number = 20) {
        let query = supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .or(`name.ilike.%${term}%,sku.ilike.%${term}%`)
            .limit(limit);

        if (siteId) {
            query = query.eq('site_id', siteId);
        }

        const { data, error } = await query;
        if (error) throw error;
        return data.map((p: any) => this._mapProduct(p));
    },

    async getById(id: string, siteId?: string) {
        let query = supabase.from('products').select(PRODUCT_SELECT_COLUMNS).eq('id', id);
        if (siteId) {
            query = query.eq('site_id', siteId);
        }
        const { data, error } = await query.single();
        if (error) throw error;
        return this._mapProduct(data);
    },

    async getBySKU(sku: string, siteId?: string) {
        if (!sku) return null;
        const cleanSku = sku.replace(/[-\s]/g, '').toUpperCase();
        let query = supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .or(`sku.eq.${sku},sku.eq.${cleanSku}`);
        if (siteId) {
            query = query.eq('site_id', siteId);
        }
        query = query.order('stock', { ascending: false }).limit(1);
        const { data, error } = await query.maybeSingle();
        if (error) throw error;
        return data ? this._mapProduct(data) : null;
    },

    async getBySkuAndLocation(sku: string, location: string, siteId: string) {
        if (!sku) return null;
        const cleanSku = sku.replace(/[-\s]/g, '').toUpperCase();
        const { data, error } = await supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .or(`sku.eq.${sku},sku.eq.${cleanSku}`)
            .eq('site_id', siteId)
            .ilike('location', location)
            .order('stock', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (error) throw error;
        return data ? this._mapProduct(data) : null;
    },

    async findAllBySKU(sku: string, siteIds?: string[]) {
        if (!sku || sku === 'N/A' || sku === 'TEMP') return [];
        let query = supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .ilike('sku', sku.trim());

        if (siteIds && siteIds.length > 0) {
            query = query.in('site_id', siteIds);
        }

        const { data, error } = await query;

        if (error) throw error;
        return data.map(p => this._mapProduct(p));
    },

    async updatePricesBySKU(sku: string, updates: { price: number; costPrice?: number; salePrice?: number; isOnSale?: boolean }, siteIds?: string[]) {
        if (!sku || sku === 'N/A') throw new Error('Cannot sync prices for products without a valid SKU');
        const targets = await this.findAllBySKU(sku, siteIds);
        if (targets.length === 0) {
            console.warn(`⚠️ Global Sync: No products found for SKU "${sku}".`);
            return [];
        }
        const updatePromises = targets.map(p => this.update(p.id, updates));
        const results = await Promise.all(updatePromises);
        return results;
    },

    async updatePrice(id: string, newPrice: number) {
        const { data: current, error: fetchError } = await supabase
            .from('products')
            .select('price, sale_price, is_on_sale')
            .eq('id', id)
            .single();

        if (fetchError) throw fetchError;

        const oldEffectivePrice = current.is_on_sale && Number(current.sale_price) > 0 ? Number(current.sale_price) : Number(current.price);
        const newEffectivePrice = current.is_on_sale && Number(current.sale_price) > 0 ? Number(current.sale_price) : newPrice;
        const updates: Record<string, number | string> = { price: newPrice };
        if (oldEffectivePrice !== newEffectivePrice) {
            updates.old_price = oldEffectivePrice;
            updates.price_updated_at = new Date().toISOString();
        }

        const { data, error } = await supabase
            .from('products')
            .update(updates)
            .eq('id', id)
            .select(PRODUCT_SELECT_COLUMNS)
            .single();

        if (error) throw error;
        return this._mapProduct(data);
    },

    async getLowStock(threshold: number = 10, siteId?: string) {
        let query = supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .lte('stock', threshold)
            .order('stock', { ascending: true });

        if (siteId) {
            query = query.eq('site_id', siteId);
        }

        const { data, error } = await query;
        if (error) throw error;
        return data;
    },

    async getLowStockAcrossSites() {
        const { data, error } = await supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .not('status', 'eq', 'archived');

        if (error) throw error;
        return data
            .map(p => this._mapProduct(p))
            .filter(p => p.stock < (p.minStock || 10));
    },

    async getWarehouseStock(sku: string) {
        const { data, error } = await supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .eq('sku', sku)
            .gt('stock', 0);

        if (error) throw error;
        return data.map((p: any) => this._mapProduct(p));
    },

    async getNetworkDistribution(params: { sku?: string; name?: string }, siteIds: string[], limit = 100): Promise<Product[]> {
        if (!Array.isArray(siteIds) || siteIds.length === 0) return [];
        const sku = (params.sku || '').trim();
        const name = (params.name || '').trim();
        if (!sku && !name) return [];

        const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
        let query = supabase
            .from('products')
            .select(PRODUCT_SELECT_COLUMNS)
            .in('site_id', siteIds)
            .neq('status', 'archived');

        if (sku && sku !== 'N/A') {
            query = query.eq('sku', sku);
        } else {
            query = query.eq('name', name);
        }

        const { data, error } = await query.limit(safeLimit);
        if (error) throw error;
        return ((data || []) as unknown as Record<string, unknown>[]).map((p) => this._mapProduct(p));
    },

    // Mutations - delegating implementation
    create: createProduct,
    createReceivingPlaceholder: (product: Parameters<typeof createProduct>[0]) => createProduct(product, 'lookup-only'),
    update: updateProduct,
    delete: deleteProduct,
    cascadeDelete: cascadeDeleteProduct,
    clearLocationForEmptyProducts,
    deleteGhostPlaceholders,
};
