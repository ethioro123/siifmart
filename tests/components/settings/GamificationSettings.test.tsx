// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import GamificationSettings from '../../../components/settings/GamificationSettings';

const mocks = vi.hoisted(() => ({
    mutate: vi.fn(),
    getData: vi.fn(() => ({
        effectiveCountry: 'KE',
        settings: { countryConfigs: { KE: { posBonusEnabled: true, bonusEnabled: false, dcPointsEnabled: true } } }
    }))
}));
vi.mock('../../../contexts/DataContext', () => ({ useData: mocks.getData }));
vi.mock('../../../hooks/useGamificationSettingsMutation', () => ({
    useGamificationSettingsMutation: () => ({ canSave: true, save: { mutate: mocks.mutate, isPending: false } })
}));
vi.mock('../../../components/settings/gamification/GamificationContext', () => ({}));
vi.mock('../../../components/settings/gamification/hooks/useGamificationState', () => ({}));
vi.mock('../../../components/settings/gamification/WarehouseTab', () => ({}));
vi.mock('../../../components/settings/gamification/WarehouseRuleModal', () => ({}));
vi.mock('../../../components/settings/gamification/BonusTierModal', () => ({}));

it('shows the saved state independently and updates only the selected workplace in the active country', () => {
    render(<GamificationSettings />);
    const store = screen.getByRole('switch', { name: 'Stores points' });
    const warehouse = screen.getByRole('switch', { name: 'Warehouses points' });
    const dc = screen.getByRole('switch', { name: 'Distribution centers points' });
    expect(store.getAttribute('aria-checked')).toBe('true');
    expect(warehouse.getAttribute('aria-checked')).toBe('false');
    expect(dc.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(dc);
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
        country: 'KE', section: 'participation', changes: { dcPointsEnabled: false }
    });
    expect(dc.getAttribute('aria-checked')).toBe('true');
});
