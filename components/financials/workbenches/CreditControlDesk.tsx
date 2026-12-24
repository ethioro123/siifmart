import React, { useEffect, useState } from 'react';
import {
    UserX,
    AlertTriangle,
    ShieldAlert,
    Clock,
    Lock,
    Loader2,
    RefreshCw
} from 'lucide-react';
import { useFinance } from '../FinanceContext';
import { accountsReceivableService } from '../../../services/accounts-receivable.service';
import type { ArInvoice, ArAgingReport } from '../../../types';

interface CreditControlDeskProps {
    currencySymbol: string;
}

export const CreditControlDesk: React.FC<CreditControlDeskProps> = ({
    currencySymbol
}) => {
    const { user, effectiveCountry } = useFinance();
    const isManager = Boolean(user?.role && ['country_finance_director', 'country_managing_director', 'group_ceo'].includes(user.role));

    const [loading, setLoading] = useState(true);
    const [invoices, setInvoices] = useState<ArInvoice[]>([]);
    const [aging, setAging] = useState<ArAgingReport>({ current: 0, days31to60: 0, days61to90: 0, days90Plus: 0, totalOutstanding: 0 });

    const loadCreditData = async () => {
        setLoading(true);
        try {
            const [invs, ag] = await Promise.all([
                accountsReceivableService.getInvoices(effectiveCountry),
                accountsReceivableService.getAgingReport(effectiveCountry)
            ]);
            setInvoices(invs);
            setAging(ag);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadCreditData();
    }, [effectiveCountry]);

    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);
    const dayMs = 24 * 3600 * 1000;

    const openInvoices = invoices.filter(i => i.status !== 'Paid' && i.status !== 'Voided' && i.balanceDue > 0);
    const overdueList = openInvoices
        .map(inv => {
            const refDate = new Date(inv.dueDate || inv.invoiceDate);
            refDate.setHours(0, 0, 0, 0);
            const daysOverdue = Math.floor((todayMidnight.getTime() - refDate.getTime()) / dayMs);
            const invDate = new Date(inv.invoiceDate || inv.dueDate);
            invDate.setHours(0, 0, 0, 0);
            const ageDays = Math.max(0, Math.floor((todayMidnight.getTime() - invDate.getTime()) / dayMs));
            return { inv, daysOverdue, ageDays };
        })
        .sort((a, b) => b.daysOverdue - a.daysOverdue);

    const overdueOver60 = overdueList.filter(item => item.daysOverdue > 60).length;
    const avgDso = overdueList.length > 0
        ? Math.round(overdueList.reduce((sum, item) => sum + item.ageDays, 0) / overdueList.length)
        : 0;

    return (
        <div className="space-y-5 animate-in fade-in">
            <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] flex flex-wrap justify-between items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] flex items-center justify-center shrink-0">
                        <UserX size={20} />
                    </div>
                    <div>
                        <h4 className="text-base font-semibold text-[var(--theme-text-primary)] tracking-tight">
                            B2B Credit Limits &amp; Collections Risk Workbench
                        </h4>
                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                            Live receivables aging and overdue wholesale accounts in {effectiveCountry}.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] border border-[var(--theme-border-accent)] text-[11px] font-semibold">
                        {isManager ? <ShieldAlert size={12} /> : <Clock size={12} />}
                        <span>{isManager ? 'Checker • Limit Sign-Off Authority' : 'Maker • Collections View'}</span>
                    </span>
                    <button
                        type="button"
                        onClick={() => void loadCreditData()}
                        className="p-2 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] cursor-pointer"
                        aria-label="Refresh credit metrics"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Invoices Overdue &gt; 60 Days
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-status-danger-text)] mt-1">
                        {loading ? '…' : `${overdueOver60} Invoice${overdueOver60 === 1 ? '' : 's'}`}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        {currencySymbol} {(aging.days61to90 + aging.days90Plus).toLocaleString()} aged 61+ days
                    </span>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Open Receivables
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-status-warning-text)] mt-1">
                        {loading ? '…' : `${openInvoices.length} Invoice${openInvoices.length === 1 ? '' : 's'}`}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        {currencySymbol} {aging.totalOutstanding.toLocaleString()} outstanding
                    </span>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
                    <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] uppercase tracking-wider block">
                        Average Open Age (DSO)
                    </span>
                    <div className="text-xl font-bold font-mono tabular-nums text-[var(--theme-status-success-text)] mt-1">
                        {loading ? '…' : `${avgDso} Days`}
                    </div>
                    <span className="text-[11px] text-[var(--theme-text-secondary)] mt-1 block">
                        Across unpaid B2B invoices
                    </span>
                </div>
            </div>

            <div className="rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] overflow-hidden shadow-sm">
                <div className="p-4 border-b border-[var(--theme-border)]">
                    <h5 className="text-sm font-semibold text-[var(--theme-text-primary)]">
                        Wholesale Customer Exposure Watchlist
                    </h5>
                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        Open receivable invoices ordered by days past due.
                    </p>
                </div>

                {loading ? (
                    <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)]">
                        <Loader2 size={16} className="inline animate-spin mr-2" /> Loading receivables…
                    </div>
                ) : overdueList.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)]">
                        No open B2B receivable balances recorded for {effectiveCountry}.
                    </div>
                ) : (
                    <div className="divide-y divide-[var(--theme-border)] text-xs">
                        {overdueList.slice(0, 15).map(({ inv, daysOverdue }) => (
                            <div key={inv.id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--theme-bg-subtle)] transition-colors">
                                <div className="flex items-center gap-3">
                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                        daysOverdue > 60
                                            ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)]'
                                            : daysOverdue > 0
                                                ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)]'
                                                : 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)]'
                                    }`}>
                                        {daysOverdue > 60 ? <Lock size={16} /> : <AlertTriangle size={16} />}
                                    </div>
                                    <div>
                                        <span className="font-semibold text-[var(--theme-text-primary)] block">
                                            {inv.customerName} ({inv.invoiceNumber})
                                        </span>
                                        <span className="text-[11px] text-[var(--theme-text-secondary)]">
                                            {daysOverdue > 0 ? `Overdue by ${daysOverdue} days` : 'Within payment terms'} · Due {inv.dueDate}
                                        </span>
                                    </div>
                                </div>

                                <div className="text-right">
                                    <span className="font-mono tabular-nums font-bold text-[var(--theme-text-primary)] text-sm block">
                                        {currencySymbol} {inv.balanceDue.toLocaleString()}
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                        daysOverdue > 60
                                            ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]'
                                            : daysOverdue > 0
                                                ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]'
                                                : 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                                    }`}>
                                        {daysOverdue > 60 ? '60+ OVERDUE' : daysOverdue > 0 ? 'OVERDUE' : 'CURRENT'}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default CreditControlDesk;
