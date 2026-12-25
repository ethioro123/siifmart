import { fulfillmentReturnsService } from './fulfillment-returns.service';
import { supabase } from '../lib/supabase';
import type { SaleRecord, FulfillmentPlan, CartItem, ReturnSubmissionOptions } from '../types';
import { productsService } from './products.service';
import { wmsJobsService, generateReadableJobNumber } from './wms-jobs.service';
import { customersService } from './customers.service';
import { getOrCreateTerminalKey } from '../utils/terminalIdentity';
import { APP_VERSION } from '../lib/app-version';
function mapSaleRow(s: any): any {
    const isCountAggregate = Array.isArray(s.sale_items) && s.sale_items[0]?.count !== undefined;
    const hasFullItems = Array.isArray(s.sale_items) && !isCountAggregate;
    return {
        ...s,
        siteId: s.site_id,
        date: s.sale_date,
        method: s.payment_method,
        amountTendered: s.amount_tendered,
        cashierName: s.cashier_name,
        cashierId: s.cashier_id,
        shiftId: s.shift_id,
        customerId: s.customer_id,
        receiptNumber: s.receipt_number,
        offlineReceiptNumber: s.offline_receipt_number || undefined,
        offline_receipt_number: s.offline_receipt_number || undefined,
        mobilePaymentChannel: s.mobile_payment_channel,
        mobileTransactionRef: s.mobile_transaction_ref,
        customerPhone: s.customer_phone,
        customerName: s.customers?.name,
        itemCount: Array.isArray(s.sale_items)
            ? (isCountAggregate ? Number(s.sale_items[0].count) : s.sale_items.length)
            : (s.itemCount ?? 0),
        type: s.type || 'In-Store',
        items: hasFullItems
            ? s.sale_items.map((i: any) => ({
                ...i,
                id: i.product_id || i.id,
                productId: i.product_id || i.id,
                name: i.product_name || i.name || 'Item',
                price: Number(i.price ?? i.sale_price ?? i.unit_price ?? 0),
                quantity: Number(i.quantity ?? 1),
                costPrice: i.cost_price ?? i.costPrice,
                sku: i.products?.sku || i.sku || (!i.product_id ? 'MISC' : undefined),
                category: i.products?.category || i.category,
                entryMethod: (i.entry_method || i.entryMethod) === 'scanned' ? 'scanned' : 'manual_lookup',
                ...(i.product_id ? {} : { isMisc: true })
            }))
            : []
    };
}

export const salesService = {
    async getAll(siteId?: string, limit: number = 25, offset: number = 0, filters?: any) {
        // RULE 10: Lazy loading — list views default to receipt header columns only.
        // Nested sale_items and deep product joins are loaded on-demand via getById().
        const selectFields = filters?.forecast
            ? 'id,site_id,sale_date,status,country_code,sale_items(product_id,product_name,quantity,price,products(sku))'
            : filters?.includeItems
            ? '*, sale_items(*, products(category)), customers!left(*)'
            : 'id, site_id, customer_id, sale_date, subtotal, tax, total, payment_method, status, amount_tendered, change, cashier_name, cashier_id, shift_id, receipt_number, offline_receipt_number, fulfillment_status, release_status, country_code, currency, created_at, mobile_payment_channel, mobile_transaction_ref, customer_phone, sale_items(count), customers!left(name)';

        let query = supabase
            .from('sales')
            .select(selectFields, { count: 'exact' });

        if (filters?.siteIds && Array.isArray(filters.siteIds)) {
            if (filters.siteIds.length === 0) return { data: [], count: 0 };
            query = query.in('site_id', filters.siteIds);
        } else if (siteId) {
            query = query.eq('site_id', siteId);
        }

        // Apply Filters
        if (filters) {
            if (filters.status && filters.status !== 'All') {
                query = query.eq('status', filters.status);
            }
            if (filters.countryCode) {
                query = query.eq('country_code', filters.countryCode.toUpperCase());
            }
            if (filters.method && filters.method !== 'All') {
                query = query.eq('payment_method', filters.method);
            }
            if (filters.startDate) {
                query = query.gte('sale_date', filters.startDate);
            }
            if (filters.endDate) {
                query = query.lte('sale_date', `${filters.endDate}T23:59:59`);
            }
            if (filters.search) {
                const term = String(filters.search).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                const clauses = [
                    `receipt_number.ilike."%${term}%"`,
                    `offline_receipt_number.ilike."%${term}%"`,
                    `cashier_name.ilike."%${term}%"`,
                    `customers.name.ilike."%${term}%"`
                ];
                if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(filters.search))) {
                    clauses.push(`id.eq.${filters.search}`);
                }
                query = query.or(clauses.join(','));
            }
        }

        // Apply Sort and Pagination
        query = query
            .order('sale_date', { ascending: false }).order('id')
            .range(offset, offset + limit - 1);

        const { data, error, count } = await query;
        if (error) throw error;
        return { data: data.map(mapSaleRow), count: count || 0 };
    },

    async getById(id: string) {
        const { data, error } = await supabase
            .from('sales')
            .select('*, sale_items(*, products(category)), customers(*)')
            .eq('id', id)
            .single();

        if (error) throw error;
        return mapSaleRow(data);
    },

    async create(sale: Omit<SaleRecord, 'created_at' | 'updated_at'> & { pointsRedeemed?: number }, items: any[], discountCodeId?: string | null) {
        const { data, error } = await supabase.rpc('create_pos_sale_atomic', {
            p_sale: {
                manual_payment_verified: (sale as SaleRecord & {manualPaymentVerified?: boolean}).manualPaymentVerified === true,
                id: sale.id,
                site_id: sale.siteId,
                shift_id: sale.shiftId,
                customer_id: sale.customerId,
                points_redeemed: sale.pointsRedeemed || 0,
                payment_method: sale.method,
                amount_tendered: sale.amountTendered,
                total: sale.total,
                type: sale.type,
                receipt_number: sale.receiptNumber,
                offline_receipt_number: sale.offlineReceiptNumber || sale.offline_receipt_number,
                mobile_payment_channel: sale.mobilePaymentChannel, mobile_transaction_ref: sale.mobileTransactionRef, customer_phone: sale.customerPhone,
                discount_code_id: discountCodeId || null,
                terminal_id: sale.terminalId || getOrCreateTerminalKey(),
                client_version: sale.clientVersion || APP_VERSION,
                sync_origin: sale.syncOrigin || 'online'
            },
            p_items: items.map(item => {
                const rawId = item.productId || item.id;
                const isMisc = item.isMisc === true
                    || item.sku === 'MISC'
                    || String(rawId || '').toUpperCase().startsWith('MISC-');
                if (isMisc) {
                    return {
                        product_id: null,
                        is_misc: true,
                        product_name: String(item.name || 'Miscellaneous Item').trim().slice(0, 120),
                        price: Number(item.price),
                        quantity: Number(item.quantity),
                        entry_method: 'manual_lookup',
                    };
                }
                return {
                    product_id: rawId,
                    quantity: item.quantity,
                    entry_method: item.entryMethod === 'scanned' ? 'scanned' : 'manual_lookup'
                };
            })
        });

        if (error) throw error;
        if (!data) throw new Error('Sale RPC returned no result');

        const result = data as any;
        const itemsWithSaleId = (Array.isArray(result.items) ? result.items : []).map((item: any, index: number) => ({
            id: item.product_id || `MISC-${result.id}-${index}`,
            product_id: item.product_id ?? null,
            product_name: item.product_name,
            name: item.product_name,
            quantity: item.quantity,
            price: item.price,
            cost_price: item.cost_price ?? 0,
            costPrice: item.cost_price ?? 0,
            entryMethod: item.entry_method === 'scanned' ? 'scanned' : 'manual_lookup',
            ...(item.is_misc || !item.product_id ? { isMisc: true, sku: 'MISC' } : {})
        }));

        // The sale RPC posts store stock atomically; delivery stock remains owned by WMS picking.

        return {
            ...result,
            id: result.id,
            siteId: result.site_id,
            customerId: result.customer_id,
            date: result.sale_date,
            subtotal: result.subtotal,
            tax: result.tax,
            total: result.total,
            method: result.payment_method,
            status: result.status,
            amountTendered: result.amount_tendered,
            change: result.change,
            cashierName: result.cashier_name,
            cashierId: result.cashier_id,
            shiftId: result.shift_id,
            receiptNumber: result.receipt_number,
            offlineReceiptNumber: result.offline_receipt_number || undefined,
            offline_receipt_number: result.offline_receipt_number || undefined,
            items: itemsWithSaleId
        };
    },

    async refund(
        id: string,
        items: Array<{product_id:string;quantity:number;reason?:string;condition?:string;action?:string}>,
        _refundAmount: number,
        requestId?:string,
        options?: ReturnSubmissionOptions
    ) {
        return fulfillmentReturnsService.requestByProduct(id,items,requestId,options);
    },

    async update(id: string, updates: Partial<SaleRecord>) {
        if (Object.keys(updates).length) throw new Error('Use the verified sale or warehouse command for changes');
        return this.getById(id);
    },

    async getTodaySales(siteId?: string, countryCode?: string, limit: number = 200) {
        const today = new Date().toISOString().split('T')[0];
        const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 500);
        const todaySaleColumns = 'id, site_id, customer_id, sale_date, subtotal, tax, total, payment_method, status, amount_tendered, change, cashier_name, cashier_id, shift_id, receipt_number, offline_receipt_number, fulfillment_status, release_status, country_code, currency, discount_code_id, discount_amount, rounding_adjustment, mobile_payment_channel, mobile_transaction_ref, customer_phone, created_at';

        let query = supabase
            .from('sales')
            .select(todaySaleColumns)
            .gte('sale_date', today)
            .order('sale_date', { ascending: false })
            .limit(safeLimit);

        if (siteId) {
            query = query.eq('site_id', siteId);
        }
        if (countryCode) {
            query = query.eq('country_code', countryCode.toUpperCase());
        }

        const { data, error } = await query;
        if (error) throw error;
        return data;
    },

    async calculateFulfillmentPlan(requestingSiteId: string, cart: any[]): Promise<FulfillmentPlan[]> {
        // 1. Fetch requesting site strategy & country boundary
        const { data: requestingSite, error: siteError } = await supabase
            .from('sites')
            .select('id, country, fulfillment_strategy, latitude, longitude')
            .eq('id', requestingSiteId)
            .single();

        if (siteError) throw siteError;

        const strategy = requestingSite.fulfillment_strategy || 'NEAREST';
        const siteCountry = String(requestingSite.country || '').trim().toUpperCase();
        const isMiscCartItem = (item: any) => item?.isMisc === true
            || item?.sku === 'MISC'
            || String(item?.id || item?.productId || '').toUpperCase().startsWith('MISC-');

        if (strategy === 'LOCAL_ONLY' || !siteCountry) {
            return [{
                siteId: requestingSiteId,
                isSplit: false,
                strategy: (strategy === 'LOCAL_ONLY' ? 'LOCAL_ONLY' : strategy) as any,
                items: cart.map((i: any) => ({
                    productId: i.id || i.productId,
                    sku: i.sku || 'UNK',
                    name: i.name,
                    quantity: i.quantity,
                    sourceSiteId: requestingSiteId
                }))
            }];
        }

        // 2. Fetch active candidate nodes strictly within the requesting site's country
        const { data: candidates, error: candError } = await supabase
            .from('sites')
            .select('id, country, latitude, longitude, type, is_fulfillment_node, status')
            .eq('status', 'Active')
            .eq('country', siteCountry)
            .or('type.eq.Warehouse,is_fulfillment_node.eq.true');

        if (candError) throw candError;

        const getDistance = (lat1?: number, lon1?: number, lat2?: number, lon2?: number): number => {
            if (!lat1 || !lon1 || !lat2 || !lon2) return 99999;
            const R = 6371;
            const dLat = (lat2 - lat1) * (Math.PI / 180);
            const dLon = (lon2 - lon1) * (Math.PI / 180);
            const a =
                Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            return R * c;
        };

        const sortedCandidates = (candidates || [])
            .filter((wh: any) => String(wh.country || '').trim().toUpperCase() === siteCountry)
            .map((wh: any) => ({
                ...wh,
                distance: getDistance(requestingSite.latitude, requestingSite.longitude, wh.latitude, wh.longitude)
            }))
            .sort((a: any, b: any) => a.distance - b.distance);

        // 3. Batch-load sibling warehouse stock by SKU (since each facility has distinct product UUIDs)
        const catalogItems = cart.filter((i: any) => !isMiscCartItem(i));
        const candidateIds = sortedCandidates.map((c: any) => c.id);
        const cartSkus = Array.from(new Set(
            catalogItems
                .map((i: any) => i.sku)
                .filter((sku: any): sku is string => typeof sku === 'string' && sku.trim().length > 0 && sku !== 'UNK')
        ));

        const stockBySiteSku = new Map<string, Map<string, { id: string; stock: number }>>();
        const stockBySiteId = new Map<string, Map<string, { id: string; stock: number }>>();

        if (candidateIds.length > 0 && cartSkus.length > 0) {
            const { data: siblingStockRows } = await supabase
                .from('products')
                .select('id, sku, site_id, stock, status, approval_status')
                .in('site_id', candidateIds)
                .in('sku', cartSkus);

            for (const row of siblingStockRows || []) {
                const status = String(row.status || '').toLowerCase();
                const approval = String(row.approval_status || 'approved').toLowerCase();
                if (status === 'archived' || ['rejected', 'pending', 'draft'].includes(approval)) continue;
                if (!stockBySiteSku.has(row.site_id)) stockBySiteSku.set(row.site_id, new Map());
                if (row.sku) stockBySiteSku.get(row.site_id)!.set(row.sku, { id: row.id, stock: Number(row.stock || 0) });
                if (!stockBySiteId.has(row.site_id)) stockBySiteId.set(row.site_id, new Map());
                stockBySiteId.get(row.site_id)!.set(row.id, { id: row.id, stock: Number(row.stock || 0) });
            }
        }

        const resolveSiteStock = (siteId: string, item: any): { matchedProductId: string; available: boolean } => {
            if (isMiscCartItem(item)) return { matchedProductId: item.id || item.productId, available: true };
            const bySku = item.sku ? stockBySiteSku.get(siteId)?.get(item.sku) : undefined;
            const byId = !bySku ? stockBySiteId.get(siteId)?.get(item.id || item.productId) : undefined;
            const match = bySku || byId;
            if (!match) return { matchedProductId: item.id || item.productId, available: false };
            return {
                matchedProductId: match.id,
                available: match.stock >= Number(item.quantity || 0)
            };
        };

        const plan: FulfillmentPlan[] = [];

        if (strategy === 'NEAREST' || strategy === 'MANUAL') {
            let bestWhId = requestingSiteId;
            for (const cand of sortedCandidates) {
                const allItemsAvailable = catalogItems.every((item: any) => resolveSiteStock(cand.id, item).available);
                if (allItemsAvailable && catalogItems.length > 0) {
                    bestWhId = cand.id;
                    break;
                }
            }

            plan.push({
                siteId: requestingSiteId,
                isSplit: false,
                strategy: strategy as any,
                items: cart.map((i: any) => {
                    const isMisc = isMiscCartItem(i);
                    const resolved = !isMisc && bestWhId !== requestingSiteId
                        ? resolveSiteStock(bestWhId, i)
                        : { matchedProductId: i.id || i.productId };
                    return {
                        productId: resolved.matchedProductId,
                        sku: i.sku || 'UNK',
                        name: i.name,
                        quantity: i.quantity,
                        sourceSiteId: isMisc ? requestingSiteId : bestWhId
                    };
                })
            });
        } else if (strategy === 'SPLIT') {
            const siteMap = new Map<string, any[]>();

            for (const item of cart) {
                const isMisc = isMiscCartItem(item);
                let foundSource = false;
                if (!isMisc) {
                    for (const cand of sortedCandidates) {
                        const resolved = resolveSiteStock(cand.id, item);
                        if (resolved.available) {
                            const existing = siteMap.get(cand.id) || [];
                            siteMap.set(cand.id, [...existing, {
                                productId: resolved.matchedProductId,
                                sku: item.sku || 'UNK',
                                name: item.name,
                                quantity: item.quantity,
                                sourceSiteId: cand.id
                            }]);
                            foundSource = true;
                            break;
                        }
                    }
                }
                if (!foundSource) {
                    const existing = siteMap.get(requestingSiteId) || [];
                    siteMap.set(requestingSiteId, [...existing, {
                        productId: item.id || item.productId,
                        sku: item.sku || 'UNK',
                        name: item.name,
                        quantity: item.quantity,
                        sourceSiteId: requestingSiteId
                    }]);
                }
            }

            siteMap.forEach((items) => {
                plan.push({
                    siteId: requestingSiteId,
                    isSplit: siteMap.size > 1,
                    strategy: 'SPLIT',
                    items
                });
            });
        }

        return plan;
    },

    async releaseOrder(saleId: string, sourceSiteId: string) {
        const { data, error } = await supabase.rpc('release_sale_to_picking', { p_sale: saleId, p_source: sourceSiteId });
        if (error) throw error;
        if (!data?.saved || data.saleId !== saleId || !data.jobId) throw new Error('Picking release confirmation is missing');
        return data as { saved: true; saleId: string; jobId: string };
    }
};
