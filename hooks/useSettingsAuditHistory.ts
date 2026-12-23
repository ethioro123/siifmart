import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useStore } from '../contexts/CentralStore';
import { systemLogsService, type AuditHistoryScope } from '../services/system-logs.service';

const countryWideAuditRoles = new Set([
    'group_ceo', 'country_managing_director', 'country_operations_director',
    'country_compliance_manager', 'country_technology_director', 'auditor',
]);

export function useSettingsAuditHistory(scope: Omit<AuditHistoryScope, 'siteId'>, activeSiteId?: string) {
    const { user } = useStore();
    const [search, setSearch] = useState(scope.search);
    useEffect(() => {
        const timer = setTimeout(() => setSearch(scope.search), 250);
        return () => clearTimeout(timer);
    }, [scope.search]);
    const countryWide = countryWideAuditRoles.has(user?.role || '');
    const siteId = countryWide ? undefined : activeSiteId;
    return useQuery({
        queryKey: ['settings-audit-history', user?.id, scope.country, siteId, scope.page, scope.module, search],
        queryFn: ({ signal }) => systemLogsService.getHistoryPage({ ...scope, siteId, search }, signal),
        enabled: Boolean(user?.id && scope.country && (countryWide || siteId) && search === scope.search),
        staleTime: 30_000,
    });
}
