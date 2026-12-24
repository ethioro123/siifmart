// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GroupSummary } from '../../components/dashboard/shared/GroupSummary';
import { ExecutiveAttentionStrip } from '../../components/dashboard/shared/ExecutiveAttentionStrip';
import { SalesTrendPanel } from '../../components/dashboard/shared/SalesTrendPanel';
import { DashboardLocations } from '../../components/dashboard/shared/DashboardLocations';
import { summarizeOperatingRows } from '../../utils/dashboardAnalytics';
import type { useGroupCommand } from '../../hooks/useGroupCommand';
import type { useDashboardData } from '../../hooks/useDashboardData';

vi.mock('../../components/dashboard/shared/ChartExplorer', () => ({
    ChartExplorer: ({ title, datasets }: { title: string; datasets: Array<{ id: string; label: string }> }) => (
        <section aria-label={title}>
            <h2>{title}</h2>
            <ul>
                {datasets.map(ds => (
                    <li key={ds.id}>{ds.label}</li>
                ))}
            </ul>
        </section>
    ),
}));

vi.mock('../../components/dashboard/shared/MeasuredChart', () => ({
    MeasuredChart: ({ children }: { children: React.ReactNode }) => <div data-testid="measured-chart">{children}</div>,
}));

afterEach(cleanup);

describe('Upgraded Global, Country & Regional dashboard components', () => {
    it('renders sovereign per-country executive cards and non-currency group pulse in GroupSummary', () => {
        const group = {
            enabled: true,
            refresh: vi.fn(),
            countries: [
                {
                    country: { code: 'ET', name: 'Ethiopia', currencyCode: 'ETB' },
                    query: {
                        isSuccess: true,
                        isError: false,
                        data: {
                            regions: [{ code: 'ET-ADD', country: 'ET', monthly_procurement_budget: 100000 }],
                            rows: [
                                {
                                    site_id: 'et-1',
                                    today_sales_total: 42000,
                                    today_sales_count: 21,
                                    monthly_sales_total: 610000,
                                    monthly_po_spend: 55000,
                                    open_register_count: 3,
                                    staff_count: 18,
                                    pending_po_count: 2,
                                    escalated_po_count: 1,
                                    variance_shift_count: 1,
                                    pending_picks: 5,
                                    in_progress_packs: 2,
                                    pending_receives: 3,
                                    overrides_24h: 2,
                                    sales_24h: 40,
                                    inventory_value: 950000,
                                    low_stock_count: 4,
                                    out_of_stock_count: 1,
                                    optimal_stock_count: 95,
                                    total_skus: 100,
                                },
                            ],
                        },
                    },
                },
                {
                    country: { code: 'KE', name: 'Kenya', currencyCode: 'KES' },
                    query: {
                        isSuccess: true,
                        isError: false,
                        data: {
                            regions: [{ code: 'KE-NRB', country: 'KE', monthly_procurement_budget: 200000 }],
                            rows: [
                                {
                                    site_id: 'ke-1',
                                    today_sales_total: 15000,
                                    today_sales_count: 15,
                                    monthly_sales_total: 320000,
                                    monthly_po_spend: 40000,
                                    open_register_count: 2,
                                    staff_count: 12,
                                    pending_po_count: 0,
                                    escalated_po_count: 0,
                                    variance_shift_count: 0,
                                    pending_picks: 0,
                                    in_progress_packs: 0,
                                    pending_receives: 0,
                                    overrides_24h: 0,
                                    sales_24h: 20,
                                    inventory_value: 410000,
                                    low_stock_count: 0,
                                    out_of_stock_count: 0,
                                    optimal_stock_count: 50,
                                    total_skus: 50,
                                },
                            ],
                        },
                    },
                },
            ],
        } as unknown as ReturnType<typeof useGroupCommand>;

        render(<GroupSummary group={group} />);

        expect(screen.getByText('Active sovereign markets')).toBeTruthy();
        expect(screen.getByText('2 / 2')).toBeTruthy();
        expect(screen.getByText('Ethiopia · ETB')).toBeTruthy();
        expect(screen.getByText('Kenya · KES')).toBeTruthy();
        expect(screen.getByText('Attention needed')).toBeTruthy();
        expect(screen.getByText('Operating normally')).toBeTruthy();
        expect(screen.getByText('Today sales (ETB)')).toBeTruthy();
        expect(screen.getByText('Today sales (KES)')).toBeTruthy();
        expect(screen.getByText('Cash variance shifts')).toBeTruthy();
        expect(screen.getByText('24h override rate')).toBeTruthy();
        // Never sums ETB + KES (42000 + 15000 = 57000 must not appear)
        expect(screen.queryByText(/57,000/)).toBeNull();
    });

    it('surfaces factual operational exceptions and all-clear states in ExecutiveAttentionStrip', () => {
        const risky = summarizeOperatingRows([
            { site_id: 's1', variance_shift_count: 2, escalated_po_count: 1, out_of_stock_count: 3, pending_picks: 4 },
        ]);
        const { rerender } = render(
            <ExecutiveAttentionStrip summary={risky} facilityCount={5} scopeLabel="All regions" />
        );
        expect(screen.getByText('Active operational exceptions')).toBeTruthy();
        expect(screen.getByText(/Cash variance shifts/)).toBeTruthy();
        expect(screen.getByText(/POs above regional limit/)).toBeTruthy();
        expect(screen.getByText(/Out-of-stock SKUs/)).toBeTruthy();

        const clean = summarizeOperatingRows([{ site_id: 's1', optimal_stock_count: 50, total_skus: 50 }]);
        rerender(<ExecutiveAttentionStrip summary={clean} facilityCount={5} scopeLabel="All regions" />);
        expect(screen.getByText(/No active operational exceptions across 5 facilities/)).toBeTruthy();
    });

    it('renders chronological sales timeline with revenue/transaction toggles in SalesTrendPanel', () => {
        render(
            <SalesTrendPanel
                currencySymbol="ETB"
                dateRange="This Quarter"
                sales={[
                    { date: '2026-12-10T10:00:00Z', total: 4000, status: 'Completed' },
                    { date: '2026-12-11T10:00:00Z', total: 6500, status: 'Completed' },
                ]}
            />
        );

        expect(screen.getByText('Revenue & order timeline')).toBeTruthy();
        expect(screen.getByText(/View daily sales table \(2 days\)/)).toBeTruthy();

        const txBtn = screen.getByRole('button', { name: 'Transactions' });
        fireEvent.click(txBtn);
        expect(txBtn.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByText('2 orders')).toBeTruthy();
    });

    it('filters facilities by type and opens rich region & facility inspectors in DashboardLocations', () => {
        const data = {
            user: { id: 'u1', role: 'country_managing_director' },
            country: 'ET',
            territorial: true,
            countryWide: true,
            complete: true,
            rows: [
                {
                    site_id: 'st-1',
                    today_sales_total: 25000,
                    today_sales_count: 10,
                    monthly_sales_total: 400000,
                    monthly_po_spend: 50000,
                    open_register_count: 2,
                    staff_count: 11,
                    pending_po_count: 1,
                    escalated_po_count: 1,
                    variance_shift_count: 1,
                    pending_picks: 0,
                    in_progress_packs: 0,
                    pending_receives: 2,
                    overrides_24h: 1,
                    sales_24h: 25,
                    inventory_value: 210000,
                    low_stock_count: 3,
                    out_of_stock_count: 1,
                    optimal_stock_count: 46,
                    total_skus: 50,
                },
            ],
            territory: {
                regions: [{ code: 'ET-ADD', name: 'Addis Ababa', country: 'ET', status: 'active', default_currency: 'ETB', autonomous_po_limit: 10000000, monthly_procurement_budget: 200000 }],
                sites: [
                    { id: 'st-1', name: 'Bole Flagship', code: 'ADD-ST-01', type: 'Store', status: 'Active', country: 'ET', region_code: 'ET-ADD' },
                    { id: 'wh-1', name: 'Adama Hub', code: 'ADA-WH-01', type: 'Warehouse', status: 'Active', country: 'ET', region_code: 'ET-ADD' },
                ],
                regionalSummaries: [
                    {
                        region: { code: 'ET-ADD', name: 'Addis Ababa' },
                        rows: [{ site_id: 'st-1', today_sales_total: 25000, monthly_sales_total: 400000, monthly_po_spend: 50000, staff_count: 11, open_register_count: 2, optimal_stock_count: 46, low_stock_count: 3, out_of_stock_count: 1, total_skus: 50, escalated_po_count: 1, variance_shift_count: 1 }],
                    },
                ],
            },
            workplace: { allowed: false, site: null },
        } as unknown as ReturnType<typeof useDashboardData>;

        render(
            <MemoryRouter initialEntries={['/dashboard']}>
                <DashboardLocations data={data} />
            </MemoryRouter>
        );

        fireEvent.click(screen.getByText('Locations (2)'));
        fireEvent.click(screen.getByRole('button', { name: 'Warehouses' }));
        expect(screen.getByText('Adama Hub')).toBeTruthy();
        expect(screen.queryByText('Bole Flagship')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        fireEvent.click(screen.getByRole('button', { name: /Addis Ababa/i }));
        expect(screen.getByRole('dialog', { name: 'Addis Ababa' })).toBeTruthy();
        expect(screen.getByText(/Facilities in Addis Ababa \(2\)/)).toBeTruthy();
    });
});
