import { describe, expect, it } from 'vitest';
import { canVerifyIntegrityCalls, canViewIntegrityVault } from '../../utils/integrityAccess';

describe('integrity workspace visibility', () => {
  it('keeps the executive vault CEO-only', () => {
    expect(canViewIntegrityVault('group_ceo')).toBe(true);
    expect(canViewIntegrityVault('country_managing_director')).toBe(false);
    expect(canViewIntegrityVault('country_compliance_manager')).toBe(false);
  });
  it('allows only independent verification roles into the call queue', () => {
    expect(canVerifyIntegrityCalls('country_compliance_manager')).toBe(true);
    expect(canVerifyIntegrityCalls('regional_compliance_manager')).toBe(true);
    expect(canVerifyIntegrityCalls('auditor')).toBe(true);
    expect(canVerifyIntegrityCalls('loss_prevention')).toBe(true);
    expect(canVerifyIntegrityCalls('regional_procurement_manager')).toBe(false);
    expect(canVerifyIntegrityCalls('store_manager')).toBe(false);
  });
});
