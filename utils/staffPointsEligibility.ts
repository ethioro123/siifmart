import type { Employee, Site, SystemConfig } from '../types';

export function canViewStaffPoints(employee: Employee, site: Site | undefined, settings: SystemConfig): boolean {
    if (!site || employee.status?.toLowerCase() !== 'active') return false;
    const config = site.country ? settings.countryConfigs?.[site.country] : undefined;

    switch (site.type) {
        case 'Store':
            return site.bonusEnabled !== false && config?.posBonusEnabled !== false;
        case 'Warehouse':
            return site.warehouseBonusEnabled !== false && config?.bonusEnabled !== false;
        case 'Distribution Center':
            return site.warehouseBonusEnabled !== false && config?.dcPointsEnabled !== false;
        default:
            return false;
    }
}
