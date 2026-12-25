// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CompetitiveSourcingTab } from '../../../components/procurement/CompetitiveSourcingTab';
import { mapPoSortToQuery } from '../../../hooks/usePurchaseOrderMutations';
import { procurementGovernanceService } from '../../../services/procurement-governance.service';
import { supabase } from '../../../lib/supabase';

const mocks = vi.hoisted(() => ({
  taxOnPurchasing: false,
  submitMutateAsync: vi.fn().mockResolvedValue({ status: 'ready' }),
}));

vi.mock('../../../contexts/DataContext', () => ({
  useData: () => ({
    settings: {
      country: 'ET',
      countryConfigs: {
        ET: { taxOnPurchasing: mocks.taxOnPurchasing },
        KE: { taxOnPurchasing: mocks.taxOnPurchasing },
      },
    },
  }),
}));

vi.mock('../../../hooks/useDoubleBlindSourcing', () => ({
  useCompetitiveSourcing: () => ({
    query: {
      isLoading: false,
      data: [{
        poItemId: 'poi-1',
        poNumber: 'ETPO0001',
        sku: 'ET-OIL-01',
        productName: 'Cooking Oil 5L',
        supplierName: 'Addis Foods',
        destination: 'Addis DC',
        currency: 'ETB',
        attemptCount: 0,
        latestStatus: 'open',
      }],
    },
    submit: { isPending: false, mutateAsync: mocks.submitMutateAsync },
    openWeek: { isPending: false, mutateAsync: vi.fn() },
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mocks.taxOnPurchasing = false;
});

describe('CompetitiveSourcingTab tax configuration guard', () => {
  it('hides the VAT input when purchasing tax is disabled for the active country', () => {
    mocks.taxOnPurchasing = false;
    render(<CompetitiveSourcingTab countryCode="ET" />);
    fireEvent.click(screen.getByRole('button', { name: 'Submit offer' }));
    expect(screen.queryByPlaceholderText(/VAT/i)).toBeNull();
  });

  it('shows the VAT input when purchasing tax is enabled for the active country', () => {
    mocks.taxOnPurchasing = true;
    render(<CompetitiveSourcingTab countryCode="KE" />);
    fireEvent.click(screen.getByRole('button', { name: 'Submit offer' }));
    expect(screen.getByPlaceholderText('VAT amount')).toBeTruthy();
  });
});

describe('mapPoSortToQuery', () => {
  it('maps all five PO sort options to Supabase column and direction', () => {
    expect(mapPoSortToQuery('dateDesc')).toEqual({ sortBy: 'created_at', sortDir: 'desc' });
    expect(mapPoSortToQuery('dateAsc')).toEqual({ sortBy: 'created_at', sortDir: 'asc' });
    expect(mapPoSortToQuery('amountDesc')).toEqual({ sortBy: 'total_amount', sortDir: 'desc' });
    expect(mapPoSortToQuery('amountAsc')).toEqual({ sortBy: 'total_amount', sortDir: 'asc' });
    expect(mapPoSortToQuery('priority')).toEqual({ sortBy: 'priority', sortDir: 'asc' });
    expect(mapPoSortToQuery(undefined)).toEqual({ sortBy: 'created_at', sortDir: 'desc' });
  });
});

describe('procurementGovernanceService query hygiene', () => {
  it('uses explicit projections, bounded limit, and throws on Supabase errors', async () => {
    const limitSpy = vi.fn().mockResolvedValue({ data: null, error: { message: 'Permission denied' } });
    const orderSpy = vi.fn().mockReturnValue({ limit: limitSpy });
    const eqSpy = vi.fn().mockReturnValue({ order: orderSpy });
    const selectSpy = vi.fn().mockReturnValue({ eq: eqSpy });

    vi.spyOn(supabase, 'from').mockReturnValue({ select: selectSpy } as never);

    await expect(procurementGovernanceService.getScorecards('ET')).rejects.toMatchObject({
      message: 'Permission denied',
    });

    const selectedCols = String(selectSpy.mock.calls[0]?.[0] || '');
    expect(selectedCols).not.toBe('*');
    expect(selectedCols).toContain('supplier_id');
    expect(eqSpy).toHaveBeenCalledWith('country_code', 'ET');
    expect(limitSpy).toHaveBeenCalledWith(25);
  });

  it('rejects empty country codes instead of defaulting to ET', async () => {
    await expect(procurementGovernanceService.getContracts('')).rejects.toThrow(/Country code is required/);
  });
});
