import { useState, useEffect, useMemo } from 'react';
import { Employee, Site, UserRole } from '../types';
import { employeesService } from '../services/supabase.service';
import { canViewAllSites, hasPermission } from '../utils/permissions';
import { getRoleHierarchy, isManagerialRole } from '../utils/roles';
import { Country } from '../utils/localization';
import { logger } from '../utils/logger';
import type { EmployeeFilters } from '../services/employees.service';

import { isFacilityTierOrTypeFilter, matchesFacilityFilter } from '../utils/roleSegregation';

interface UseEmployeeDataProps {
   user: { id?: string; role?: UserRole; siteId?: string } | null;
   activeSite: Site | null;
   filterSite: string;
   filterRole: string;
   filterStatus: string;
   filterDepartment: string;
   searchTerm: string;
   currentPage: number;
   ITEMS_PER_PAGE: number;
   country?: Country;
   countrySites?: Site[];
   fallbackEmployees?: Employee[];
   regionCode?: string;
}

export function useEmployeeData({
   user,
   activeSite,
   filterSite,
   filterRole,
   filterStatus,
   filterDepartment,
   searchTerm,
   currentPage,
   ITEMS_PER_PAGE,
   country = 'ET',
   countrySites = [],
   fallbackEmployees = [],
   regionCode
}: UseEmployeeDataProps) {
   const [paginatedEmployees, setPaginatedEmployees] = useState<Employee[]>([]);
   const [totalPages, setTotalPages] = useState(1);
   const [totalCount, setTotalCount] = useState(0);
   const [isLoadingEmployees, setIsLoadingEmployees] = useState(false);

   const restricted = !canViewAllSites(user?.role);
   const canManageEmployees = hasPermission(user?.role, 'EDIT_EMPLOYEE');
   const isDepartmentManager = hasPermission(user?.role, 'ACCESS_EMPLOYEES') && !canManageEmployees;
   const canViewAll = canManageEmployees || isDepartmentManager;

   useEffect(() => {
      let isMounted = true;
      const fetchEmployees = async () => {
         setIsLoadingEmployees(true);
         try {
            const isTierOrType = !restricted && isFacilityTierOrTypeFilter(filterSite);

            // Apply Site Context/Filter
            let querySiteId: string | undefined = undefined;
            if (restricted) {
               querySiteId = user?.siteId || 'NONE';
            } else if (filterSite && filterSite !== 'All' && !isTierOrType) {
               querySiteId = filterSite;
            }

            // Derive site IDs belonging to the active country and optional regional/tier lens
            let scopedSites = regionCode 
               ? countrySites.filter(s => s.regionCode === regionCode || (s as Site & { region_code?: string }).region_code === regionCode)
               : countrySites;

            if (isTierOrType) {
               scopedSites = scopedSites.filter(s => matchesFacilityFilter(s, filterSite));
            }
            const countrySiteIds = scopedSites.map(s => s.id);

            // Selective loading: Only load managers & leadership at first unless filtering by facility/tier, searching, or role
            const isLocationFiltered = Boolean((filterSite && filterSite !== 'All') || (restricted && user?.siteId) || regionCode);
            const isSearchActive = Boolean(searchTerm && searchTerm.trim() !== '');
            const isSpecificRole = Boolean(filterRole && filterRole !== 'All');
            const isStatusFiltered = Boolean(filterStatus && filterStatus !== 'All');
            const onlyManagers = !isLocationFiltered && !isSearchActive && !isSpecificRole && !isStatusFiltered;

            // Build country-scoped filters object
            const queryFilters: EmployeeFilters = {
               role: filterRole,
               status: filterStatus,
               department: filterDepartment,
               country,
               countrySiteIds,
               onlyManagers,
               regionCode,
               strictSiteList: isTierOrType
            };

            const { data, count } = await employeesService.getPaginated(
               querySiteId,
               currentPage,
               ITEMS_PER_PAGE,
               searchTerm,
               queryFilters
            );

            if (!isMounted) return;
            setPaginatedEmployees(data || []);
            setTotalCount(count);
            setTotalPages(Math.max(1, Math.ceil(count / ITEMS_PER_PAGE)));
         } catch (error) {
            logger.error('useEmployeeData', 'Failed to fetch employees, using scoped fallback:', error);
            if (!isMounted) return;

            // Resilient in-memory fallback using strictly country-scoped employees
            const allowedCountrySiteIds = new Set(countrySites.map(s => s.id));
            let filtered = fallbackEmployees.filter(e => {
               const empSiteId = e.siteId || (e as Employee & { site_id?: string }).site_id;
               const empCountry = String(e.country || (e as Employee & { country_code?: string }).country_code || '').toUpperCase();
               if (country && empCountry && empCountry !== country.toUpperCase()) return false;
               if (allowedCountrySiteIds.size > 0) return Boolean(empSiteId && allowedCountrySiteIds.has(empSiteId));
               return !country || empCountry === country.toUpperCase();
            });
            if (regionCode) {
               filtered = filtered.filter(e => e.regionCode === regionCode || (e as Employee & { region_code?: string }).region_code === regionCode);
            }
            if (restricted && user?.siteId) {
               filtered = filtered.filter(e => e.siteId === user.siteId);
            } else if (filterSite && filterSite !== 'All') {
               if (isFacilityTierOrTypeFilter(filterSite)) {
                  const matchingSiteIds = new Set(
                     countrySites.filter(s => matchesFacilityFilter(s, filterSite)).map(s => s.id)
                  );
                  filtered = filtered.filter(e => matchingSiteIds.has(e.siteId));
               } else {
                  filtered = filtered.filter(e => e.siteId === filterSite);
               }
            }

            const isLocationFiltered = Boolean((filterSite && filterSite !== 'All') || (restricted && user?.siteId) || regionCode);
            const isSearchActive = Boolean(searchTerm && searchTerm.trim() !== '');
            const isSpecificRole = Boolean(filterRole && filterRole !== 'All');
            const isStatusFiltered = Boolean(filterStatus && filterStatus !== 'All');
            const onlyManagers = !isLocationFiltered && !isSearchActive && !isSpecificRole && !isStatusFiltered;

            if (onlyManagers) {
               filtered = filtered.filter(e => isManagerialRole(e.role) || e.status === 'Pending Approval');
            }
            if (filterRole !== 'All') filtered = filtered.filter(e => e.role === filterRole);
            if (filterStatus !== 'All') filtered = filtered.filter(e => e.status === filterStatus);
            if (filterDepartment !== 'All') filtered = filtered.filter(e => e.department === filterDepartment);
            if (searchTerm) {
               const term = searchTerm.toLowerCase();
               filtered = filtered.filter(e => 
                  e.name.toLowerCase().includes(term) || 
                  e.email.toLowerCase().includes(term) || 
                  (e.code && e.code.toLowerCase().includes(term)) ||
                  (e.phone && e.phone.includes(term))
               );
            }

            const from = (currentPage - 1) * ITEMS_PER_PAGE;
            setPaginatedEmployees(filtered.slice(from, from + ITEMS_PER_PAGE));
            setTotalCount(filtered.length);
            setTotalPages(Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE)));
         } finally {
            if (isMounted) setIsLoadingEmployees(false);
         }
      };

      const timer = setTimeout(() => {
         fetchEmployees();
      }, 300);

      return () => {
         isMounted = false;
         clearTimeout(timer);
      };
   }, [
      currentPage, searchTerm, filterRole, filterStatus, filterDepartment,
      filterSite, activeSite?.id, restricted, user?.siteId, ITEMS_PER_PAGE,
      country, countrySites, fallbackEmployees, regionCode
   ]);

   const displayedEmployees = useMemo(() => {
      return [...paginatedEmployees].sort((a, b) => {
         const hierarchyA = getRoleHierarchy(a.role);
         const hierarchyB = getRoleHierarchy(b.role);
         if (hierarchyA !== hierarchyB) return hierarchyB - hierarchyA;
         return a.name.localeCompare(b.name);
      });
   }, [paginatedEmployees]);

   const isOnlyManagers = useMemo(() => {
      const isLocationFiltered = Boolean((filterSite && filterSite !== 'All') || (restricted && user?.siteId) || regionCode);
      const isSearchActive = Boolean(searchTerm && searchTerm.trim() !== '');
      const isSpecificRole = Boolean(filterRole && filterRole !== 'All');
      const isStatusFiltered = Boolean(filterStatus && filterStatus !== 'All');
      return !isLocationFiltered && !isSearchActive && !isSpecificRole && !isStatusFiltered;
   }, [filterSite, restricted, user?.siteId, regionCode, searchTerm, filterRole, filterStatus]);

   return {
      displayedEmployees,
      totalCount,
      totalPages,
      isLoadingEmployees,
      canViewAll,
      restricted,
      isOnlyManagers
   };
}
