import React, { useEffect, useState } from 'react';
import {
    Coins,
    CheckCircle2,
    Clock,
    RefreshCw,
    Building2,
    Smartphone,
    ShieldCheck,
    Loader2
} from 'lucide-react';
import { useFinance } from '../FinanceContext';
import { pettyCashService } from '../../../services/petty-cash.service';
import { budgetReconciliationService } from '../../../services/budget-reconciliation.service';
import type { TenderReconciliationRecord } from '../../../types';

interface TreasuryDeskProps {
    currencySymbol: string;
    effectiveCountry: string;
}

export const TreasuryDesk: React.FC<TreasuryDeskProps> = ({
    currencySymbol,
    effectiveCountry
}) => {
    const { user } = useFinance();
    const isManager = Boolean(user?.role && ['country_finance_director', 'treasury_officer', 'country_managing_director', 'group_ceo'].includes(user.role));

    const [loading, setLoading] = useState(true);
    const [accounts, setAccounts] = useState<Array<{ id: string; siteId: string; siteName?: string; authorizedFloat: number; currentBalance: number; custodianName?: string }>>([]);
    const [pendingReplenishments, setPendingReplenishments] = useState<Array<{ id: string; siteId: string; amountRequested: number; status: string; createdAt: string }>>([]);
    const [tenders, setTenders] = useState<TenderReconciliationRecord[]>([]);

    const loadTreasury = async () => {
        setLoading(true);
        try {
            const [pcSummary, tenderData] = await Promise.all([
                pettyCashService.getCountrySummary(effectiveCountry),
                budgetReconciliationService.getTenderReconciliations(effectiveCountry)
            ]);
            setAccounts(pcSummary.accounts);
            setPendingReplenishments(pcSummary.pendingReplenishments);
            setTenders(tenderData);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadTreasury();
    }, [effectiveCountry]);

    const totalVaultBalance = accounts.reduce((sum, a) => sum + a.currentBalance, 0);
    const totalPendingReplenishment = pendingReplenishments.reduce((sum, r) => sum + r.amountRequested, 0);
    const matchedTenders = tenders.filter(t => t.status === 'Reconciled' || t.status === 'Matched').length;
    const matchRateLabel = tenders.length > 0 ? `${((matchedTenders / tenders.length) * 100).toFixed(1)}% Matched` : '—';
    const totalGatewayStatements = tenders.reduce((sum, t) => sum + (Number(t.statementAmount) || 0), 0);

    return (
        <div className="space-y-5 animate-in fade-in">
            <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] flex flex-wrap justify-between items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] flex items-center justify-center shrink-0">
                        <Coins size={20} />
                    </div>
                    <div>
                        <h4 className="text-base font-semibold text-[var(--theme-text-primary)] tracking-tight">
                            Daily Cash Sweeps &amp; Electronic Settlement Desk
                        </h4>
                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                            Live summary of branch petty cash vaults, replenishment requests, and gateway settlement records.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border border-[var(--theme-status-success-border)] text-[11px] font-semibold font-mono">
                        {effectiveCountry} SOVEREIGN LEDGER
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] border border-[var(--theme-border-accent)] text-[11px] font-semibold">
                        <ShieldCheck size={12} />
                        <span>{isManager ? 'Checker • Manager Sign-Off' : 'Maker • Staff View'}</span>
                    </span>
                    <button
                        type="button"
                        onClick={() => void loadTreasury()}
                        className="p-2 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                        aria-label="Refresh treasury metrics"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Vault Cash Balance
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-status-success-text)] mt-1">
                        {loading ? '…' : `${currencySymbol} ${totalVaultBalance.toLocaleString()}`}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        Across {accounts.length} configured vault{accounts.length === 1 ? '' : 's'}
                    </span>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Pending Float Replenishments
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-status-warning-text)] mt-1">
                        {loading ? '…' : `${currencySymbol} ${totalPendingReplenishment.toLocaleString()}`}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        {pendingReplenishments.length} open request{pendingReplenishments.length === 1 ? '' : 's'}
                    </span>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Gateway Settlement Status
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-accent)] mt-1">
                        {loading ? '…' : matchRateLabel}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        {matchedTenders} of {tenders.length} tender reconciliation{tenders.length === 1 ? '' : 's'} matched
                    </span>
                </div>
            </div>

            <div className="rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] overflow-hidden shadow-sm">
                <div className="p-4 border-b border-[var(--theme-border)]">
                    <h5 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                        Vault &amp; Gateway Liquidity Distribution
                    </h5>
                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        Live recorded balances from petty cash vaults and gateway reconciliations.
                    </p>
                </div>

                {loading ? (
                    <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)]">
                        <Loader2 size={16} className="inline animate-spin mr-2" /> Loading live treasury records…
                    </div>
                ) : accounts.length === 0 && tenders.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)]">
                        No vault balances or gateway reconciliations recorded for {effectiveCountry} yet.
                    </div>
                ) : (
                    <div className="divide-y divide-[var(--theme-border)] text-xs">
                        {accounts.map(acc => (
                            <div key={acc.id} className="p-4 flex items-center justify-between hover:bg-[var(--theme-bg-subtle)] transition-colors">
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] flex items-center justify-center shrink-0">
                                        <Building2 size={16} />
                                    </div>
                                    <div>
                                        <span className="font-semibold text-[var(--theme-text-primary)] block">
                                            {acc.siteName || acc.siteId}
                                        </span>
                                        <span className="text-[11px] text-[var(--theme-text-secondary)]">
                                            Custodian: {acc.custodianName || 'Unassigned'} · Float: {currencySymbol} {acc.authorizedFloat.toLocaleString()}
                                        </span>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="font-mono tabular-nums font-bold text-[var(--theme-text-primary)] text-sm block">
                                        {currencySymbol} {acc.currentBalance.toLocaleString()}
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--theme-status-success-text)]">
                                        <CheckCircle2 size={11} /> Recorded Vault
                                    </span>
                                </div>
                            </div>
                        ))}

                        {tenders.length > 0 && (
                            <div className="p-4 flex items-center justify-between hover:bg-[var(--theme-bg-subtle)] transition-colors">
                                <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-lg bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                                        <Smartphone size={16} />
                                    </div>
                                    <div>
                                        <span className="font-semibold text-[var(--theme-text-primary)] block">
                                            Electronic Gateway Statements
                                        </span>
                                        <span className="text-[11px] text-[var(--theme-text-secondary)]">
                                            {tenders.length} recorded statement{tenders.length === 1 ? '' : 's'} ({matchedTenders} matched)
                                        </span>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <span className="font-mono tabular-nums font-bold text-[var(--theme-text-primary)] text-sm block">
                                        {currencySymbol} {totalGatewayStatements.toLocaleString()}
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--theme-accent)]">
                                        <Clock size={11} /> {matchRateLabel}
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default TreasuryDesk;
