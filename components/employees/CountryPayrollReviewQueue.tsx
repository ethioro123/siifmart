import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useStore } from '../../contexts/CentralStore';
import { payrollRunsService } from '../../services/payroll-runs.service';
import { usePayrollCommands } from '../../hooks/usePayrollCommands';
import type { Site } from '../../types';
const control = 'min-h-11 rounded-xl border border-[var(--theme-border)] px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50';
export function CountryPayrollReviewQueue({ country, sites }: { country: string; sites: Pick<Site, 'id' | 'name'>[] }) {
    const { user } = useStore();
    const [page, setPage] = useState(0);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [notes, setNotes] = useState('');
    const [message, setMessage] = useState('');
    const canHR = ['group_ceo', 'group_chro', 'country_managing_director', 'country_hr_director'].includes(user?.role || '');
    const canFinance = ['group_ceo', 'group_cfo', 'country_managing_director', 'country_finance_director'].includes(user?.role || '');
    const query = useQuery({ queryKey: ['country-payroll-review', user?.id, country, page], queryFn: () => payrollRunsService.reviewQueue(country, page), enabled: Boolean(country && (canHR || canFinance)), staleTime: 30_000 });
    const command = usePayrollCommands();
    const selected = query.data?.find(run => run.id === selectedId && run.countryCode === country);
    const sign = async (action: 'hr' | 'finance') => {
        if (!selected || notes.trim().length < 10) return;
        setMessage('');
        try {
            await command.mutateAsync({ action, id: selected.id, notes: notes.trim() });
            setSelectedId(null); setNotes(''); setMessage('Payroll review saved.'); await query.refetch();
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Payroll review failed.'); }
    };
    if (!canHR && !canFinance) return null;
    return <section aria-label="Country payroll reviews" className="rounded-3xl bg-[var(--theme-bg-subtle)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Country payroll reviews</h2><button className={control} onClick={() => void query.refetch()}>Refresh payroll</button></div>
        <p className="text-sm text-[var(--theme-text-secondary)]">Review a specific workplace payroll run across your country. No site switch is required. HR and Finance require separate signatories.</p>
        {message && <p role="status">{message}</p>}
        {query.isError ? <p role="alert">Payroll reviews could not be loaded. Refresh to retry.</p> : query.isPending ? <p role="status">Loading payroll reviews…</p> : !query.data?.length ? <p>No payroll runs on this page need review.</p> : <ul className="divide-y divide-[var(--theme-border)]">{query.data.filter(run => run.countryCode === country).map(run => <li key={run.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{run.period} · {sites.find(site => site.id === run.siteId)?.name || run.siteId || 'Workplace unavailable'}</p><p className="text-sm text-[var(--theme-text-secondary)]">{run.status} · {run.employeeCount} employees · {run.currency} {run.totalNetPayout.toLocaleString()}</p></div><button className={control} onClick={() => { setSelectedId(run.id); setNotes(''); setMessage(''); }}>Review payroll</button></li>)}</ul>}
        {selected && <div className="space-y-3 border-t border-[var(--theme-border)] pt-4"><h3 className="font-semibold">Review {selected.period} · {sites.find(site => site.id === selected.siteId)?.name || selected.siteId}</h3>
            <p className="text-sm">Gross: {selected.currency} {selected.totalGrossSalaries.toLocaleString()} · Bonuses: {selected.totalBonuses.toLocaleString()} · Deductions: {selected.totalDeductions.toLocaleString()} · Net: {selected.totalNetPayout.toLocaleString()}</p>
            <p className="text-sm">Prepared by: {selected.initiatedBy} · HR: {selected.hrApprovedBy || 'Pending'} · Finance: {selected.financeApprovedBy || 'Pending'}</p>
            <label className="block text-sm">Review evidence and reason (at least 10 characters)<textarea value={notes} onChange={event => setNotes(event.target.value)} className="mt-2 block min-h-24 w-full rounded-xl bg-[var(--theme-bg-card)] p-3 focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" /></label>
            <div className="flex flex-wrap gap-3">{canHR && selected.initiatedById !== user?.id && !selected.hrApprovedById && selected.financeApprovedById !== user?.id && <button className={control} disabled={command.isPending || notes.trim().length < 10} onClick={() => void sign('hr')}>Certify as HR</button>}
                {canFinance && selected.initiatedById !== user?.id && selected.hrApprovedById && !selected.financeApprovedById && selected.hrApprovedById !== user?.id && <button className={control} disabled={command.isPending || notes.trim().length < 10} onClick={() => void sign('finance')}>Sign as Finance</button>}
                <button className={control} onClick={() => setSelectedId(null)}>Close review</button></div>
        </div>}
        <nav aria-label="Payroll review pages" className="flex items-center gap-3"><button className={control} disabled={page === 0} onClick={() => { setPage(page - 1); setSelectedId(null); }}>Previous</button><span>Page {page + 1}</span><button className={control} disabled={(query.data?.length || 0) < 25} onClick={() => { setPage(page + 1); setSelectedId(null); }}>Next</button></nav>
    </section>;
}
