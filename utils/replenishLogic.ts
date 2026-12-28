import type { Product, SaleRecord, Site, WMSJob } from '../types';

export type ReplenishUrgency = 'Critical' | 'High' | 'Low' | 'Stable';

export interface ReplenishThresholds {
    minStock: number;
    maxStock: number;
    restockQty: number;
    urgency: ReplenishUrgency;
    priority: WMSJob['priority'];
}

const MAX_SINGLE_REPLENISH_BATCH = 50;

export function getReplenishThresholds(product: Product): ReplenishThresholds {
    const stock = Number.isFinite(Number(product.stock)) ? Number(product.stock) : 0;
    const minStock = Math.max(0, Number(product.minStock ?? 0) || 0);
    const maxStock = Math.max(0, Number(product.maxStock ?? 0) || 0);

    const restockQty = maxStock > 0
        ? Math.min(Math.max(Math.round(maxStock - stock), 0), MAX_SINGLE_REPLENISH_BATCH)
        : 0;

    let urgency: ReplenishUrgency = 'Stable';
    if (stock <= 0) {
        urgency = 'Critical';
    } else if (minStock > 0 && stock < minStock / 2) {
        urgency = 'High';
    } else if (minStock > 0 && stock < minStock) {
        urgency = 'Low';
    }

    const priority: WMSJob['priority'] =
        urgency === 'Critical' ? 'Critical' :
        urgency === 'High' ? 'High' :
        'Normal';

    return { minStock, maxStock, restockQty, urgency, priority };
}

export function isLowStockForReplenish(product: Product): boolean {
    const stock = Number.isFinite(Number(product.stock)) ? Number(product.stock) : 0;
    const minStock = Math.max(0, Number(product.minStock ?? 0) || 0);
    return minStock > 0 ? stock < minStock : stock <= 0;
}

export function needsReplenishAttention(product: Product): boolean {
    const stock = Number.isFinite(Number(product.stock)) ? Number(product.stock) : 0;
    const minStock = Math.max(0, Number(product.minStock ?? 0) || 0);
    return minStock > 0 ? stock < minStock * 2 : stock <= 0;
}

const CLOSED_JOB_STATUSES = new Set(['Completed', 'Cancelled', 'Rejected']);

export function hasOpenReplenishJob(
    jobs: WMSJob[] | undefined,
    siteId: string | undefined,
    sku: string | undefined
): boolean {
    if (!jobs || jobs.length === 0 || !siteId || !sku) return false;
    const normalizedSku = sku.trim().toUpperCase();
    return jobs.some(job => {
        if (job.type !== 'REPLENISH') return false;
        if (CLOSED_JOB_STATUSES.has(job.status)) return false;
        const jobSite = job.siteId || job.site_id;
        if (jobSite && jobSite !== siteId) return false;
        const items = job.lineItems || [];
        return items.some(item => (item.sku || '').trim().toUpperCase() === normalizedSku);
    });
}

export function countPendingSalesForProduct(
    sales: SaleRecord[] | undefined,
    productId: string,
    siteId?: string
): number {
    if (!sales || sales.length === 0) return 0;
    return sales.filter(sale => {
        if (sale.status !== 'Pending') return false;
        const saleSite = sale.siteId || (sale as { site_id?: string }).site_id;
        if (siteId && saleSite && saleSite !== siteId) return false;
        return Array.isArray(sale.items) && sale.items.some(item => item.productId === productId);
    }).length;
}

export function resolveSiteCountryCode(
    site: Partial<Site> | null | undefined,
    fallbackCountry?: string,
    sku?: string
): string {
    const siteCountry = site?.country || (site as { country_code?: string } | null | undefined)?.country_code;
    if (siteCountry) return siteCountry;
    if (fallbackCountry) return fallbackCountry;
    if (sku?.toUpperCase().startsWith('KE-')) return 'KE';
    return 'ET';
}

export function buildReplenishJob(
    product: Product,
    activeSite: Partial<Site>,
    countryCode: string,
    restockQty: number,
    priority: WMSJob['priority'],
    index: number = 0
): WMSJob {
    const siteId = activeSite.id || '';
    const resolvedCountry = resolveSiteCountryCode(activeSite, countryCode, product.sku);
    const skuUpper = String(product.sku || '').toUpperCase();

    return {
        id: `REP-${Date.now()}-${index}`,
        siteId,
        site_id: siteId,
        sourceSiteId: siteId,
        source_site_id: siteId,
        destSiteId: siteId,
        dest_site_id: siteId,
        countryCode: resolvedCountry,
        country_code: resolvedCountry,
        type: 'REPLENISH',
        status: 'Pending',
        priority,
        location: product.location || 'Warehouse Floor',
        assignedTo: '',
        items: 1,
        lineItems: [{
            productId: product.id,
            sku: product.sku,
            name: product.name,
            image: product.image,
            expectedQty: restockQty,
            pickedQty: 0,
            status: 'Pending'
        }],
        jobNumber: skuUpper || 'REPLENISH',
        orderRef: `REPLENISH-${skuUpper}`
    };
}
