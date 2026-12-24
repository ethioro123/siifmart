/**
 * Purchase Orders — read operations
 * Extracted from purchase-orders.service.ts to keep file size manageable.
 */

import { supabase } from '../lib/supabase';
import { attachSafePOItems } from './purchase-order-items.service';
import { logger } from '../utils/logger';
import { getEffectiveCountry, getCountryProfile } from '../utils/localization';
import { z } from 'zod';

// ============================================================================
// getAll
// ============================================================================

export async function getAll(siteId?: string, limit: number = 25, offset: number = 0, filters?: any) {
    // RULE 10: Lazy loading — list views default to PO header columns only.
    // Line items and product joins are loaded on-demand via getById().
    const selectFields = filters?.forecast
        ? 'id,site_id,status,approved_by,country_code,po_items(product_id,quantity,received_qty,pack_quantity,case_size,unit,size,custom_attributes,sku)'
        : filters?.includeItems
        ? '*, po_items(*, products(sku))'
        : 'id, po_number, site_id, supplier_id, supplier_name, status, priority, total_amount, items_count, order_date, expected_delivery, shipping_cost, tax_amount, discount, payment_terms, incoterms, temp_req, shelf_life, dock_slot, destination, requested_by, created_by, approved_by, approver_role, approved_at, notes, currency, country_code, created_at, updated_at, region_code, requires_hq_approval, hq_approved_by, hq_approved_at, finance_cleared_at, finance_cleared_amount, finance_cleared_supplier_id, finance_cleared_currency, finance_cleared_payment_terms';

    let query = supabase
        .from('purchase_orders')
        .select(selectFields, { count: 'exact' });

    if (filters?.siteIds && Array.isArray(filters.siteIds)) {
        if (filters.siteIds.length === 0) return { data: [], count: 0 };
        query = query.in('site_id', filters.siteIds);
    } else if (siteId) {
        query = query.eq('site_id', siteId);
    }

    // Tenant Scoping by Country:
    // If siteIds is already filtering by the active country's sites, site_id IN (...) provides 100% tenant isolation.
    // Explicit country_code filter is only applied if siteIds was not passed:
    if (filters?.countryCode && !filters?.siteIds) {
        query = query.eq('country_code', filters.countryCode);
    }

    // Apply Filters
    if (filters) {
        if (filters.status && filters.status !== 'All') {
            query = query.eq('status', filters.status);
        }
        if (filters.startDate) {
            query = query.gte('created_at', filters.startDate);
        }
        if (filters.endDate) {
            query = query.lte('created_at', `${filters.endDate}T23:59:59`);
        }
        if (filters.search) {
            const term = filters.search;
            query = query.or(`po_number.ilike.%${term}%,supplier_name.ilike.%${term}%`);
        }
    }

    // Filter by Supplier
    if (filters?.supplierId) {
        query = query.eq('supplier_id', filters.supplierId);
    }

    // Dynamic Sorting — default to created_at descending
    const sortBy = filters?.sortBy || 'created_at';
    const sortDir = filters?.sortDir || 'desc';
    query = query.order(sortBy, { ascending: sortDir === 'asc' });

    // Apply pagination
    query = query.order('id').range(offset, offset + limit - 1);

    let { data, error, count } = filters?.storeReceivingCountry && siteId
        ? await getStoreReceivingHeaders(siteId, filters.storeReceivingCountry)
        : await query;
    if (error && (error.code === '42703' || error.message?.includes('country_code'))) {
        logger.warn('PurchaseOrdersRead', 'purchase_orders.country_code column not present on DB, falling back to site-scoped query');
        let retryQuery = supabase
            .from('purchase_orders')
            .select('*, po_items(*, products(sku))', { count: 'exact' });

        if (filters?.siteIds && Array.isArray(filters.siteIds)) {
            retryQuery = retryQuery.in('site_id', filters.siteIds);
        } else if (siteId) {
            retryQuery = retryQuery.eq('site_id', siteId);
        }
        if (filters) {
            if (filters.status && filters.status !== 'All') {
                retryQuery = retryQuery.eq('status', filters.status);
            }
            if (filters.startDate) {
                retryQuery = retryQuery.gte('created_at', filters.startDate);
            }
            if (filters.endDate) {
                retryQuery = retryQuery.lte('created_at', `${filters.endDate}T23:59:59`);
            }
            if (filters.search) {
                const term = filters.search;
                retryQuery = retryQuery.or(`po_number.ilike.%${term}%,supplier_name.ilike.%${term}%`);
            }
            if (filters.supplierId) {
                retryQuery = retryQuery.eq('supplier_id', filters.supplierId);
            }
        }
        retryQuery = retryQuery.order(sortBy, { ascending: sortDir === 'asc' });
        retryQuery = retryQuery.range(offset, offset + limit - 1);
        const retryRes = await retryQuery;
        data = retryRes.data;
        error = retryRes.error;
        count = retryRes.count;
    }
    if (error) throw error;

    if (filters?.includeItems || filters?.forecast) await attachSafePOItems(data || []);
    const mappedData = (data || []).map((p: any) => {
        // Resolve approval info from DB columns or notes tag [APPROVED_BY:name:date]
        let approvedBy = p.approved_by
            ? (p.approver_role ? `${p.approved_by} (${p.approver_role})` : p.approved_by)
            : null;
        let approvedAt = p.approved_at || null;
        let notes = p.notes;

        const approvalMatch = p.notes ? p.notes.match(/\[APPROVED_BY:(.*?):(.*?)]/) : null;
        if (approvalMatch) {
            if (!approvedBy || approvalMatch[1].includes('(')) {
                approvedBy = approvalMatch[1].trim();
            }
            if (!approvedAt) {
                approvedAt = approvalMatch[2].replace(/\s+REASON:.*$/i, '').trim();
            }
        }
        if (typeof approvedAt === 'string' && approvedAt.includes(' REASON:')) {
            approvedAt = approvedAt.replace(/\s+REASON:.*$/i, '').trim();
        }

        // Reverse map status: Pending without approval = Draft
        let frontendStatus = p.status;
        if (p.status === 'Pending' && !approvedBy) {
            frontendStatus = 'Draft';
        } else if (p.status === 'Pending' && approvedBy) {
            frontendStatus = 'Approved';
        }

        return {
            ...p,
            status: frontendStatus,
            date: p.order_date,
            currency: p.currency || getCountryProfile(p.country_code || 'ET').currency,
            countryCode: p.country_code || getEffectiveCountry({ country: p.country_code, currency: p.currency }),
            country_code: p.country_code || getEffectiveCountry({ country: p.country_code, currency: p.currency }),
            requestedBy: p.requested_by,
            createdBy: p.created_by,
            receivedBy: p.received_by,
            approvedBy,
            approvedAt,
            notes,
            siteId: p.site_id,
            supplierId: p.supplier_id,
            supplierName: p.supplier_name,
            totalAmount: p.total_amount,
            itemsCount: p.items_count,
            expectedDelivery: p.expected_delivery,
            shippingCost: p.shipping_cost,
            taxAmount: p.tax_amount,
            discount: p.discount,
            paymentTerms: p.payment_terms,
            tempReq: p.temp_req,
            shelfLife: p.shelf_life,
            dockSlot: p.dock_slot,
            poNumber: p.po_number,
            regionCode: p.region_code,
            region_code: p.region_code,
            requiresHqApproval: Boolean(p.requires_hq_approval),
            requires_hq_approval: Boolean(p.requires_hq_approval),
            hqApprovedBy: p.hq_approved_by,
            hq_approved_by: p.hq_approved_by,
            hqApprovedAt: p.hq_approved_at,
            hq_approved_at: p.hq_approved_at,
            lineItems: (p.po_items || []).map((i: any) => {
                let deepAttrs: any = {};
                try { if (i.description && i.description.startsWith('{')) deepAttrs = JSON.parse(i.description); } catch { }

                return {
                    ...i,
                    quantity: Number(i.quantity || 0), quantityHidden: i.quantity_hidden === true, receiptComplete: i.receipt_complete === true,
                productId: i.product_id,
                    sku: i.sku || i.products?.sku || '',
                    productName: i.product_name || '',
                    unitCost: i.unit_cost,
                    retailPrice: i.retail_price || 0,
                    totalCost: i.total_cost,
                    receivedQty: i.received_qty,
                    rejectedQty: i.rejected_qty,
                    brand: i.brand || '',
                    size: i.size || '',
                    unit: i.unit || '',
                    category: i.category || '',
                    identityType: i.identity_type || 'known',
                    packQuantity: deepAttrs.packQuantity || i.pack_quantity || 1,
                    caseSize: deepAttrs.caseSize || i.case_size || 0,
                    packageType: deepAttrs.packageType || i.package_type || '',
                    description: deepAttrs.text || i.description || '',
                    minStock: deepAttrs.minStock || i.min_stock || 0,
                    maxStock: deepAttrs.maxStock || i.max_stock || 0,
                    customAttributes: deepAttrs.customAttributes || i.custom_attributes || null
                };
            }),
            createdAt: p.created_at,
            updatedAt: p.updated_at
        };
    });

    return { data: mappedData, count: count || 0 };
}

// ============================================================================
// getMetrics
// ============================================================================

export async function getMetrics(
    siteId?: string,
    filters?: { startDate?: string; endDate?: string; countryCode?: string }
) {
    const params: Record<string, string> = {};
    if (siteId && siteId !== 'All') params.p_site_id = siteId;
    if (filters?.startDate) params.p_start_date = `${filters.startDate}T00:00:00`;
    if (filters?.endDate) params.p_end_date = `${filters.endDate}T23:59:59`;
    if (filters?.countryCode) params.p_country_code = filters.countryCode;

    const { data, error } = await supabase.rpc('get_procurement_metrics', params);

    if (error) {
        logger.error('PurchaseOrdersRead', 'Error fetching procurement metrics', error as Error);
        return { totalSpend: 0, openPO: 0, pendingValue: 0, pendingSignOffs: 0, potentialRevenue: 0, categoryData: [], trendData: [] };
    }
    return data;
}

// ============================================================================
// getById
// ============================================================================

export async function getById(id: string, storeReceivingScope?: { siteId: string; country: string }) {
    const response = await supabase
        .from('purchase_orders')
        .select('*, po_items(*, products(sku))')
        .eq('id', id)
        .maybeSingle();
    const { error } = response;

    if (error) {
        if (error.code === 'PGRST116') return null;
        logger.warn('PurchaseOrdersRead', 'Failed to fetch purchase order by ID', { id, error: error.message });
        return null;
    }

    const data = response.data ?? (storeReceivingScope
        ? (await getStoreReceivingHeaders(storeReceivingScope.siteId, storeReceivingScope.country, id)).data[0]
        : null);
    if (!data) return null;
    await attachSafePOItems([data]);

    // Resolve approval info from DB columns or notes tag [APPROVED_BY:name:date]
    let approvedBy = data.approved_by
        ? (data.approver_role ? `${data.approved_by} (${data.approver_role})` : data.approved_by)
        : null;
    let approvedAt = data.approved_at || null;
    let notes = data.notes;

    const approvalMatch = data.notes ? data.notes.match(/\[APPROVED_BY:(.*?):(.*?)]/) : null;
    if (approvalMatch) {
        if (!approvedBy || approvalMatch[1].includes('(')) {
            approvedBy = approvalMatch[1].trim();
        }
        if (!approvedAt) {
            approvedAt = approvalMatch[2].replace(/\s+REASON:.*$/i, '').trim();
        }
    }
    if (typeof approvedAt === 'string' && approvedAt.includes(' REASON:')) {
        approvedAt = approvedAt.replace(/\s+REASON:.*$/i, '').trim();
    }

    // Reverse map status: Pending without approval = Draft
    let frontendStatus = data.status;
    if (data.status === 'Pending' && !approvedBy) {
        frontendStatus = 'Draft';
    } else if (data.status === 'Pending' && approvedBy) {
        frontendStatus = 'Approved';
    }

    return {
        ...data,
        status: frontendStatus,
        date: data.order_date,
        currency: data.currency || getCountryProfile(data.country_code || 'ET').currency,
        countryCode: data.country_code || getEffectiveCountry({ country: data.country_code, currency: data.currency }),
        country_code: data.country_code || getEffectiveCountry({ country: data.country_code, currency: data.currency }),
        requestedBy: data.requested_by,
        createdBy: data.created_by,
        receivedBy: data.received_by,
        approvedBy,
        approvedAt,
        notes,
        siteId: data.site_id,
        supplierId: data.supplier_id,
        supplierName: data.supplier_name,
        totalAmount: data.total_amount,
        itemsCount: data.items_count,
        expectedDelivery: data.expected_delivery,
        shippingCost: data.shipping_cost,
        taxAmount: data.tax_amount,
        discount: data.discount,
        paymentTerms: data.payment_terms,
        tempReq: data.temp_req,
        shelfLife: data.shelf_life,
        dockSlot: data.dock_slot,
        poNumber: data.po_number,
        regionCode: data.region_code,
        region_code: data.region_code,
        requiresHqApproval: Boolean(data.requires_hq_approval),
        requires_hq_approval: Boolean(data.requires_hq_approval),
        hqApprovedBy: data.hq_approved_by,
        hq_approved_by: data.hq_approved_by,
        hqApprovedAt: data.hq_approved_at,
        hq_approved_at: data.hq_approved_at,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        lineItems: data.po_items.map((i: any) => {
            let deepAttrs: any = {};
            try { if (i.description && i.description.startsWith('{')) deepAttrs = JSON.parse(i.description); } catch { }

            return {
                ...i,
                quantity: Number(i.quantity || 0), quantityHidden: i.quantity_hidden === true, receiptComplete: i.receipt_complete === true,
                productId: i.product_id,
                sku: i.sku || i.products?.sku || '',
                productName: i.product_name || '',
                unitCost: i.unit_cost,
                totalCost: i.total_cost,
                receivedQty: i.received_qty,
                rejectedQty: i.rejected_qty,
                retailPrice: i.retail_price || 0,
                image: i.image || '',
                brand: i.brand || '',
                size: i.size || '',
                unit: i.unit || '',
                category: i.category || '',
                identityType: i.identity_type || 'known',
                packQuantity: deepAttrs.packQuantity || i.pack_quantity || 1,
                caseSize: deepAttrs.caseSize || i.case_size || 0,
                packageType: deepAttrs.packageType || i.package_type || '',
                description: deepAttrs.text || i.description || '',
                minStock: deepAttrs.minStock || i.min_stock || 0,
                maxStock: deepAttrs.maxStock || i.max_stock || 0,
                customAttributes: deepAttrs.customAttributes || i.custom_attributes || null
            };
        })
    };
}

const storeReceivingHeader = z.object({
    id: z.string(), po_number: z.string().nullable(), site_id: z.string(), country_code: z.string(),
    supplier_id: z.string().nullable(), supplier_name: z.string(), status: z.string(),
    order_date: z.string().nullable(), expected_delivery: z.string().nullable(), currency: z.string().nullable(),
    items_count: z.number(), priority: z.string().nullable()
}).passthrough();

async function getStoreReceivingHeaders(siteId: string, country: string, poId?: string) {
    const { data, error } = await supabase.rpc('store_procurement_receiving_headers', {
        p_site: siteId,
        p_country: country,
        p_po: poId ?? null
    });
    if (error) throw error;
    const headers = z.array(storeReceivingHeader).parse(data);
    return { data: headers, error: null, count: headers.length };
}
