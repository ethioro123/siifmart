import React, { useMemo, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { Supplier } from '../../types';

type SettlementChannel = 'Bank_Transfer' | 'Telebirr' | 'M_Pesa';

interface SettlementVerificationModalProps {
  supplier: Supplier;
  busy: boolean;
  onClose: () => void;
  onConfirm: (details: {
    channel: SettlementChannel;
    accountName: string;
    accountReference: string;
  }) => Promise<unknown>;
}

export function SettlementVerificationModal({
  supplier,
  busy,
  onClose,
  onConfirm
}: SettlementVerificationModalProps) {
  const channels = useMemo<SettlementChannel[]>(
    () => supplier.countryCode === 'KE' ? ['Bank_Transfer', 'M_Pesa'] : ['Bank_Transfer', 'Telebirr'],
    [supplier.countryCode]
  );
  const [channel, setChannel] = useState<SettlementChannel>('Bank_Transfer');
  const [accountName, setAccountName] = useState(supplier.bankAccountName ?? '');
  const [accountReference, setAccountReference] = useState(supplier.bankAccountNumber ?? '');
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (accountName.trim().length < 2 || accountReference.trim().length < 4) {
      setError('Enter the verified account name and account or wallet reference.');
      return;
    }
    try {
      await onConfirm({ channel, accountName: accountName.trim(), accountReference: accountReference.trim() });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Settlement verification failed.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl border border-[var(--theme-border)] bg-[var(--theme-bg-panel)] p-5 shadow-xl" aria-labelledby="settlement-verification-title">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="settlement-verification-title" className="flex items-center gap-2 text-lg font-semibold text-[var(--theme-text-primary)]">
              <ShieldCheck size={19} aria-hidden="true" /> Settlement verification
            </h2>
            <p className="mt-1 text-xs text-[var(--theme-text-secondary)]">Independently confirm the cashless payout account for {supplier.name}.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-full p-2 text-[var(--theme-text-secondary)]" aria-label="Close settlement verification"><X size={18} /></button>
        </div>

        <div className="mt-5 space-y-4">
          <label className="block text-xs font-semibold text-[var(--theme-text-primary)]">Payment channel
            <select value={channel} onChange={event => setChannel(event.target.value as SettlementChannel)} className="mt-1.5 h-11 w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] px-3 text-sm">
              {channels.map(value => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[var(--theme-text-primary)]">Verified account name
            <input value={accountName} onChange={event => setAccountName(event.target.value)} autoComplete="off" className="mt-1.5 h-11 w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] px-3 text-sm" />
          </label>
          <label className="block text-xs font-semibold text-[var(--theme-text-primary)]">Account or wallet reference
            <input value={accountReference} onChange={event => setAccountReference(event.target.value)} autoComplete="off" className="mt-1.5 h-11 w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] px-3 text-sm" />
          </label>
        </div>

        {error && <p role="alert" className="mt-3 text-xs text-[var(--theme-status-danger-text)]">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="h-10 rounded-full border border-[var(--theme-border)] px-4 text-xs font-semibold">Cancel</button>
          <button type="submit" disabled={busy} className="h-10 rounded-full bg-[var(--theme-primary)] px-4 text-xs font-semibold text-[var(--theme-primary-text)] disabled:opacity-50">{busy ? 'Verifying…' : 'Verify payout account'}</button>
        </div>
      </form>
    </div>
  );
}
