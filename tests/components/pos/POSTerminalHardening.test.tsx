// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { discountCodesService } from '../../../services/discount-codes.service';
import { salesService } from '../../../services/sales.service';
import { supabase } from '../../../lib/supabase';
import { pos } from '../../../utils/translations/pos';
import { posNotifications } from '../../../utils/translations/posNotifications';
import POSTerminal from '../../../pages/POSTerminal';

const mockState = vi.hoisted(() => ({
  needsStoreSelection: true,
}));

vi.mock('../../../components/pos/POSContext', () => ({
  POSProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  usePOS: () => ({
    needsStoreSelection: mockState.needsStoreSelection,
    setReturnSearchId: vi.fn(),
    setIsReturnModalOpen: vi.fn(),
  }),
}));
vi.mock('../../../components/pos/POSProductGrid', () => ({ POSProductGrid: () => <div>Grid</div> }));
vi.mock('../../../components/pos/POSCartPanel', () => ({ POSCartPanel: () => <div>Cart</div> }));
vi.mock('../../../components/pos/POSModals', () => ({ POSModals: () => null }));
vi.mock('../../../components/Logo', () => ({ default: () => <span>Logo</span> }));
vi.mock('../../../contexts/DataContext', () => ({
  useData: () => ({
    sites: [
      { id: 'str-active', name: 'Active Store', type: 'Store', status: 'Active', country: 'ET' },
      { id: 'str-closed', name: 'Closed Store', type: 'Store', status: 'Closed', country: 'ET' },
      { id: 'wh-active', name: 'Active Warehouse', type: 'Warehouse', status: 'Active', country: 'ET' },
    ],
    setActiveSite: vi.fn(),
  }),
}));
vi.mock('../../../contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, currencySymbol: 'ETB' }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('POS service projections and bounds', () => {
  it('uses explicit columns and limit(100) for discountCodesService.getAll without cross-country fallback', async () => {
    const limitSpy = vi.fn().mockResolvedValue({ data: [], error: null });
    const orderSpy = vi.fn().mockReturnValue({ limit: limitSpy });
    const eqSpy = vi.fn().mockReturnValue({ order: orderSpy });
    const selectSpy = vi.fn().mockReturnValue({ eq: eqSpy });
    vi.spyOn(supabase, 'from').mockReturnValue({ select: selectSpy } as never);

    await discountCodesService.getAll('ke');
    expect(selectSpy.mock.calls[0]?.[0]).not.toBe('*');
    expect(eqSpy).toHaveBeenCalledWith('country_code', 'KE');
    expect(limitSpy).toHaveBeenCalledWith(100);
  });

  it('uses explicit columns for discountCodesService.validateCode', async () => {
    const maybeSingleSpy = vi.fn().mockResolvedValue({ data: null, error: null });
    const eqCountrySpy = vi.fn().mockReturnValue({ maybeSingle: maybeSingleSpy });
    const eqCodeSpy = vi.fn().mockReturnValue({ eq: eqCountrySpy });
    const selectSpy = vi.fn().mockReturnValue({ eq: eqCodeSpy });
    vi.spyOn(supabase, 'from').mockReturnValue({ select: selectSpy } as never);

    const res = await discountCodesService.validateCode('save10', 'ke');
    expect(res.valid).toBe(false);
    expect(selectSpy.mock.calls[0]?.[0]).not.toBe('*');
    expect(eqCodeSpy).toHaveBeenCalledWith('code', 'SAVE10');
    expect(eqCountrySpy).toHaveBeenCalledWith('country_code', 'KE');
  });

  it('uses explicit columns, country filter, and bounded limit for salesService.getTodaySales', async () => {
    const eqCountrySpy = vi.fn().mockResolvedValue({ data: [], error: null });
    const eqSiteSpy = vi.fn().mockReturnValue({ eq: eqCountrySpy });
    const limitSpy = vi.fn().mockReturnValue({ eq: eqSiteSpy });
    const orderSpy = vi.fn().mockReturnValue({ limit: limitSpy });
    const gteSpy = vi.fn().mockReturnValue({ order: orderSpy });
    const selectSpy = vi.fn().mockReturnValue({ gte: gteSpy });
    vi.spyOn(supabase, 'from').mockReturnValue({ select: selectSpy } as never);

    await salesService.getTodaySales('site-1', 'ke', 50);
    expect(selectSpy.mock.calls[0]?.[0]).not.toBe('*');
    expect(limitSpy).toHaveBeenCalledWith(50);
    expect(eqSiteSpy).toHaveBeenCalledWith('site_id', 'site-1');
    expect(eqCountrySpy).toHaveBeenCalledWith('country_code', 'KE');
  });
});

describe('POS notification translations', () => {
  it('includes non-empty en, am, and or translations for every key in posNotifications', () => {
    for (const [key, entry] of Object.entries(posNotifications)) {
      const value = entry as { en?: string; am?: string; or?: string };
      expect(pos[key], `Missing key ${key} in pos dictionary`).toBeDefined();
      expect(value.en?.trim().length, `${key}.en`).toBeGreaterThan(0);
      expect(value.am?.trim().length, `${key}.am`).toBeGreaterThan(0);
      expect(value.or?.trim().length, `${key}.or`).toBeGreaterThan(0);
    }
  });
});

describe('POSTerminal active store picker and landmarks', () => {
  it('shows only Active Store sites in the store picker', () => {
    mockState.needsStoreSelection = true;
    render(
      <MemoryRouter>
        <POSTerminal />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: 'Active Store' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Closed Store' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Active Warehouse' })).toBeNull();
  });

  it('does not render a nested main landmark in the POS terminal layout', () => {
    mockState.needsStoreSelection = false;
    const { container } = render(
      <MemoryRouter>
        <POSTerminal />
      </MemoryRouter>
    );
    expect(container.querySelector('main')).toBeNull();
    expect(container.querySelector('section[data-pos-terminal]')).toBeTruthy();
  });
});
