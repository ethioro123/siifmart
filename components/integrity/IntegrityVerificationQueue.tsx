import { useState } from 'react';
import { PhoneCall, RefreshCw, ShieldCheck } from 'lucide-react';
import { useIntegrityVerificationQueue } from '../../hooks/useIntegrityEngine';
import type { IntegrityCallResult, IntegrityVerificationCall } from '../../services/integrity-engine.service';

export function IntegrityVerificationQueue({ countryCode, userId }: { countryCode: string; userId?: string }) {
  const { query, claim, resolve } = useIntegrityVerificationQueue(countryCode);
  const [selected, setSelected] = useState<IntegrityVerificationCall | null>(null);
  const [result, setResult] = useState<IntegrityCallResult>('confirmed');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');

  const claimCall = async (call: IntegrityVerificationCall) => {
    setMessage('');
    try { await claim.mutateAsync(call.callId); setMessage('Verification call assigned to your active account.'); }
    catch { setMessage('The call could not be assigned. Refresh to check its current status.'); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selected) return; setMessage('');
    try {
      await resolve.mutateAsync({ callId: selected.callId, result, notes });
      setSelected(null); setNotes(''); setResult('confirmed'); setMessage('The observed call result was saved.');
    } catch { setMessage('The call result was not saved. Check the required notes and retry.'); }
  };

  return <section className="space-y-4" aria-labelledby="verification-queue-title">
    <header className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-5">
      <div><h2 id="verification-queue-title" className="flex items-center gap-2 text-lg font-semibold"><PhoneCall size={20} />Supplier Verification Call Queue</h2>
        <p className="mt-1 max-w-2xl text-sm text-[var(--theme-text-secondary)]">Record only what the trader confirms during the independent call. Procurement comparisons and personnel-case information remain hidden.</p></div>
      <button type="button" onClick={() => query.refetch()} disabled={query.isFetching} className="ui-action ui-action--secondary min-h-11"><RefreshCw size={17} className={query.isFetching ? 'animate-spin motion-reduce:animate-none' : ''} />Refresh</button>
    </header>
    {message && <p role="status" className="text-sm text-[var(--theme-text-secondary)]">{message}</p>}
    {query.isLoading && <p role="status">Loading verification calls…</p>}
    {query.isError && <p role="alert" className="text-[var(--theme-status-danger-text)]">Verification calls are unavailable.</p>}
    <div className="space-y-3">{(query.data ?? []).map(call => <article key={call.callId} className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-mono text-[var(--theme-text-secondary)]">{call.sku} · {call.marketArea}</p><h3 className="font-semibold">{call.productName}</h3>
        <p className="mt-1 text-sm">{call.traderName} · <a className="underline" href={`tel:${call.traderPhone}`}>{call.traderPhone}</a></p>
        <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">Declared price: {Math.round(call.declaredPrice).toLocaleString()} · Stock {call.stockAvailable ? 'reported available' : 'reported unavailable'}</p></div>
        <span className="rounded-full border border-[var(--theme-border)] px-3 py-1 text-xs font-semibold">{call.priority} · {call.status.replace('_', ' ')}</span></div>
      <div className="mt-4 flex flex-wrap gap-2">{call.status === 'pending' && <button type="button" onClick={() => void claimCall(call)} disabled={claim.isPending} className="ui-action ui-action--secondary min-h-11">Assign to me</button>}
        {call.status === 'in_progress' && call.assignedTo === userId && <button type="button" onClick={() => setSelected(call)} className="ui-action ui-action--primary min-h-11"><ShieldCheck size={17} />Record observed result</button>}
        {call.status === 'completed' && <p className="text-sm text-[var(--theme-text-secondary)]">Recorded result: {call.result ?? 'unavailable'}</p>}</div>
    </article>)}</div>
    {!query.isLoading && (query.data?.length ?? 0) === 0 && <p className="rounded-2xl border border-[var(--theme-border)] p-5 text-sm text-[var(--theme-text-secondary)]">No calls are currently queued.</p>}
    {selected && <div className="workspace-modal fixed inset-0 z-50 grid place-items-center bg-[color-mix(in_srgb,var(--theme-overlay)_70%,transparent)] p-4"><form onSubmit={submit} className="ui-dialog w-full max-w-lg space-y-4 p-5" role="dialog" aria-modal="true" aria-labelledby="call-result-title">
      <h3 id="call-result-title" className="text-lg font-semibold">Record independent call result</h3>
      <label className="block space-y-1 text-sm"><span>Observed result</span><select value={result} onChange={e => setResult(e.target.value as IntegrityCallResult)} className="ui-input min-h-11 w-full"><option value="confirmed">Confirmed</option><option value="discrepancy">Discrepancy</option><option value="fake">Fake quote</option><option value="unreachable">Unreachable</option></select></label>
      <label className="block space-y-1 text-sm"><span>Call notes {result === 'confirmed' ? '(optional)' : '(required)'}</span><textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} rows={4} className="ui-input w-full" /></label>
      <div className="flex justify-end gap-2"><button type="button" onClick={() => setSelected(null)} className="ui-action ui-action--secondary min-h-11">Cancel</button><button disabled={resolve.isPending} className="ui-action ui-action--primary min-h-11">Save observed result</button></div>
    </form></div>}
  </section>;
}
