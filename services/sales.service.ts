import { fulfillmentReturnsService } from './fulfillment-returns.service';
import { supabase } from '../lib/supabase';
import type { SaleRecord, FulfillmentPlan, FulfillmentStrategy, ReturnSubmissionOptions, PaymentMethod } from '../types';
import { getOrCreateTerminalKey } from '../utils/terminalIdentity';
import { APP_VERSION } from '../lib/app-version';
import {
    SALE_LIST_COLUMNS,
    SALE_DETAIL_COLUMNS,
    SALE_FORECAST_COLUMNS,
    mapSaleRow,
    type SalesQueryFilters,
    type RawSaleRow,
    type SaleItemInput,
    type CreateSaleRpcResult,
    type FulfillmentCartItem,
    type FulfillmentSiteCandidate,
} from './sales.mapper';

export { SALE_LIST_COLUMNS, SALE_DETAIL_COLUMNS, type SalesQueryFilters };

export const salesService = {
    async getAll(siteId?: string, limit: number = 25, offset: number = 0, filters?: SalesQueryFilters) {
        // RULE 10: Lazy loading — list views default to receipt header columns only.
        // Nested sale_items and deep product joins are loaded on-demand via getById().
        const selectFields = filters?.forecast
            ? SALE_FORECAST_COLUMNS
            : filters?.includeItems
            ? SALE_DETAIL_COLUMNS
            : SALE_LIST_COLUMNS;

        let query = supabase
            .from('sales')
            .select(selectFields, { count: 'exact' });

        if (filters?.siteIds && Array.isArray(filters.siteIds)) {
            if (filters.siteIds.length === 0) return { data: [], count: 0 };
            query = query.in('site_id', filters.siteIds);
        } else if (siteId) {
            query = query.eq('site_id', siteId);
        }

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
                const endBound = filters.endDate.includes('T')
                    ? filters.endDate
                    : `${filters.endDate}T23:59:59.999Z`;
                query = query.lte('sale_date', endBound);
            }
            if (filters.search?.trim()) {
                const trimmed = filters.search.trim();
                const term = trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                // Build OR clauses on sales columns only (PostgREST rejects foreign columns inside parent .or()).
                const clauses = [
                    `receipt_number.ilike."%${term}%"`,
                    `offline_receipt_number.ilike."%${term}%"`,
                    `cashier_name.ilike."%${term}%"`
                ];
                if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed)) {
                    clauses.push(`id.eq.${trimmed}`);
                }
                const { data: matchedCustomers, error: customerLookupError } = await supabase
                    .from('customers')
                    .select('id')
                    .ilike('name', `%${trimmed}%`)
                    .limit(25);
                if (!customerLookupError && Array.isArray(matchedCustomers) && matchedCustomers.length > 0) {
                    const ids = matchedCustomers.map((c) => String(c.id)).filter(Boolean);
                    if (ids.length > 0) {
                        clauses.push(`customer_id.in.(${ids.join(',')})`);
                    }
                }
                query = query.or(clauses.join(','));
            }
        }

        query = query
            .order('sale_date', { ascending: false }).order('id')
            .range(offset, offset + limit - 1);

        const { data, error, count } = await query;
        if (error) throw error;
        const rows = (data || []) as unknown as RawSaleRow[];
        return { data: rows.map(mapSaleRow), count: count || 0 };
    },

    async getById(id: string) {
        const { data, error } = await supabase
            .from('sales')
            .select(SALE_DETAIL_COLUMNS)
            .eq('id', id)
            .single();

        if (error) throw error;
        return mapSaleRow(data as unknown as RawSaleRow);
    },

    async create(
        sale: Omit<SaleRecord, 'created_at' | 'updated_at'> & { pointsRedeemed?: number },
        items: SaleItemInput[],
        discountCodeId?: string | null
    ) {
        const { data, error } = await supabase.rpc('create_pos_sale_atomic', {
            p_sale: {
                manual_payment_verified: (sale as SaleRecord & { manualPaymentVerified?: boolean }).manualPaymentVerified === true,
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
                mobile_payment_channel: sale.mobilePaymentChannel,
                mobile_transaction_ref: sale.mobileTransactionRef,
                customer_phone: sale.customerPhone,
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

        const result = data as CreateSaleRpcResult;
        const itemsWithSaleId = (Array.isArray(result.items) ? result.items : []).map((item, index) => ({
            id: item.product_id || `MISC-${result.id}-${index}`,
            product_id: item.product_id ?? null,
            product_name: item.product_name || item.name || 'Item',
            name: item.product_name || item.name || 'Item',
            quantity: Number(item.quantity ?? 1),
            price: Number(item.price ?? 0),
            cost_price: Number(item.cost_price ?? 0),
            costPrice: Number(item.cost_price ?? 0),
            entryMethod: item.entry_method === 'scanned' ? 'scanned' : 'manual_lookup',
            ...(item.is_misc || !item.product_id ? { isMisc: true, sku: 'MISC' } : {})
        }));

        return {
            id: result.id,
            siteId: result.site_id,
            site_id: result.site_id,
            customerId: result.customer_id ?? undefined,
            customer_id: result.customer_id ?? undefined,
            date: result.sale_date,
            created_at: result.created_at ?? undefined,
            subtotal: Number(result.subtotal ?? 0),
            tax: Number(result.tax ?? 0),
            total: Number(result.total ?? 0),
            method: (result.payment_method || 'Cash') as PaymentMethod,
            status: (result.status || 'Completed') as SaleRecord['status'],
            amountTendered: result.amount_tendered != null ? Number(result.amount_tendered) : undefined,
            change: result.change != null ? Number(result.change) : undefined,
            cashierName: result.cashier_name ?? undefined,
            cashierId: result.cashier_id ?? undefined,
            cashier_id: result.cashier_id ?? undefined,
            shiftId: result.shift_id ?? undefined,
            receiptNumber: result.receipt_number ?? undefined,
            offlineReceiptNumber: result.offline_receipt_number || undefined,
            offline_receipt_number: result.offline_receipt_number || undefined,
            fulfillmentStatus: (result.fulfillment_status ?? undefined) as SaleRecord['fulfillmentStatus'],
            release_status: (result.release_status ?? undefined) as SaleRecord['release_status'],
            countryCode: result.country_code ?? undefined,
            country_code: result.country_code ?? undefined,
            currency: result.currency ?? undefined,
            discountAmount: result.discount_amount != null ? Number(result.discount_amount) : undefined,
            discountCodeId: result.discount_code_id ?? undefined,
            roundingAdjustment: result.rounding_adjustment != null ? Number(result.rounding_adjustment) : undefined,
            mobilePaymentChannel: result.mobile_payment_channel ?? undefined,
            mobileTransactionRef: result.mobile_transaction_ref ?? undefined,
            customerPhone: result.customer_phone ?? undefined,
            type: result.type || 'In-Store',
            items: itemsWithSaleId
        };
    },

    async refund(
        id: string,
        items: Array<{ product_id: string; quantity: number; reason?: string; condition?: string; action?: string }>,
        _refundAmount: number,
        requestId?: string,
        options?: ReturnSubmissionOptions
    ) {
        return fulfillmentReturnsService.requestByProduct(id, items, requestId, options);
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

        if (siteId) query = query.eq('site_id', siteId);
        if (countryCode) query = query.eq('country_code', countryCode.toUpperCase());

        const { data, error } = await query;
        if (error) throw error;
        return data;
    },

    async calculateFulfillmentPlan(requestingSiteId: string, cart: FulfillmentCartItem[]): Promise<FulfillmentPlan[]> {
        const { data: requestingSite, error: siteError } = await supabase
            .from('sites')
            .select('id, country, fulfillment_strategy, latitude, longitude')
            .eq('id', requestingSiteId)
            .single();

        if (siteError) throw siteError;

        const strategy = (requestingSite.fulfillment_strategy || 'NEAREST') as FulfillmentStrategy;
        const siteCountry = String(requestingSite.country || '').trim().toUpperCase();
        const isMiscCartItem = (item: FulfillmentCartItem) => item.isMisc === true
            || item.sku === 'MISC'
            || String(item.id || item.productId || '').toUpperCase().startsWith('MISC-');

        if (strategy === 'LOCAL_ONLY' || !siteCountry) {
            return [{
                siteId: requestingSiteId,
                isSplit: false,
                strategy,
                items: cart.map((i) => ({
                    productId: i.id || i.productId || '',
                    sku: i.sku || 'UNK',
                    name: i.name,
                    quantity: i.quantity,
                    sourceSiteId: requestingSiteId
                }))
            }];
        }

        const { data: candidates, error: candError } = await supabase
            .from('sites')
            .select('id, country, latitude, longitude, type, is_fulfillment_node, status')
            .eq('status', 'Active')
            .eq('country', siteCountry)
            .or('type.eq.Warehouse,is_fulfillment_node.eq.true');

        if (candError) throw candError;

        const getDistance = (lat1?: number | null, lon1?: number | null, lat2?: number | null, lon2?: number | null): number => {
            if (!lat1 || !lon1 || !lat2 || !lon2) return 99999;
            const R = 6371;
            const dLat = (lat2 - lat1) * (Math.PI / 180);
            const dLon = (lon2 - lon1) * (Math.PI / 180);
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) ** 2;
            return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        };

        const sortedCandidates = ((candidates || []) as FulfillmentSiteCandidate[])
            .filter((wh) => String(wh.country || '').trim().toUpperCase() === siteCountry)
            .map((wh) => ({ ...wh, distance: getDistance(requestingSite.latitude, requestingSite.longitude, wh.latitude, wh.longitude) }))
            .sort((a, b) => (a.distance ?? 99999) - (b.distance ?? 99999));

        const catalogItems = cart.filter((i) => !isMiscCartItem(i));
        const candidateIds = sortedCandidates.map((c) => c.id);
        const cartSkus = Array.from(new Set(
            catalogItems
                .map((i) => i.sku)
                .filter((sku): sku is string => typeof sku === 'string' && sku.trim().length > 0 && sku !== 'UNK')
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

        const resolveSiteStock = (siteId: string, item: FulfillmentCartItem): { matchedProductId: string; available: boolean } => {
            const fallbackId = item.id || item.productId || '';
            if (isMiscCartItem(item)) return { matchedProductId: fallbackId, available: true };
            const bySku = item.sku ? stockBySiteSku.get(siteId)?.get(item.sku) : undefined;
            const byId = !bySku ? stockBySiteId.get(siteId)?.get(fallbackId) : undefined;
            const match = bySku || byId;
            if (!match) return { matchedProductId: fallbackId, available: false };
            return { matchedProductId: match.id, available: match.stock >= Number(item.quantity || 0) };
        };

        const plan: FulfillmentPlan[] = [];
        if (strategy === 'NEAREST' || strategy === 'MANUAL') {
            let bestWhId = requestingSiteId;
            for (const cand of sortedCandidates) {
                if (catalogItems.length > 0 && catalogItems.every((item) => resolveSiteStock(cand.id, item).available)) {
                    bestWhId = cand.id;
                    break;
                }
            }
            plan.push({
                siteId: requestingSiteId,
                isSplit: false,
                strategy,
                items: cart.map((i) => {
                    const isMisc = isMiscCartItem(i);
                    const resolved = !isMisc && bestWhId !== requestingSiteId ? resolveSiteStock(bestWhId, i) : { matchedProductId: i.id || i.productId || '' };
                    return { productId: resolved.matchedProductId, sku: i.sku || 'UNK', name: i.name, quantity: i.quantity, sourceSiteId: isMisc ? requestingSiteId : bestWhId };
                })
            });
        } else if (strategy === 'SPLIT') {
            const siteMap = new Map<string, FulfillmentPlan['items']>();
            for (const item of cart) {
                const isMisc = isMiscCartItem(item);
                let foundSource = false;
                if (!isMisc) {
                    for (const cand of sortedCandidates) {
                        const resolved = resolveSiteStock(cand.id, item);
                        if (resolved.available) {
                            siteMap.set(cand.id, [...(siteMap.get(cand.id) || []), { productId: resolved.matchedProductId, sku: item.sku || 'UNK', name: item.name, quantity: item.quantity, sourceSiteId: cand.id }]);
                            foundSource = true;
                            break;
                        }
                    }
                }
                if (!foundSource) {
                    siteMap.set(requestingSiteId, [...(siteMap.get(requestingSiteId) || []), { productId: item.id || item.productId || '', sku: item.sku || 'UNK', name: item.name, quantity: item.quantity, sourceSiteId: requestingSiteId }]);
                }
            }
            siteMap.forEach((items) => plan.push({ siteId: requestingSiteId, isSplit: siteMap.size > 1, strategy: 'SPLIT', items }));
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
