import { z } from 'zod';
import { useLocalSettings } from '../../hooks/useLocalSettings';
import { csvRow } from '../../utils/settingsExport';
import React, { useState } from 'react';
import {
    Shield, Lock, Globe, AlertTriangle, Download,
    CheckCircle2, Plus, X, Network, LucideIcon
} from 'lucide-react';
import { useStore } from '../../contexts/CentralStore';
import { useData } from '../../contexts/DataContext';
import { RetailLossPreventionCard } from './components/RetailLossPreventionCard';

// --- SUB-COMPONENTS ---
interface PolicyToggleProps {
    label: string;
    enabled: boolean;
    onChange: () => void;
}

const PolicyToggle: React.FC<PolicyToggleProps> = ({ label, enabled, onChange }) => (
    <div
        onClick={onChange}
        className="flex items-center justify-between p-3.5 bg-[var(--theme-bg-subtle)] rounded-xl border-[var(--theme-border)] hover:border-[var(--theme-accent)]/30 transition-colors cursor-pointer"
    >
        <span className="font-medium text-[var(--theme-text-primary)] text-xs pr-3">{label}</span>
        <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={(e) => {
                e.stopPropagation();
                onChange();
            }}
            aria-label={label}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors relative cursor-pointer flex-shrink-0 ${enabled ? 'bg-[var(--theme-accent)] dark:bg-[var(--theme-accent)]' : 'bg-[var(--theme-border)]'}`}
        >
            <div className={`w-5 h-5 rounded-full bg-[var(--theme-bg-card)] shadow-xs transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
    </div>
);

const draftSchema = z.object({
    policies: z.object({
        enforceMfaAdmin: z.boolean(), enforceMfaAll: z.boolean(),
        strongPasswords: z.boolean(), sessionTimeout: z.boolean(),
    }),
    ipList: z.array(z.string()),
    retentionDrawer: z.string(),
    retentionBarcode: z.string(),
});

export default function SecuritySettings() {
    const { showToast, user } = useStore();
    const { systemLogs, effectiveCountry, activeSite } = useData();
    const [ipInput, setIpInput] = useState('');
    const draft = useLocalSettings(
        JSON.stringify(['siifmart.policyDraft', user?.id, effectiveCountry, activeSite?.id]),
        draftSchema,
        {
            policies: { enforceMfaAdmin: true, enforceMfaAll: false, strongPasswords: true, sessionTimeout: true },
            ipList: [], retentionDrawer: 'Keep Indefinitely (Recommended)', retentionBarcode: 'Keep for 7 years (Audit Trail)'
        }
    );
    const { policies, ipList, retentionDrawer, retentionBarcode } = draft.value;
    const change = (fields: Partial<typeof draft.value>) => {
        if (!draft.save({ ...draft.value, ...fields })) {
            showToast('Could not save the local policy draft.', 'error');
            return false;
        }
        return true;
    };
    const togglePolicy = (key: keyof typeof policies) => change({ policies: { ...policies, [key]: !policies[key] } });
    const handleAddIp = () => {
        const ip = ipInput.trim();
        if (!z.union([z.ipv4(), z.cidrv4(), z.ipv6(), z.cidrv6()]).safeParse(ip).success) {
            showToast('Enter an IP address or CIDR range.', 'warning');
            return;
        }
        if (ipList.includes(ip)) return showToast('Already in the draft.', 'info');
        if (change({ ipList: [...ipList, ip] })) setIpInput('');
    };
    const handleRemoveIp = (ip: string) => change({ ipList: ipList.filter(item => item !== ip) });

    const handleExportAudit = () => {
        const logsToExport = systemLogs || [];
        const csvContent = "data:text/csv;charset=utf-8,"
            + "Timestamp,Module,Message,User\n"
            + logsToExport.map(log => csvRow([log.created_at, log.module, String(log.details ?? ''), log.user_name || 'System'])).join('\n');

        const encodedUri = encodeURI(csvContent).replaceAll('#', '%23');
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `security_audit_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('Audit export requested', 'success');
    };

    return (
        <div className="w-full max-w-full space-y-6 animate-in fade-in slide-in-from-right-4">

            {/* RETAIL LOSS PREVENTION & SUPERVISOR PIN CARD */}
            <RetailLossPreventionCard />

            <p role="note" className="ui-card p-4 text-sm">Authentication, network and retention controls below save a policy draft on this device. They do not change sign-in rules, restrict network access or delete records.</p>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* GLOBAL POLICIES */}
                <div className="lg:col-span-2 bg-[var(--theme-bg-card)] border-[var(--theme-border)] rounded-2xl p-6 shadow-xs space-y-5">
                    <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] flex items-center gap-2">
                        <Lock size={16} className="text-[var(--theme-accent)] dark:text-[var(--theme-accent)]" />
                        Authentication policy draft
                    </h3>

                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <PolicyToggle
                                label="Enforce MFA for Admins"
                                enabled={policies.enforceMfaAdmin}
                                onChange={() => togglePolicy('enforceMfaAdmin')}
                            />
                            <PolicyToggle
                                label="Enforce MFA for All Users"
                                enabled={policies.enforceMfaAll}
                                onChange={() => togglePolicy('enforceMfaAll')}
                            />
                            <PolicyToggle
                                label="Require Strong Passwords"
                                enabled={policies.strongPasswords}
                                onChange={() => togglePolicy('strongPasswords')}
                            />
                            <PolicyToggle
                                label="Idle Session Timeout (15m)"
                                enabled={policies.sessionTimeout}
                                onChange={() => togglePolicy('sessionTimeout')}
                            />
                        </div>

                        {/* IP allowlist draft */}
                        <div className="p-4 bg-[var(--theme-bg-subtle)] rounded-xl border-[var(--theme-border)] space-y-3">
                            <h5 className="font-semibold text-[var(--theme-text-primary)] text-xs flex items-center gap-2">
                                <Network size={14} className="text-[var(--theme-accent)] dark:text-[var(--theme-accent)]" />
                                IP allowlist draft
                            </h5>
                            <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
                                Record proposed network ranges for administrative access.
                            </p>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={ipInput}
                                    onChange={(e) => setIpInput(e.target.value)}
                                    placeholder="e.g. 192.168.1.0/24"
                                    className="flex-1 bg-[var(--theme-bg-card)] border-[var(--theme-border)] rounded-xl px-3.5 py-2 text-xs text-[var(--theme-text-primary)] focus:border-[var(--theme-accent)] dark:focus:border-[var(--theme-accent)] outline-none font-mono transition-colors"
                                />
                                <button
                                    type="button"
                                    onClick={handleAddIp}
                                    className="h-8 px-3.5 bg-[var(--theme-accent)] dark:bg-[var(--theme-accent)] text-[var(--theme-text-primary)] font-semibold rounded-xl text-xs hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                                >
                                    <Plus size={14} /> Add IP Range
                                </button>
                            </div>

                            {ipList.length > 0 && (
                                <div className="flex-wrap gap-2 pt-1">
                                    {ipList.map((ip) => (
                                        <span key={ip} className="px-2.5 py-1 bg-[var(--theme-bg-card)] border-[var(--theme-border)] rounded-lg text-xs font-mono text-[var(--theme-text-primary)] flex items-center gap-1.5">
                                            {ip}
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveIp(ip)}
                                                className="text-[var(--theme-text-secondary)] text-[var(--theme-status-danger-text)] transition-colors cursor-pointer p-0.5"
                                                title="Remove IP range"
                                            >
                                                <X size={12} />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* COMPLIANCE & DATA */}
                <div className="space-y-6">
                    <div className="bg-[var(--theme-bg-card)] border-[var(--theme-border)] rounded-2xl p-6 shadow-xs space-y-4">
                        <h3 className="text-xs font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider">
                            Retention draft
                        </h3>
                        <div className="space-y-3.5">
                            <div className="space-y-1.5">
                                <label className="text-[11px] text-[var(--theme-text-secondary)] font-medium block">
                                    POS & Drawer Audit Logs
                                </label>
                                <select
                                    aria-label="POS and drawer log retention"
                                    value={retentionDrawer}
                                    onChange={(e) => change({ retentionDrawer: e.target.value })}
                                    className="w-full bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-medium outline-none focus:border-[var(--theme-accent)] dark:focus:border-[var(--theme-accent)] transition-colors cursor-pointer"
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
                                    value={retentionBarcode}
                                    onChange={(e) => change({ retentionBarcode: e.target.value })}
                                    className="w-full bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-medium outline-none focus:border-[var(--theme-accent)] dark:focus:border-[var(--theme-accent)] transition-colors cursor-pointer"
                                >
                                    <option>Keep for 7 years (Audit Trail)</option>
                                    <option>Keep Indefinitely</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    <div className="bg-[var(--theme-bg-card)] border-[var(--theme-border)] rounded-2xl p-6 shadow-xs space-y-3">
                        <h3 className="text-xs font-semibold text-[var(--theme-text-primary)] uppercase tracking-wider">
                            Security Compliance Export
                        </h3>
                        <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
                            Export the audit events currently loaded in this scope.
                        </p>
                        <button
                            type="button"
                            onClick={handleExportAudit}
                            className="w-full h-9 bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-border)] text-[var(--theme-text-primary)] rounded-xl text-xs font-semibold border-[var(--theme-border)] transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-[0.98]"
                        >
                            <Download size={14} className="text-[var(--theme-accent)] dark:text-[var(--theme-accent)]" />
                            <span>Export loaded audit events</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
