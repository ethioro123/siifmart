import React, { useEffect, useState } from 'react';
import { Bell, Mail, MessageSquare, Edit2, Eye, FileText, Save } from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { useNotificationConfigSettings } from '../../hooks/useLiveSettings';
import {
    getDefaultNotificationTemplates,
    type NotificationTemplate,
} from '../../services/live-settings.service';
import Modal from '../Modal';
import { Country, getCountryProfile } from '../../utils/localization';

export default function NotificationSettings() {
    const { settings, effectiveCountry } = useData();

    const activeCountry: Country = (effectiveCountry || settings?.country || 'ET') as Country;
    const countryProfile = getCountryProfile(activeCountry);
    const { query, saveMutation, canEdit } = useNotificationConfigSettings(activeCountry);

    const [preview, setPreview] = useState<NotificationTemplate | null>(null);
    const [editingTemplate, setEditingTemplate] = useState<NotificationTemplate | null>(null);

    const defaultSmsProvider = activeCountry === 'ET'
        ? 'Ethio Telecom Enterprise SMS'
        : "Safaricom SMS / Africa's Talking";
    const defaultSmsSender = activeCountry === 'ET'
        ? 'SIIFMART (+251 911 000 000)'
        : 'SIIFMART (+254 700 000 000)';

    const [draft, setDraft] = useState({
        email_enabled: true,
        sms_enabled: false,
        smtp_host: 'smtp.postmarkapp.com',
        smtp_port: 587,
        smtp_security: 'TLS Encrypted',
        smtp_from_email: 'notifications@siifmart.com',
        sms_provider: defaultSmsProvider,
        sms_sender_id: defaultSmsSender,
        templates: getDefaultNotificationTemplates(activeCountry),
    });

    useEffect(() => {
        if (!query.data) return;
        setDraft({
            email_enabled: query.data.email_enabled,
            sms_enabled: query.data.sms_enabled,
            smtp_host: query.data.smtp_host,
            smtp_port: query.data.smtp_port,
            smtp_security: query.data.smtp_security,
            smtp_from_email: query.data.smtp_from_email,
            sms_provider: query.data.sms_provider || defaultSmsProvider,
            sms_sender_id: query.data.sms_sender_id || defaultSmsSender,
            templates: query.data.templates?.length ? query.data.templates : getDefaultNotificationTemplates(activeCountry),
        });
    }, [query.data, activeCountry, defaultSmsProvider, defaultSmsSender]);

    const disabled = !canEdit || saveMutation.isPending;

    const persist = (next: typeof draft) => {
        setDraft(next);
        saveMutation.mutate(next);
    };

    const handleSaveTemplate = () => {
        if (!editingTemplate) return;
        const nextTemplates = draft.templates.map(item => item.id === editingTemplate.id ? editingTemplate : item);
        persist({ ...draft, templates: nextTemplates });
        setEditingTemplate(null);
    };

    if (query.isError) {
        return (
            <div role="alert" className="ui-card p-6 text-sm text-[var(--theme-status-danger-text)]">
                Could not load notification settings for {activeCountry}.{' '}
                <button type="button" onClick={() => void query.refetch()} className="underline font-semibold cursor-pointer">
                    Retry
                </button>
            </div>
        );
    }

    if (query.isPending) {
        return <p role="status" className="text-sm text-[var(--theme-text-secondary)]">Loading notification settings...</p>;
    }

    return (
        <div className="w-full max-w-full space-y-6 animate-in fade-in slide-in-from-right-4">
            <div className="p-4 ui-card flex flex-col sm:flex-row sm:items-center gap-3 shadow-xs">
                <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                    <Bell size={18} />
                </div>
                <div className="flex-1">
                    <div className="flex items-center gap-2">
                        <h4 className="text-[var(--theme-text-primary)] font-semibold text-sm">Notification Channels & Templates</h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]">
                            {countryProfile.name} ({activeCountry})
                        </span>
                    </div>
                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        Channel settings and templates are saved per country in Supabase. Preview renders sample data without sending external messages.
                        {!canEdit && ' View-only access for this account.'}
                    </p>
                </div>
                {canEdit && (
                    <button
                        type="button"
                        disabled={saveMutation.isPending}
                        onClick={() => saveMutation.mutate(draft)}
                        className="min-h-10 px-4 bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] font-semibold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                        <Save size={14} />
                        <span>{saveMutation.isPending ? 'Saving...' : 'Save Settings'}</span>
                    </button>
                )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="ui-card p-6 shadow-xs flex flex-col justify-between space-y-5">
                    <div>
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center">
                                <Mail size={20} />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full border ${
                                    draft.email_enabled
                                        ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                                        : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                                }`}>
                                    {draft.email_enabled ? 'Enabled' : 'Disabled'}
                                </span>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={draft.email_enabled}
                                    disabled={disabled}
                                    onClick={() => persist({ ...draft, email_enabled: !draft.email_enabled })}
                                    aria-label="Toggle email channel"
                                    className={`w-11 h-6 rounded-full p-0.5 transition-colors relative flex-shrink-0 touch-manipulation ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${
                                        draft.email_enabled ? 'bg-[var(--theme-accent)]' : 'bg-[var(--theme-border)]'
                                    }`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-[var(--theme-bg-card)] shadow-xs transition-transform ${draft.email_enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                </button>
                            </div>
                        </div>

                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] mb-1">Email Settings (SMTP)</h3>
                        <p className="text-xs text-[var(--theme-text-secondary)] mb-4">Transactional mail relay for receipts, invoices, and operational alerts.</p>

                        <div className="space-y-3 bg-[var(--theme-bg-subtle)] p-4 rounded-xl border border-[var(--theme-border)]">
                            <div>
                                <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">SMTP Server Host</label>
                                <input
                                    type="text"
                                    value={draft.smtp_host}
                                    disabled={disabled}
                                    onChange={(e) => setDraft(prev => ({ ...prev, smtp_host: e.target.value }))}
                                    aria-label="SMTP Host"
                                    className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none focus:border-[var(--theme-accent)] disabled:opacity-60"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Port</label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={65535}
                                        value={draft.smtp_port}
                                        disabled={disabled}
                                        onChange={(e) => setDraft(prev => ({ ...prev, smtp_port: Number(e.target.value) || 587 }))}
                                        aria-label="SMTP Port"
                                        className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none focus:border-[var(--theme-accent)] disabled:opacity-60"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Security</label>
                                    <select
                                        value={draft.smtp_security}
                                        disabled={disabled}
                                        onChange={(e) => setDraft(prev => ({ ...prev, smtp_security: e.target.value }))}
                                        aria-label="SMTP Security"
                                        className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none focus:border-[var(--theme-accent)] disabled:opacity-60"
                                    >
                                        <option value="TLS Encrypted">TLS Encrypted</option>
                                        <option value="SSL/TLS">SSL/TLS</option>
                                        <option value="STARTTLS">STARTTLS</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Sender Email</label>
                                <input
                                    type="email"
                                    value={draft.smtp_from_email}
                                    disabled={disabled}
                                    onChange={(e) => setDraft(prev => ({ ...prev, smtp_from_email: e.target.value }))}
                                    aria-label="Sender Email"
                                    className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none focus:border-[var(--theme-accent)] disabled:opacity-60"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="ui-card p-6 shadow-xs flex flex-col justify-between space-y-5">
                    <div>
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] flex items-center justify-center">
                                <MessageSquare size={20} />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full border ${
                                    draft.sms_enabled
                                        ? 'bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] border-[var(--theme-border-accent)]'
                                        : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                                }`}>
                                    {draft.sms_enabled ? 'Enabled' : 'Disabled'}
                                </span>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={draft.sms_enabled}
                                    disabled={disabled}
                                    onClick={() => persist({ ...draft, sms_enabled: !draft.sms_enabled })}
                                    aria-label="Toggle SMS channel"
                                    className={`w-11 h-6 rounded-full p-0.5 transition-colors relative flex-shrink-0 touch-manipulation ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${
                                        draft.sms_enabled ? 'bg-[var(--theme-accent)]' : 'bg-[var(--theme-border)]'
                                    }`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-[var(--theme-bg-card)] shadow-xs transition-transform ${draft.sms_enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                </button>
                            </div>
                        </div>

                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] mb-1">Sovereign SMS Gateway</h3>
                        <p className="text-xs text-[var(--theme-text-secondary)] mb-4">Cellular SMS dispatch for driver dispatch, delivery updates, and OTPs.</p>

                        <div className="space-y-3 bg-[var(--theme-bg-subtle)] p-4 rounded-xl border border-[var(--theme-border)]">
                            <div>
                                <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Provider</label>
                                <input
                                    type="text"
                                    value={draft.sms_provider}
                                    disabled={disabled}
                                    onChange={(e) => setDraft(prev => ({ ...prev, sms_provider: e.target.value }))}
                                    aria-label="SMS Provider"
                                    className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none focus:border-[var(--theme-accent)] disabled:opacity-60"
                                />
                            </div>
                            <div>
                                <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Sender ID / Shortcode</label>
                                <input
                                    type="text"
                                    value={draft.sms_sender_id}
                                    disabled={disabled}
                                    onChange={(e) => setDraft(prev => ({ ...prev, sms_sender_id: e.target.value }))}
                                    aria-label="SMS From Number"
                                    className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none focus:border-[var(--theme-accent)] disabled:opacity-60"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="ui-card p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--theme-border)]">
                    <div>
                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)]">Notification Templates</h3>
                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">Edit saved templates and preview messages using sample data.</p>
                    </div>
                </div>

                <div className="space-y-3">
                    {draft.templates.map(tmpl => (
                        <div
                            key={tmpl.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] hover:border-[var(--theme-accent)]/30 transition-all"
                        >
                            <div className="flex items-start sm:items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                                    <FileText size={16} />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-semibold text-[var(--theme-text-primary)]">{tmpl.name}</span>
                                        <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-md bg-[var(--theme-bg-card)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)]">
                                            {tmpl.channel}
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-[var(--theme-text-secondary)] truncate max-w-md mt-0.5">{tmpl.subject}</p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 self-end sm:self-auto">
                                <button
                                    type="button"
                                    disabled={!canEdit}
                                    onClick={() => setEditingTemplate(tmpl)}
                                    className="min-h-11 sm:h-8 px-3 text-xs bg-[var(--theme-bg-card)] hover:bg-[var(--theme-border)] text-[var(--theme-text-primary)] border border-[var(--theme-border)] rounded-xl font-semibold transition-colors cursor-pointer flex items-center gap-1 shadow-xs touch-manipulation disabled:opacity-50"
                                >
                                    <Edit2 size={12} /> Edit
                                </button>
                                <button
                                    type="button"
                                    disabled={tmpl.channel === 'email' ? !draft.email_enabled : !draft.sms_enabled}
                                    onClick={() => setPreview(tmpl)}
                                    className="min-h-11 sm:h-8 px-3 text-xs bg-[var(--theme-accent)] hover:opacity-90 active:scale-[0.98] text-[var(--theme-accent-contrast)] rounded-xl font-semibold transition-all cursor-pointer flex items-center gap-1 shadow-xs touch-manipulation disabled:opacity-40"
                                >
                                    <Eye size={12} /> Preview
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {preview && (
                <Modal isOpen onClose={() => setPreview(null)} title={preview.name}>
                    <div className="space-y-3 p-4 break-words">
                        <p className="text-xs text-[var(--theme-text-secondary)]">Preview only. No message was sent.</p>
                        <h3 className="font-semibold text-sm">{preview.subject.replaceAll('{{order_number}}', 'AAAA0001').replaceAll('{{product_name}}', 'Coffee')}</h3>
                        <p className="whitespace-pre-wrap text-xs">{preview.body.replace(/\{\{(\w+)\}\}/g, (token, key: string) => {
                            const sample: Record<string, string> = { customer_name: 'Sam', total_amount: '100', product_name: 'Coffee', sku: activeCountry + '-001', min_stock: '10', site_name: 'Example store', driver_name: 'Alex', tracking_link: 'https://example.com' };
                            return Object.hasOwn(sample, key) ? sample[key] : token;
                        })}</p>
                    </div>
                </Modal>
            )}

            {editingTemplate && (
                <Modal
                    isOpen={!!editingTemplate}
                    onClose={() => setEditingTemplate(null)}
                    title={`Edit Template: ${editingTemplate.name}`}
                    mobileFullScreen
                    footer={(
                        <div className="flex gap-2 justify-end">
                            <button
                                type="button"
                                onClick={() => setEditingTemplate(null)}
                                className="min-h-11 sm:h-9 px-4 bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)] border border-[var(--theme-border)] rounded-xl text-xs font-semibold cursor-pointer hover:bg-[var(--theme-border)] transition-colors touch-manipulation"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={saveMutation.isPending}
                                onClick={handleSaveTemplate}
                                className="min-h-11 sm:h-9 px-4 bg-[var(--theme-accent)] hover:opacity-90 active:scale-[0.98] text-[var(--theme-accent-contrast)] rounded-xl text-xs font-semibold cursor-pointer shadow-xs transition-all touch-manipulation disabled:opacity-50"
                            >
                                Save Template
                            </button>
                        </div>
                    )}
                >
                    <div className="space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[var(--theme-text-primary)] block">Subject Line</label>
                            <input
                                type="text"
                                value={editingTemplate.subject}
                                onChange={(e) => setEditingTemplate({ ...editingTemplate, subject: e.target.value })}
                                className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--theme-text-primary)] font-medium outline-none focus:border-[var(--theme-accent)] transition-colors"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[var(--theme-text-primary)] block">Message Body</label>
                            <textarea
                                rows={5}
                                value={editingTemplate.body}
                                onChange={(e) => setEditingTemplate({ ...editingTemplate, body: e.target.value })}
                                className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl p-3.5 text-xs text-[var(--theme-text-primary)] font-normal outline-none focus:border-[var(--theme-accent)] transition-colors"
                            />
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
