// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import GamificationSettings from '../../../components/settings/GamificationSettings';

const mocks = vi.hoisted(() => ({
    mutate: vi.fn(),
    getData: vi.fn(() => ({
        effectiveCountry: 'KE',
        settings: {
            country: 'ET',
            countryConfigs: {
                KE: { posBonusEnabled: true, bonusEnabled: false, dcPointsEnabled: true },
                ET: { posBonusEnabled: false, bonusEnabled: true, dcPointsEnabled: false }
            }
        }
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

afterEach(() => {
    mocks.getData.mockReset();
    mocks.mutate.mockClear();
});

it('reads and updates only the active country even when the configured default differs', () => {
    const view = render(<GamificationSettings />);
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

    const previous = mocks.getData();
    mocks.getData.mockReturnValue({ ...previous, effectiveCountry: 'ET' });
    view.rerender(<GamificationSettings />);
    expect(store.getAttribute('aria-checked')).toBe('false');
    expect(warehouse.getAttribute('aria-checked')).toBe('true');
    expect(dc.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(dc);
    expect(mocks.mutate).toHaveBeenNthCalledWith(2, {
        country: 'ET', section: 'participation', changes: { dcPointsEnabled: true }
    });
});
