import type { UserRole } from '../types/auth';

const VERIFIER_ROLES: readonly UserRole[] = [
  'group_ceo', 'country_compliance_manager', 'regional_compliance_manager', 'auditor', 'loss_prevention'
];

export const canVerifyIntegrityCalls = (role?: UserRole | null): boolean => Boolean(role && VERIFIER_ROLES.includes(role));
export const canViewIntegrityVault = (role?: UserRole | null): boolean => role === 'group_ceo';
