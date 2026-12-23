import { useState } from 'react';
import { Download, RefreshCw, ShieldAlert } from 'lucide-react';
import { useExecutiveIntegrityVault } from '../../hooks/useIntegrityEngine';
import { downloadIntegrityEvidencePacket } from '../../utils/integrityEvidenceExport';

export function ExecutiveIntegrityVault({ countryCode }: { countryCode: string }) {
  const { cases, rewards, refresh, packet } = useExecutiveIntegrityVault(countryCode);
  const [message, setMessage] = useState('');
  const runRefresh = async () => {
    setMessage('');
    try { const saved = await refresh.mutateAsync(); setMessage(`Engine refresh confirmed: ${saved.activeCases} active cases and ${saved.openRewards} open ledger entries.`); }
    catch { setMessage('The integrity refresh was not confirmed. Existing verified records remain unchanged.'); }
  };
  const exportPacket = async (caseId: string) => {
    setMessage('');
    try { const saved = await packet.mutateAsync(caseId); downloadIntegrityEvidencePacket(saved); setMessage(`Evidence snapshot ${saved.packetId} was created and downloaded.`); }
    catch { setMessage('The evidence snapshot was not created.'); }
  };
  const totalPending = (rewards.data ?? []).filter(item => item.entryType === 'bonus' && item.status === 'pending').reduce((sum, item) => sum + item.amount, 0);
  const totalPayable = (rewards.data ?? []).filter(item => item.entryType === 'bonus' && item.status === 'payable').reduce((sum, item) => sum + item.amount, 0);

  return <section className="space-y-5" aria-labelledby="integrity-vault-title">
    <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-5">
      <div><h2 id="integrity-vault-title" className="flex items-center gap-2 text-lg font-semibold"><ShieldAlert size={20} />Executive Integrity Vault</h2>
        <p className="mt-1 max-w-3xl text-sm text-[var(--theme-text-secondary)]">Signals are observed correlations requiring independent review; they are not findings of misconduct. Employment decisions remain subject to HR procedure and applicable law.</p></div>
      <button type="button" onClick={() => void runRefresh()} disabled={refresh.isPending} className="ui-action ui-action--primary min-h-11"><RefreshCw size={17} className={refresh.isPending ? 'animate-spin motion-reduce:animate-none' : ''} />Refresh integrity engine</button>
    </header>
    {message && <p role="status" className="text-sm text-[var(--theme-text-secondary)]">{message}</p>}
    <div className="grid gap-3 sm:grid-cols-3"><Metric label="Monitored cases" value={cases.data?.length ?? 0} /><Metric label="Pending bonus value" value={Math.round(totalPending).toLocaleString()} /><Metric label="Payable bonus value" value={Math.round(totalPayable).toLocaleString()} /></div>
    <section aria-labelledby="integrity-cases-heading" className="space-y-3"><h3 id="integrity-cases-heading" className="font-semibold">Observed-signal cases</h3>
      {cases.isLoading && <p role="status">Loading integrity cases…</p>}{cases.isError && <p role="alert" className="text-[var(--theme-status-danger-text)]">Integrity cases are unavailable.</p>}
      {(cases.data ?? []).map(item => <article key={item.caseId} className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-mono text-[var(--theme-text-secondary)]">{item.employeeCode ?? item.employeeId}</p><h4 className="font-semibold">{item.employeeName}</h4><p className="text-sm text-[var(--theme-text-secondary)]">{item.role.replaceAll('_', ' ')} · {item.incidentCount} observed signals</p></div>
          <div className="text-right"><p className="text-2xl font-semibold tabular-nums">{item.riskScore}</p><p className="text-xs text-[var(--theme-text-secondary)]">risk index · {item.enforcementMode}</p></div></div>
        <button type="button" onClick={() => void exportPacket(item.caseId)} disabled={packet.isPending} className="ui-action ui-action--secondary mt-4 min-h-11"><Download size={17} />Create evidence snapshot</button>
      </article>)}
      {!cases.isLoading && (cases.data?.length ?? 0) === 0 && <p className="rounded-2xl border border-[var(--theme-border)] p-5 text-sm text-[var(--theme-text-secondary)]">No observed-signal cases are currently recorded.</p>}
    </section>
    <section aria-labelledby="integrity-ledger-heading" className="space-y-3"><h3 id="integrity-ledger-heading" className="font-semibold">Four-zone reward and strike ledger</h3>
      {rewards.isError && <p role="alert" className="text-[var(--theme-status-danger-text)]">Integrity ledger entries are unavailable.</p>}
      <div className="overflow-x-auto rounded-2xl border border-[var(--theme-border)]"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-[var(--theme-bg-subtle)]"><tr><th className="p-3">Employee</th><th className="p-3">Zone</th><th className="p-3">Entry</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Observed basis</th></tr></thead><tbody>
        {(rewards.data ?? []).map(item => <tr key={item.rewardId} className="border-t border-[var(--theme-border)]"><td className="p-3 font-medium">{item.employeeName}</td><td className="p-3">{item.zone}</td><td className="p-3">{item.entryType}</td><td className="p-3 tabular-nums">{Math.round(item.amount).toLocaleString()}</td><td className="p-3">{item.status}</td><td className="p-3">{item.reasonCode.replaceAll('_', ' ')}</td></tr>)}
      </tbody></table></div>
    </section>
  </section>;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-4"><p className="text-xs text-[var(--theme-text-secondary)]">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>;
}
