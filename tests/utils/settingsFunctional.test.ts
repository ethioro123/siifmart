// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { countrySettings, mobileChannels, tenderMethods } from '../../utils/posSettings';
import { csvRow, settingsSnapshot } from '../../utils/settingsExport';
import { resolveSettingsTab, visibleSettingsSections } from '../../utils/settingsNavigation';
import type { SystemConfig } from '../../types';

const settings = {
    country: 'ET', payment_cash: true, payment_card: false, posReceiptAddress: 'ET store',
    countryConfigs: {
        ET: { payment_cash: false, telebirrEnabled: false, cbeBirrEnabled: true },
        KE: { payment_mobile_money: false, posReceiptAddress: 'KE store', mpesaConsumerSecret: 'omit', managerSecurityPin: 'omit', mpesaPasskey: 'omit' },
    },
} satisfies Partial<SystemConfig>;
it('resolves country overrides before matching root values and never falls back across countries', () => {
    const et = countrySettings(settings, 'ET');
    expect(tenderMethods(et)).toEqual(['Mobile Money']);
    expect(mobileChannels(et, false)).toEqual(['CBE_BIRR']);
    expect(tenderMethods(countrySettings(settings, 'KE'))).toEqual(['Cash', 'Card']);
    expect(countrySettings(settings, 'UG').posReceiptAddress).toBeUndefined();
    expect(tenderMethods({ ...et, cbeBirrEnabled: false })).toEqual([]);
});
it('limits exported settings and escapes CSV content', () => {
    expect(settingsSnapshot(settings, 'KE')).toEqual({ payment_mobile_money: false, posReceiptAddress: 'KE store' });
    expect(csvRow(['A,"B"', 23])).toBe('"A,""B""",23');
    expect(csvRow(['=1'])).toContain("'=1");
});
it('falls back to an allowed section when the current role changes', () => {
    const sections = visibleSettingsSections('group_ceo', true, false);
    expect(resolveSettingsTab(sections, 'finance', 'regions')).toBe('regions');
    expect(resolveSettingsTab([], 'general', 'audit')).toBeUndefined();
});
