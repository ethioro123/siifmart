import { purgeLegacyEmployeeCredentials } from '../utils/credentialStorageCleanup';
import { useEffect } from 'react';
import type { SystemConfig } from '../types';
import { setActiveRolePolicies, setActiveRolePermissions } from '../services/zeroTrustPolicies.service';

/**
 * Synchronizes Zero-Trust dynamic role policies & permissions
 * with the active country partition whenever settings change.
 */
export function useZeroTrustSync(settings?: SystemConfig, effectiveCountry?: string) {
    useEffect(() => purgeLegacyEmployeeCredentials(), []);
    useEffect(() => {
        if (!settings) {
            setActiveRolePolicies(null);
            setActiveRolePermissions(null);
            return;
        }
        const country = effectiveCountry || settings.country || 'ET';
        const countryPartition = settings.countryConfigs?.[country] || {};
        const policies = countryPartition.rolePolicies ?? (settings.country === country ? settings.rolePolicies : undefined);
        const perms = countryPartition.rolePermissions ?? (settings.country === country ? settings.rolePermissions : undefined);

        setActiveRolePolicies(policies);
        setActiveRolePermissions(perms);
        return () => {
            setActiveRolePolicies(null);
            setActiveRolePermissions(null);
        };
    }, [settings, effectiveCountry]);
}
