import { supabase } from '../lib/supabase';
import type { StockMovement } from '../types';
import { logger } from '../utils/logger';

const movementColumns = 'id,site_id,product_id,product_name,type,quantity,movement_date,performed_by,reason,batch_number,created_at';

interface StockMovementRow {
    id: string;
    site_id: string;
    product_id: string | null;
    product_name: string | null;
    type: StockMovement['type'];
    quantity: number;
    movement_date: string | null;
    performed_by: string | null;
    reason: string | null;
    batch_number: string | null;
    created_at: string;
}

export const stockMovementsService = {
    async getAll(siteId?: string, productId?: string, limit: number = 25, offset: number = 0, filters?: { search?: string; type?: string; siteIds?: string[] }, sort?: { key: string; direction: 'asc' | 'desc' }) {
        if (filters?.siteIds && Array.isArray(filters.siteIds) && filters.siteIds.length === 0) {
            return { data: [], count: 0 };
        }

        let query = supabase
            .from('stock_movements')
            .select(movementColumns, { count: 'exact' });

        // Apply Filters (siteIds takes precedence for explicit country-scoped HQ views)
        if (filters?.siteIds && Array.isArray(filters.siteIds)) {
            query = query.in('site_id', filters.siteIds);
        } else if (siteId && siteId !== 'All') {
            query = query.eq('site_id', siteId);
        }

        if (productId) {
            query = query.eq('product_id', productId);
        }

        if (filters?.type === 'TRANSFER') {
            // A verified transfer receipt retains its inbound direction in the ledger.
            query = query.or('type.in.(TRANSFER,TRANSFER_IN,TRANSFER_OUT),and(type.eq.IN,reason.ilike."Transfer receipt %")');
        } else if (filters?.type && filters.type !== 'All') {
            query = query.eq('type', filters.type);
        }

        const term = filters?.search?.trim().toLowerCase();
        if (term) {
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(term);
            const isHex = /^[0-9a-f]{1,8}$/i.test(term);
            // Quote the operand for PostgREST's OR grammar, including punctuation in product names.
            const pattern = JSON.stringify(`%${term}%`);
            const search = [`product_name.ilike.${pattern}`, `reason.ilike.${pattern}`];

            if (isUuid) {
                search.push(`id.eq.${term}`);
            } else if (isHex) {
                const minUuid = `${term.padEnd(8, '0')}-0000-0000-0000-000000000000`;
                const maxUuid = `${term.padEnd(8, 'f')}-ffff-ffff-ffff-ffffffffffff`;
                search.push(`and(id.gte.${minUuid},id.lte.${maxUuid})`);
            }
            query = query.or(search.join(','));
        }

        // Apply Sort
        if (sort?.key) {
            const dbKey = sort.key === 'date' ? 'created_at' : sort.key === 'quantity' ? 'quantity' : 'created_at';
            query = query.order(dbKey, { ascending: sort.direction === 'asc' }).order('id');
        } else {
            query = query.order('created_at', { ascending: false }).order('id');
        }

        // Apply Pagination
        query = query.range(offset, offset + limit - 1);

        const { data, error, count } = await query;
        if (error) throw error;

        const mappedData = ((data || []) as unknown as StockMovementRow[]).map((m) => ({
            ...m,
            siteId: m.site_id,
            productId: m.product_id,
            productName: m.product_name,
            date: m.created_at || m.movement_date,
            movementDate: m.movement_date,
            performedBy: m.performed_by,
            user: m.performed_by,
            batchNumber: m.batch_number
        }));

        return { data: mappedData, count: count || 0 };
    },

    async getBySaleReference(saleId: string, receiptNumber?: string, siteId?: string, limit: number = 50): Promise<StockMovement[]> {
        const cleanSaleId = saleId.trim();
        if (!cleanSaleId) return [];

        const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
        const clauses = [`reason.ilike.${JSON.stringify(`%${cleanSaleId}%`)}`];
        const cleanReceipt = receiptNumber?.trim();
        if (cleanReceipt) {
            clauses.push(`reason.ilike.${JSON.stringify(`%${cleanReceipt}%`)}`);
        }

        let query = supabase
            .from('stock_movements')
            .select(movementColumns)
            .or(clauses.join(','))
            .order('created_at', { ascending: false })
            .order('id')
            .limit(safeLimit);

        if (siteId && siteId !== 'All') {
            query = query.eq('site_id', siteId);
        }

        const { data, error } = await query;
        if (error) throw error;

        return ((data || []) as unknown as StockMovementRow[]).map((m) => ({
            id: m.id,
            siteId: m.site_id,
            productId: m.product_id ?? '',
            productName: m.product_name ?? '',
            type: m.type,
            quantity: Number(m.quantity),
            date: m.created_at || m.movement_date || '',
            performedBy: m.performed_by ?? undefined,
            user: m.performed_by ?? undefined,
            reason: m.reason ?? '',
            batchNumber: m.batch_number ?? undefined,
        }));
    },

    // Server-Side Warehouse Analytics with Multi-Country Isolation
    async getAnalytics(siteId?: string, startDate?: string, endDate?: string, countryCode?: string) {
        const params: Record<string, string> = {};
        if (siteId && siteId !== 'All') params.p_site_id = siteId;
        if (startDate) params.p_start_date = startDate;
        if (endDate) params.p_end_date = `${endDate}T23:59:59`;
        if (countryCode) params.p_country_code = countryCode;

        const { data, error } = await supabase.rpc('get_warehouse_metrics', params);
        if (error) {
            logger.error('stockMovementsService', 'Error fetching warehouse metrics:', error);
            return null;
        }
        return data;
    }
};
