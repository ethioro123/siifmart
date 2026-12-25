import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useCompetitiveSourcing } from '../../hooks/useDoubleBlindSourcing';
import { useData } from '../../contexts/DataContext';
import { countrySettings } from '../../utils/posSettings';
import type { CompetitiveSourcingWork } from '../../services/double-blind-sourcing.service';

export function CompetitiveSourcingTab({ countryCode }: { countryCode: string }) {
  const { settings } = useData();
  const activeCountryConfig = countrySettings(settings || {}, countryCode);
  const isPurchasingTaxEnabled = Boolean(activeCountryConfig.taxOnPurchasing);

  const { query, submit, openWeek } = useCompetitiveSourcing(countryCode);
  const [selected, setSelected] = useState<CompetitiveSourcingWork | null>(null);
  const [form, setForm] = useState({ itemPrice: '', deliveryCost: '', vatAmount: '', originMarket: '' });
  const [message, setMessage] = useState('');

  const selectItem = (item: CompetitiveSourcingWork) => {
    setForm({ itemPrice: '', deliveryCost: '', vatAmount: '', originMarket: '' });
    setSelected(item);
  };

  const openWeeklyCycle = async () => {
    const now = new Date();
    const deadline = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    try {
      await openWeek.mutateAsync({ weekStart: now.toISOString().slice(0, 10), deadline: deadline.toISOString() });
      setMessage('Weekly Market Pulse opened for active stores.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Weekly cycle could not be opened.'); }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setMessage('');
    try {
      const result = await submit.mutateAsync({
        poItemId: selected.poItemId,
        itemPrice: Number(form.itemPrice),
        deliveryCost: Number(form.deliveryCost || 0),
        vatAmount: isPurchasingTaxEnabled ? Number(form.vatAmount || 0) : 0,
        originMarket: form.originMarket,
      });
      setSelected(null);
      setForm({ itemPrice: '', deliveryCost: '', vatAmount: '', originMarket: '' });
      setMessage(result.status === 'revision_available' ? 'Above market benchmark — submit your best revised offer.' : result.status === 'ready' ? 'Offer is ready for the normal approval flow.' : 'Offer requires executive review.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Offer could not be submitted.'); }
  };

  return <section className="space-y-4">
    <div className="flex flex-col gap-4 rounded-3xl border border-[var(--theme-border)] bg-[var(--theme-bg-panel)] p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-semibold">Competitive Sourcing</h2><p className="mt-1 text-sm text-[var(--theme-text-secondary)]">Submit item and delivery costs separately. Market benchmarks remain blind.</p></div><button type="button" disabled={openWeek.isPending} onClick={() => void openWeeklyCycle()} className="min-h-11 rounded-full border border-[var(--theme-border)] px-4 text-sm font-semibold disabled:opacity-50">Open weekly market pulse</button></div>
    {message && <p role="status" className="text-sm text-[var(--theme-text-secondary)]">{message}</p>}
    {query.isLoading && <RefreshCw className="animate-spin" aria-label="Loading sourcing work" />}
    <div className="space-y-3">{(query.data ?? []).map(item => <article key={item.poItemId} className="flex flex-col gap-3 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-panel)] p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-mono text-[var(--theme-text-secondary)]">{item.poNumber} · {item.sku}</p><h3 className="font-semibold">{item.productName}</h3><p className="text-xs text-[var(--theme-text-secondary)]">{item.supplierName} → {item.destination}</p></div><button type="button" disabled={item.latestStatus === 'finalized'} onClick={() => selectItem(item)} className="min-h-11 rounded-full border px-4 text-sm font-semibold disabled:opacity-50">{item.attemptCount === 1 ? 'Submit revised offer' : item.latestStatus === 'finalized' ? 'Submitted' : 'Submit offer'}</button></article>)}</div>
    {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"><form onSubmit={save} className="w-full max-w-md space-y-3 rounded-3xl bg-[var(--theme-bg-panel)] p-5"><h3 className="text-lg font-semibold">{selected.productName}</h3><input required inputMode="numeric" placeholder={`Item unit price (${selected.currency})`} value={form.itemPrice} onChange={e => setForm({ ...form, itemPrice: e.target.value })} className="h-11 w-full rounded-xl border bg-transparent px-3" /><input inputMode="numeric" placeholder="Delivery cost" value={form.deliveryCost} onChange={e => setForm({ ...form, deliveryCost: e.target.value })} className="h-11 w-full rounded-xl border bg-transparent px-3" />{isPurchasingTaxEnabled && <input inputMode="numeric" placeholder="VAT amount" value={form.vatAmount} onChange={e => setForm({ ...form, vatAmount: e.target.value })} className="h-11 w-full rounded-xl border bg-transparent px-3" />}<input required placeholder="Origin market" value={form.originMarket} onChange={e => setForm({ ...form, originMarket: e.target.value })} className="h-11 w-full rounded-xl border bg-transparent px-3" /><div className="flex justify-end gap-2"><button type="button" onClick={() => setSelected(null)} className="min-h-11 rounded-full border px-4">Cancel</button><button disabled={submit.isPending} className="min-h-11 rounded-full bg-[var(--theme-primary)] px-4 text-[var(--theme-primary-text)]">Submit blind offer</button></div></form></div>}
  </section>;
}
