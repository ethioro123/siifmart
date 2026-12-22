import React, { useState } from 'react';
import { Phone, RefreshCw } from 'lucide-react';
import { useMarketPulse } from '../../hooks/useDoubleBlindSourcing';
import type { MarketPulseAssignment } from '../../services/double-blind-sourcing.service';

export function WeeklyMarketPulseTab() {
  const { query, submit } = useMarketPulse();
  const [selected, setSelected] = useState<MarketPulseAssignment | null>(null);
  const [form, setForm] = useState({ goodsPrice: '', wholesalerName: '', wholesalerPhone: '', marketArea: '', stockAvailable: true, deliveryMode: 'supplier_free' as 'supplier_free' | 'separate_transport', transportFee: '', transporterPhone: '', vehicleTier: 'Pickup' as 'Bajaj' | 'Pickup' | 'Isuzu' | 'FSR' | 'Other' });
  const [message, setMessage] = useState('');

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setMessage('');
    try {
      await submit.mutateAsync({
        assignmentId: selected.assignmentId, goodsPrice: Number(form.goodsPrice), wholesalerName: form.wholesalerName,
        wholesalerPhone: form.wholesalerPhone, marketArea: form.marketArea, stockAvailable: form.stockAvailable,
        deliveryMode: form.deliveryMode, transportFee: Number(form.transportFee || 0),
        transporterPhone: form.transporterPhone || undefined, vehicleTier: form.deliveryMode === 'separate_transport' ? form.vehicleTier : undefined
      });
      setSelected(null); setMessage('Market quote submitted.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Quote could not be submitted.'); }
  };

  return <section className="space-y-4">
    <div className="rounded-3xl border border-[var(--theme-border)] bg-[var(--theme-bg-panel)] p-5">
      <h2 className="text-lg font-semibold">Weekly Market Pulse</h2>
      <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">Phone-check current wholesale goods and delivery availability for your assigned items.</p>
    </div>
    {message && <p role="status" className="text-sm text-[var(--theme-text-secondary)]">{message}</p>}
    {query.isLoading && <RefreshCw className="animate-spin" aria-label="Loading assignments" />}
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {(query.data ?? []).map(item => <article key={item.assignmentId} className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-panel)] p-4">
        <p className="text-xs font-mono text-[var(--theme-text-secondary)]">{item.sku}</p>
        <h3 className="mt-1 font-semibold">{item.productName}</h3>
        <p className="mt-1 text-xs text-[var(--theme-text-secondary)]">{[item.brand,item.size,item.unit,item.packQuantity ? `Pack ${item.packQuantity}` : ''].filter(Boolean).join(' · ')}</p>
        <button type="button" disabled={item.status !== 'open'} onClick={() => setSelected(item)} className="mt-4 min-h-11 w-full rounded-full border border-[var(--theme-border)] text-sm font-semibold disabled:opacity-50"><Phone size={15} className="mr-2 inline" />{item.status === 'open' ? 'Enter phone quote' : 'Submitted'}</button>
      </article>)}
    </div>
    {selected && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"><form onSubmit={save} className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-3xl bg-[var(--theme-bg-panel)] p-5">
      <h3 className="text-lg font-semibold">{selected.productName}</h3>
      <input required inputMode="numeric" placeholder="Wholesale unit price" value={form.goodsPrice} onChange={e=>setForm({...form,goodsPrice:e.target.value})} className="h-11 w-full rounded-xl border bg-transparent px-3" />
      <input required placeholder="Wholesaler name" value={form.wholesalerName} onChange={e=>setForm({...form,wholesalerName:e.target.value})} className="h-11 w-full rounded-xl border bg-transparent px-3" />
      <input required type="tel" placeholder="Active phone number" value={form.wholesalerPhone} onChange={e=>setForm({...form,wholesalerPhone:e.target.value})} className="h-11 w-full rounded-xl border bg-transparent px-3" />
      <input required placeholder="Market or area" value={form.marketArea} onChange={e=>setForm({...form,marketArea:e.target.value})} className="h-11 w-full rounded-xl border bg-transparent px-3" />
      <select value={form.deliveryMode} onChange={e=>setForm({...form,deliveryMode:e.target.value as typeof form.deliveryMode})} className="h-11 w-full rounded-xl border bg-transparent px-3"><option value="supplier_free">Supplier delivers free</option><option value="separate_transport">Separate transport quote</option></select>
      {form.deliveryMode === 'separate_transport' && <><input required inputMode="numeric" placeholder="Transport fee" value={form.transportFee} onChange={e=>setForm({...form,transportFee:e.target.value})} className="h-11 w-full rounded-xl border bg-transparent px-3" /><input required type="tel" placeholder="Transporter phone" value={form.transporterPhone} onChange={e=>setForm({...form,transporterPhone:e.target.value})} className="h-11 w-full rounded-xl border bg-transparent px-3" /></>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.stockAvailable} onChange={e=>setForm({...form,stockAvailable:e.target.checked})} />Wholesale stock available</label>
      <div className="flex justify-end gap-2"><button type="button" onClick={()=>setSelected(null)} className="min-h-11 rounded-full border px-4">Cancel</button><button disabled={submit.isPending} className="min-h-11 rounded-full bg-[var(--theme-primary)] px-4 text-[var(--theme-primary-text)]">Submit quote</button></div>
    </form></div>}
  </section>;
}
