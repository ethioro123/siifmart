// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { TerritoryOverview } from '../../components/regional-ops/TerritoryOverview';
import type { useTerritoryOverview } from '../../hooks/useTerritoryOverview';
const { state } = vi.hoisted(() => ({ state: { data: {} as ReturnType<typeof useTerritoryOverview> } }));
vi.mock('../../hooks/useTerritoryOverview', () => ({ useTerritoryOverview: () => state.data }));
vi.mock('../../hooks/useApprovalInbox', () => ({ useApprovalInbox: () => ({ enabled: true, isError: false, data: { total: 3, unavailable: 0 } }) }));
vi.mock('../../components/regional-ops/CountryBudgetReviews', () => ({ CountryBudgetReviews: () => <section>Budget controls</section> }));
vi.mock('../../components/employees/CountryPayrollReviewQueue', () => ({ CountryPayrollReviewQueue: () => <section>Country payroll reviews</section> }));
afterEach(cleanup);
function path() { const location = useLocation(); return <output data-testid="path">{location.pathname}{location.search}</output>; }
const RouteProbe = path;
function open(inspection = false, country = false) {
    state.data = { regionalSummaries: [], user: { id: 'director', role: 'country_managing_director', name: 'Country Director', avatar: '', title: 'Country Managing Director' }, country: 'ET', countryRole: true, complete: true, error: false, empty: false, regions: [{ code: 'ADD', country: 'ET', name: 'Addis', status: 'active' }, { code: 'ADA', country: 'ET', name: 'Adama', status: 'active' }],
        sites: [{ id: 'ada-store', name: 'Adama store', code: 'ADA-ST-01', type: 'Store', status: 'Active', country: 'ET', region_code: 'ADA' }], rows: [{ site_id: 'ada-store', today_sales_total: 10, today_sales_count: 1, monthly_sales_total: 10, monthly_po_spend: 0, open_register_count: 0, staff_count: 2, pending_po_count: 0, escalated_po_count: 0, variance_shift_count: 0, pending_picks: 0, in_progress_packs: 0, pending_receives: 1, overrides_24h: 0, sales_24h: 0, inventory_value: 0, low_stock_count: 4, out_of_stock_count: 0, optimal_stock_count: 0, total_skus: 4 }],
        inspection: inspection ? { id: 'ada-store', name: 'Adama store', code: 'ADA-ST-01', type: 'Store', status: 'Active', country: 'ET', region_code: 'ADA' } : undefined, requestedSite: inspection ? 'ada-store' : null, requestedRegion: null, refresh: vi.fn() } as ReturnType<typeof useTerritoryOverview>;
    state.data.regionalSummaries = state.data.regions.map(region => ({ region, rows: state.data.rows }));
    render(<MemoryRouter initialEntries={[inspection ? '/regional-ops?siteId=ada-store' : '/regional-ops']}><TerritoryOverview mode={country ? 'country' : undefined} /><RouteProbe /></MemoryRouter>);
}
it('shows a country overview, approvals and multiple regions without selecting any site', () => {
    open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('country overview');
    expect(screen.getByRole('region', { name: 'Territory approvals' }).textContent).toContain('3');
    expect(screen.getByRole('link', { name: /Addis/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Adama.*active/ })).toBeTruthy();
    fireEvent.click(screen.getByText(/Inspect a facility \(/));
    fireEvent.click(screen.getByRole('link', { name: /Adama store/ }));
    expect(screen.getByTestId('path').textContent).toBe('/regional-ops?siteId=ada-store');
});
it('marks facility detail read-only and provides a direct return to the whole country', () => {
    open(true);
    expect(screen.getByText(/Read-only facility detail/)).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Return to country overview/ }));
    expect(screen.getByTestId('path').textContent).toBe('/country-command');
});

it('opens Country Command with department management and regional comparison', () => {
    open(false, true);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Country Command');
    expect(screen.getByRole('navigation', { name: 'Country departments' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /People & leadership/ }).getAttribute('href')).toBe('/employees');
    expect(screen.getByRole('region', { name: 'Regional performance' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Open Adama Regional Command' }));
    expect(screen.getByTestId('path').textContent).toBe('/regional-ops?regionCode=ADA');
});
