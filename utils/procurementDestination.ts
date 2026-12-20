export const PROCUREMENT_RECEIVING_SITE_TYPES = ['Store', 'Warehouse', 'Distribution Center'] as const;

type ProcurementReceivingSite = {
    type?: string | null;
    status?: string | null;
};

export function isProcurementReceivingSite(site?: ProcurementReceivingSite | null): boolean {
    if (!site || !site.type) return false;
    return PROCUREMENT_RECEIVING_SITE_TYPES.includes(site.type as typeof PROCUREMENT_RECEIVING_SITE_TYPES[number])
        && String(site.status || 'Active').toLowerCase() !== 'closed';
}

export function getProcurementSiteTypeLabel(type?: string | null): string {
    if (type === 'Distribution Center') return 'DC';
    if (type === 'Warehouse') return 'Warehouse';
    if (type === 'Store') return 'Store';
    return type || 'Facility';
}
