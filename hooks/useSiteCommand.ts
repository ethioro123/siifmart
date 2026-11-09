import { hasPermission } from '../utils/permissions';
import { useQuery } from '@tanstack/react-query';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { isSiteManagementRole } from '../utils/siteManagement';
import { territoryOverviewService } from '../services/territory-overview.service';
export function useSiteCommand(operationalStaff = false) {
    const { user } = useStore();
    const { countrySites = [], sites = [], employees = [], effectiveCountry } = useData();
    const employee = employees.find(employee => employee.id === (user?.employeeId || user?.id));
    const assigned = user?.siteId || employee?.siteId || employee?.site_id;
    const site = [...countrySites, ...sites].find(site => site.id === assigned || (assigned && site.code === assigned));
    const region = site?.regionCode || site?.region_code;
    const roleAllowed = isSiteManagementRole(user?.role) || (operationalStaff && (hasPermission(user?.role, 'VIEW_POS_DASHBOARD') || hasPermission(user?.role, 'VIEW_WMS_DASHBOARD')));
    const allowed = roleAllowed && Boolean(site && site.country === effectiveCountry && ['Store', 'Warehouse', 'Distribution Center'].includes(site.type) && site.status !== 'Closed');
    const query = useQuery({ queryKey: ['site-command', user?.id, site?.country, site?.id, region],
        queryFn: async () => (await territoryOverviewService.summary(region!, site!.country!)).find(row => row.site_id === site!.id) || null,
        enabled: Boolean(allowed && region), staleTime: 60_000, retry: false });
    return { user, site, allowed, region, query, assigned };
}
