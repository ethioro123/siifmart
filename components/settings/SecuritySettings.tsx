import { z } from 'zod';
import React, { useEffect, useState } from 'react';
import { Lock, Download, Plus, X, Network, Save } from 'lucide-react';
import { useStore } from '../../contexts/CentralStore';
import { useData } from '../../contexts/DataContext';
import { useSecurityPolicySettings } from '../../hooks/useLiveSettings';
import { RetailLossPreventionCard } from './components/RetailLossPreventionCard';
import type { Country } from '../../utils/localization';

interface PolicyToggleProps {
    label: string;
    enabled: boolean;
    disabled?: boolean;
    onChange: () => void;
}

const PolicyToggle: React.FC<PolicyToggleProps> = ({ label, enabled, disabled = false, onChange }) => (
    <div
        onClick={() => !disabled && onChange()}
        className={`flex items-center justify-between p-3.5 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] transition-colors ${disabled ? 'opacity-60 cursor-not-allowed' : 'hover:border-[var(--theme-accent)]/30 cursor-pointer'}`}
    >
        <span className="font-medium text-[var(--theme-text-primary)] text-xs pr-3">{label}</span>
        <button
            type="button"
            role="switch"
            aria-checked={enabled}
            disabled={disabled}
            onClick={(e) => {
                e.stopPropagation();
                if (!disabled) onChange();
            }}
            aria-label={label}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors relative flex-shrink-0 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'} ${enabled ? 'bg-[var(--theme-accent)]' : 'bg-[var(--theme-border)]'}`}
        >
            <div className={`w-5 h-5 rounded-full bg-[var(--theme-bg-card)] shadow-xs transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
    </div>
);

export default function SecuritySettings({ onAudit }: { onAudit?: () => void }) {
    const { showToast } = useStore();
    const { effectiveCountry, settings } = useData();
    const activeCountry: Country = (effectiveCountry || settings?.country || 'ET') as Country;
    const { query, saveMutation, canEdit } = useSecurityPolicySettings(activeCountry);

    const [ipInput, setIpInput] = useState('');
    const [draft, setDraft] = useState({
        enforce_mfa_admin: true,
        enforce_mfa_all: false,
        strong_passwords: true,
        session_timeout: true,
        ip_list: [] as string[],
        retention_drawer: 'Keep Indefinitely (Recommended)',
        retention_barcode: 'Keep for 7 years (Audit Trail)',
    });

    useEffect(() => {
        if (!query.data) return;
        setDraft({
            enforce_mfa_admin: query.data.enforce_mfa_admin,
            enforce_mfa_all: query.data.enforce_mfa_all,
            strong_passwords: query.data.strong_passwords,
            session_timeout: query.data.session_timeout,
            ip_list: query.data.ip_list ?? [],
            retention_drawer: query.data.retention_drawer,
            retention_barcode: query.data.retention_barcode,
        });
    }, [query.data]);

    const disabled = !canEdit || saveMutation.isPending;

    const persist = (next: typeof draft) => {
        setDraft(next);
        saveMutation.mutate(next);
    };

    const togglePolicy = (key: 'enforce_mfa_admin' | 'enforce_mfa_all' | 'strong_passwords' | 'session_timeout') => {
        persist({ ...draft, [key]: !draft[key] });
    };

    const handleAddIp = () => {
        const ip = ipInput.trim();
        if (!z.union([z.ipv4(), z.cidrv4(), z.ipv6(), z.cidrv6()]).safeParse(ip).success) {
            showToast('Enter a valid IP address or CIDR range.', 'warning');
            return;
        }
        if (draft.ip_list.includes(ip)) {
            showToast('Already in the allowlist.', 'info');
            return;
        }
        persist({ ...draft, ip_list: [...draft.ip_list, ip] });
        setIpInput('');
    };

    const handleRemoveIp = (ip: string) => {
        persist({ ...draft, ip_list: draft.ip_list.filter(item => item !== ip) });
    };

    if (query.isError) {
        return (
            <div role="alert" className="ui-card p-6 text-sm text-[var(--theme-status-danger-text)]">
                Could not load security policy for {activeCountry}.{' '}
                <button type="button" onClick={() => void query.refetch()} className="underline font-semibold cursor-pointer">
                    Retry
                </button>
            </div>
        );
    }

    if (query.isPending) {
        return <p role="status" className="text-sm text-[var(--theme-text-secondary)]">Loading security policy...</p>;
    }

    return (
        <div className="w-full max-w-full space-y-6 animate-in fade-in slide-in-from-right-4">
            <RetailLossPreventionCard />

            <div className="ui-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--theme-text-secondary)]">
                <p role="note">
                    Authentication, IP allowlist, and retention policies are saved per country ({activeCountry}) in Supabase and audited in the System Audit Log.
                    {!canEdit && ' View-only access for this account.'}
                </p>
                {canEdit && (
                    <button
                        type="button"
                        disabled={saveMutation.isPending}
                        onClick={() => saveMutation.mutate(draft)}
                        className="min-h-9 px-3.5 bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] font-semibold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                        <Save size={13} />
                        <span>{saveMutation.isPending ? 'Saving...' : 'Save Policy'}</span>
                    </button>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-2xl p-6 shadow-xs space-y-5">
                    <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] flex items-center gap-2">
                        <Lock size={16} className="text-[var(--theme-accent)]" />
                        Authentication Policy ({activeCountry})
                    </h3>

                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <PolicyToggle
                                label="Enforce MFA for Admins"
                                enabled={draft.enforce_mfa_admin}
                                disabled={disabled}
                                onChange={() => togglePolicy('enforce_mfa_admin')}
                            />
                            <PolicyToggle
                                label="Enforce MFA for All Users"
                                enabled={draft.enforce_mfa_all}
                                disabled={disabled}
                                onChange={() => togglePolicy('enforce_mfa_all')}
                            />
                            <PolicyToggle
                                label="Require Strong Passwords"
                                enabled={draft.strong_passwords}
                                disabled={disabled}
                                onChange={() => togglePolicy('strong_passwords')}
                            />
                            <PolicyToggle
                                label="Idle Session Timeout (15m)"
                                enabled={draft.session_timeout}
                                disabled={disabled}
                                onChange={() => togglePolicy('session_timeout')}
                            />
                        </div>

                        <div className="p-4 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] space-y-3">
                            <h5 className="font-semibold text-[var(--theme-text-primary)] text-xs flex items-center gap-2">
                                <Network size={14} className="text-[var(--theme-accent)]" />
                                Administrative IP Allowlist
                            </h5>
                            <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
                                Saved network ranges authorized for administrative access in {activeCountry}.
                            </p>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={ipInput}
                                    disabled={disabled}
                                    onChange={(e) => setIpInput(e.target.value)}
                                    placeholder="e.g. 192.168.1.0/24"
                                    className="flex-1 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2 text-xs text-[var(--theme-text-primary)] focus:border-[var(--theme-accent)] outline-none font-mono transition-colors disabled:opacity-50"
                                />
                                <button
                                    type="button"
                                    disabled={disabled}
                                    onClick={handleAddIp}
                                    className="h-9 px-3.5 bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] font-semibold rounded-xl text-xs hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                                >
                                    <Plus size={14} /> Add IP Range
                                </button>
                            </div>

                            {draft.ip_list.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                    {draft.ip_list.map((ip) => (
                                        <span key={ip} className="px-2.5 py-1 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-lg text-xs font-mono text-[var(--theme-text-primary)] flex items-center gap-1.5">
                                            {ip}
                                            {canEdit && (
                                                <button
                                                    type="button"
                                                    disabled={disabled}
                                                    onClick={() => handleRemoveIp(ip)}
                                                    className="text-[var(--theme-text-secondary)] hover:text-[var(--theme-status-danger-text)] transition-colors cursor-pointer p-0.5"
                                                    title="Remove IP range"
                                                >
                                                    <X size={12} />
                                                </button>
                                            )}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                <div className="space-y-6">
                    <div className="bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-2xl p-6 shadow-xs space-y-4">
                        <h3 className="text-xs font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider">
                            Data Retention Policy
                        </h3>
                        <div className="space-y-3.5">
                            <div className="space-y-1.5">
                                <label className="text-[11px] text-[var(--theme-text-secondary)] font-medium block">
                                    POS & Drawer Audit Logs
                                </label>
                                <select
                                    aria-label="POS and drawer log retention"
                                    value={draft.retention_drawer}
                                    disabled={disabled}
                                    onChange={(e) => persist({ ...draft, retention_drawer: e.target.value })}
                                    className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-medium outline-none focus:border-[var(--theme-accent)] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    <option>Keep Indefinitely (Recommended)</option>
                                    <option>Delete after 3 years</option>
                                    <option>Delete after 5 years</option>
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[11px] text-[var(--theme-text-secondary)] font-medium block">
                                    Barcode Approvals History
                                </label>
                                <select
                                    aria-label="Barcode approval retention"
                                    value={draft.retention_barcode}
                                    disabled={disabled}
                                    onChange={(e) => persist({ ...draft, retention_barcode: e.target.value })}
                                    className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-medium outline-none focus:border-[var(--theme-accent)] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    <option>Keep for 7 years (Audit Trail)</option>
                                    <option>Keep Indefinitely</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <div className="bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-2xl p-6 shadow-xs space-y-3">
                        <h3 className="text-xs font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider">
                            Security Compliance Export
                        </h3>
                        <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
                            Open the scoped audit history to search and export saved events.
                        </p>
                        <button
                            type="button"
                            onClick={onAudit}
                            disabled={!onAudit}
                            className="w-full h-9 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-border)] text-[var(--theme-text-primary)] rounded-xl text-xs font-semibold border border-[var(--theme-border)] transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-[0.98]"
                        >
                            <Download size={14} className="text-[var(--theme-accent)]" />
                            <span>Open audit history</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
