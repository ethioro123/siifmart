import type { PurchaseOrder, Region, Site } from '../types';
export function needsCountryPoReview(po: PurchaseOrder, regions: Region[], sites: Site[]) {
    if (!['Draft', 'Pending'].includes(po.status)) return false;
    const site = sites.find(site => site.id === po.siteId);
    const code = po.regionCode || po.region_code || site?.regionCode || site?.region_code;
    const region = regions.find(region => region.code === code && region.country === (po.country_code || po.countryCode || site?.country));
    const limit = region?.autonomous_po_limit;
    return Boolean(po.requiresHqApproval || po.requires_hq_approval ||
        (region?.status === 'active' && limit != null && Number.isFinite(Number(limit)) && Number(limit) >= 0 && po.totalAmount > Number(limit)));
}
