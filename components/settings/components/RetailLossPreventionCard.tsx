import React from 'react';
import { ShieldAlert, KeyRound } from 'lucide-react';

export const RetailLossPreventionCard: React.FC = () => (
    <section className="ui-card p-6 space-y-4">
        <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                <ShieldAlert size={20} />
            </div>
            <div>
                <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Retail Loss Prevention &amp; POS Security</h3>
                <p className="text-xs text-[var(--theme-text-secondary)]">Supervisor authorization and drawer reconciliation</p>
            </div>
        </div>
        <div className="rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] p-4 flex gap-3">
            <KeyRound size={18} className="shrink-0 text-[var(--theme-text-secondary)]" />
            <div className="space-y-2 text-xs text-[var(--theme-text-secondary)]">
                <h4 className="font-semibold text-[var(--theme-text-primary)]">Approval requirements</h4>
                <p>Cash refunds require independent HQ authorization. Shift reconciliation uses blind cash counts.</p>
                <p role="note">Shared PIN editing and configurable barcode thresholds are unavailable until they can be saved and enforced by the trusted approval workflow.</p>
            </div>
        </div>
    </section>
);
