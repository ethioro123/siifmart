import React from 'react';
import { Link } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { useStore } from '../../contexts/CentralStore';
import { regionsService } from '../../services/regions.service';
import type { Region } from '../../types';
export function CountryBudgetReviews({ regions, country }: { regions: Region[]; country: string }) {
    const { user } = useStore();
    const authorized = ['group_ceo', 'country_managing_director', 'country_operations_director', 'country_finance_director', 'country_commercial_director', 'country_supply_chain_director'].includes(user?.role || '');
    const queries = useQueries({ queries: regions.map(region => ({ queryKey: ['country-region-budget', user?.id, country, region.code], queryFn: () => regionsService.getRegionBudgetStatus(region.code), enabled: Boolean(authorized && user?.id && country), staleTime: 60_000, retry: false })) });
    if (!authorized) return null;
    return <section aria-label="Regional budget control" className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Regional procurement budgets</h2><button className="min-h-11 rounded-xl border border-[var(--theme-border)] px-3 text-sm focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" onClick={() => queries.forEach(query => { void query.refetch(); })}>Refresh budgets</button></div><p className="text-sm text-[var(--theme-text-secondary)]">Current-month committed spend and approval limits from the regional budget service.</p><div className="grid gap-4 md:grid-cols-2">{regions.map((region, index) => {
        const query = queries[index]; const budget = query.data;
        return <article key={region.code} className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5"><h3 className="font-medium">{region.name}</h3>{query.isError || (query.isSuccess && !budget) ? <p role="alert">Budget evidence is unavailable.</p> : !budget ? <p role="status">Loading budget…</p> : <><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt>Committed spend ({budget.currency})</dt><dd>{budget.currentMonthSpend.toLocaleString()}</dd></div><div><dt>Monthly cap</dt><dd>{budget.monthlyBudget > 0 ? budget.monthlyBudget.toLocaleString() : 'No configured cap'}</dd></div><div><dt>Regional PO limit</dt><dd>{budget.autonomousPoLimit.toLocaleString()}</dd></div><div><dt>Budget status</dt><dd>{budget.isOverBudget ? 'Over budget' : budget.isNearCap ? 'Near budget cap' : 'Within configured limits'}</dd></div></dl><Link className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-[var(--theme-border)] px-3 text-sm focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" to={`/regional-ops?desk=operations&regionCode=${encodeURIComponent(region.code)}`}>Open regional controls</Link></>}</article>;
    })}</div></section>;
}
