import type { SaleRecord, PaymentMethod, CartItem } from '../types';

export const SALE_LIST_COLUMNS = 'id, site_id, customer_id, sale_date, subtotal, tax, total, payment_method, status, amount_tendered, change, cashier_name, cashier_id, shift_id, receipt_number, offline_receipt_number, fulfillment_status, release_status, country_code, currency, discount_amount, discount_code_id, rounding_adjustment, created_at, mobile_payment_channel, mobile_transaction_ref, customer_phone, sale_items(count), customers!left(name)';
export const SALE_DETAIL_COLUMNS = 'id, site_id, customer_id, sale_date, subtotal, tax, total, payment_method, status, amount_tendered, change, cashier_name, cashier_id, shift_id, receipt_number, offline_receipt_number, fulfillment_status, release_status, country_code, currency, discount_amount, discount_code_id, rounding_adjustment, created_at, mobile_payment_channel, mobile_transaction_ref, customer_phone, sale_items(id, sale_id, product_id, product_name, quantity, price, cost_price, entry_method, created_at, products(sku, category)), customers!left(id, name, phone)';
export const SALE_FORECAST_COLUMNS = 'id, site_id, sale_date, status, country_code, sale_items(product_id, product_name, quantity, price, products(sku))';

export interface SalesQueryFilters {
    forecast?: boolean;
    includeItems?: boolean;
    siteIds?: string[];
    status?: string;
    countryCode?: string;
    method?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
}

export interface RawSaleItemRow {
    id?: string;
    product_id?: string | null;
    product_name?: string | null;
    name?: string | null;
    price?: number | string | null;
    sale_price?: number | string | null;
    unit_price?: number | string | null;
    quantity?: number | string | null;
    cost_price?: number | string | null;
    costPrice?: number | string | null;
    sku?: string | null;
    category?: string | null;
    entry_method?: string | null;
    entryMethod?: string | null;
    count?: number | string;
    is_misc?: boolean;
    products?: { sku?: string | null; category?: string | null } | null;
}

export interface RawSaleRow {
    id: string;
    site_id: string;
    customer_id?: string | null;
    sale_date: string;
    subtotal?: number | string | null;
    tax?: number | string | null;
    total?: number | string | null;
    payment_method?: string | null;
    status?: string | null;
    amount_tendered?: number | string | null;
    change?: number | string | null;
    cashier_name?: string | null;
    cashier_id?: string | null;
    shift_id?: string | null;
    receipt_number?: string | null;
    offline_receipt_number?: string | null;
    fulfillment_status?: string | null;
    release_status?: string | null;
    country_code?: string | null;
    currency?: string | null;
    discount_amount?: number | string | null;
    discount_code_id?: string | null;
    rounding_adjustment?: number | string | null;
    created_at?: string | null;
    mobile_payment_channel?: string | null;
    mobile_transaction_ref?: string | null;
    customer_phone?: string | null;
    type?: SaleRecord['type'];
    itemCount?: number;
    sale_items?: RawSaleItemRow[] | null;
    customers?: { id?: string; name?: string | null; phone?: string | null } | null;
}

export interface SaleItemInput {
    id?: string;
    productId?: string;
    name?: string;
    price?: number;
    costPrice?: number;
    quantity: number;
    sku?: string;
    isMisc?: boolean;
    entryMethod?: string;
}

export interface CreateSaleRpcResult extends RawSaleRow {
    items?: RawSaleItemRow[] | null;
}

export interface FulfillmentCartItem {
    id?: string;
    productId?: string;
    sku?: string;
    name: string;
    quantity: number;
    isMisc?: boolean;
}

export interface FulfillmentSiteCandidate {
    id: string;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    type?: string | null;
    is_fulfillment_node?: boolean | null;
    status?: string | null;
    distance?: number;
}

export function mapSaleRow(s: RawSaleRow): SaleRecord {
    const isCountAggregate = Array.isArray(s.sale_items) && s.sale_items[0]?.count !== undefined;
    const hasFullItems = Array.isArray(s.sale_items) && !isCountAggregate;
    return {
        id: s.id,
        siteId: s.site_id,
        site_id: s.site_id,
        date: s.sale_date,
        created_at: s.created_at ?? undefined,
        subtotal: Number(s.subtotal ?? 0),
        tax: Number(s.tax ?? 0),
        total: Number(s.total ?? 0),
        method: (s.payment_method || 'Cash') as PaymentMethod,
        status: (s.status || 'Completed') as SaleRecord['status'],
        amountTendered: s.amount_tendered != null ? Number(s.amount_tendered) : undefined,
        change: s.change != null ? Number(s.change) : undefined,
        cashierName: s.cashier_name ?? undefined,
        cashierId: s.cashier_id ?? undefined,
        cashier_id: s.cashier_id ?? undefined,
        shiftId: s.shift_id ?? undefined,
        customerId: s.customer_id ?? undefined,
        customer_id: s.customer_id ?? undefined,
        receiptNumber: s.receipt_number ?? undefined,
        offlineReceiptNumber: s.offline_receipt_number || undefined,
        offline_receipt_number: s.offline_receipt_number || undefined,
        fulfillmentStatus: (s.fulfillment_status ?? undefined) as SaleRecord['fulfillmentStatus'],
        release_status: (s.release_status ?? undefined) as SaleRecord['release_status'],
        countryCode: s.country_code ?? undefined,
        country_code: s.country_code ?? undefined,
        currency: s.currency ?? undefined,
        discountAmount: s.discount_amount != null ? Number(s.discount_amount) : undefined,
        discountCodeId: s.discount_code_id ?? undefined,
        roundingAdjustment: s.rounding_adjustment != null ? Number(s.rounding_adjustment) : undefined,
        mobilePaymentChannel: s.mobile_payment_channel ?? undefined,
        mobileTransactionRef: s.mobile_transaction_ref ?? undefined,
        customerPhone: s.customer_phone || s.customers?.phone || undefined,
        customerName: s.customers?.name ?? undefined,
        customer_name: s.customers?.name ?? undefined,
        itemCount: Array.isArray(s.sale_items)
            ? (isCountAggregate ? Number(s.sale_items[0].count ?? 0) : s.sale_items.length)
            : (s.itemCount ?? 0),
        type: s.type || 'In-Store',
        items: hasFullItems
            ? (s.sale_items || []).map((i) => ({
                id: i.product_id || i.id || '',
                productId: i.product_id || i.id || '',
                name: i.product_name || i.name || 'Item',
                price: Number(i.price ?? i.sale_price ?? i.unit_price ?? 0),
                quantity: Number(i.quantity ?? 1),
                costPrice: i.cost_price != null ? Number(i.cost_price) : i.costPrice != null ? Number(i.costPrice) : undefined,
                sku: i.products?.sku || i.sku || (!i.product_id ? 'MISC' : undefined),
                category: i.products?.category || i.category || '',
                stock: 0,
                image: '',
                status: 'active',
                siteId: s.site_id,
                entryMethod: (i.entry_method || i.entryMethod) === 'scanned' ? 'scanned' : 'manual_lookup',
                ...(i.product_id ? {} : { isMisc: true })
            } as CartItem))
            : []
    };
}
