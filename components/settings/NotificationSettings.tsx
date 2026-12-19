import { z } from 'zod';
import { useLocalSettings } from '../../hooks/useLocalSettings';
import React, { useState } from 'react';
import {
    Bell, Mail, MessageSquare, Edit2, Eye,
    FileText
} from 'lucide-react';
import { useStore } from '../../contexts/CentralStore';
import { useData } from '../../contexts/DataContext';
import Modal from '../Modal';
import { Country, getCountryProfile } from '../../utils/localization';

interface NotificationTemplate {
    id: string;
    name: string;
    subject: string;
    body: string;
    channel: 'email' | 'sms';
}

export default function NotificationSettings() {
    const { showToast, user } = useStore();
    const { settings, effectiveCountry, activeSite } = useData();

    const activeCountry: Country = (effectiveCountry || settings?.country || 'ET') as Country;
    const countryProfile = getCountryProfile(activeCountry);
    const currency = countryProfile.currencyCode;

    const [preview, setPreview] = useState<NotificationTemplate | null>(null);

    // Modal state for editing templates
    const [editingTemplate, setEditingTemplate] = useState<NotificationTemplate | null>(null);

    // Notification Templates
    const defaults: NotificationTemplate[] = [
        {
            id: 'order_conf',
            name: 'Order Confirmation',
            subject: 'Your SIIFMART Order #{{order_number}} is confirmed!',
            body: `Dear {{customer_name}}, thank you for shopping at SIIFMART. Your order of {{total_amount}} ${currency} has been received and is being prepared.`,
            channel: 'email'
        },
        {
            id: 'ship_status',
            name: 'Shipment Out for Delivery',
            subject: 'Your package is on its way!',
            body: 'Hello {{customer_name}}, driver {{driver_name}} has picked up your package. Track real-time delivery: {{tracking_link}}',
            channel: 'sms'
        },
        {
            id: 'low_stock',
            name: 'Low Stock Alert (Operations)',
            subject: 'URGENT: Stock Threshold Alert for {{product_name}}',
            body: 'Alert: SKU {{sku}} has fallen below {{min_stock}} units in warehouse {{site_name}}. Immediate replenishment required.',
            channel: 'email'
        },
        {
            id: 'welcome_email',
            name: 'Customer Welcome Email',
            subject: 'Welcome to the SIIFMART Family!',
            body: 'Hi {{customer_name}}, welcome to SIIFMART. Enjoy exclusive member promotions and rewards points on your next purchase.',
            channel: 'email'
        }
    ];
    const drafts = useLocalSettings(
        JSON.stringify(['siifmart.notificationDrafts', activeCountry, activeSite?.id, user?.id]),
        z.object({
            emailEnabled: z.boolean(), smsEnabled: z.boolean(),
            templates: z.array(z.object({
                id: z.string(), name: z.string(), channel: z.enum(['email', 'sms']),
                subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(4000)
            })).length(defaults.length)
        }),
        { emailEnabled: true, smsEnabled: false, templates: defaults }
    );
    const { templates, emailEnabled, smsEnabled } = drafts.value;
    const toggle = (field: 'emailEnabled' | 'smsEnabled') => {
        if (!drafts.save({ ...drafts.value, [field]: !drafts.value[field] })) showToast('Could not save preview preferences on this device.', 'error');
    };
    const handleSaveTemplate = () => {
        if (!editingTemplate) return;
        const next = templates.map(item => item.id === editingTemplate.id ? editingTemplate : item);
        if (!drafts.save({ ...drafts.value, templates: next })) {
            showToast('Could not save draft. Check the subject, message and device storage.', 'error');
            return;
        }
        setEditingTemplate(null);
        showToast('Template draft saved on this device.', 'success');
    };

    return (
        <div className="w-full max-w-full space-y-6 animate-in fade-in slide-in-from-right-4">
            {/* HEADER BANNER */}
            <div className="p-4 ui-card flex items-start gap-3 shadow-xs">
                <div className="w-9 h-9 rounded-xl bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center shrink-0">
                    <Bell size={18} />
                </div>
                <div className="flex-1">
                    <div className="flex items-center gap-2">
                        <h4 className="text-[var(--theme-text-primary)] font-semibold text-sm">Notification drafts and previews</h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]">
                            {countryProfile.name} ({activeCountry})
                        </span>
                    </div>
                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        Templates and preview preferences are saved on this device. Provider details are examples. Live delivery is unavailable here.
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                {/* EMAIL CONFIG (SMTP) */}
                <div className="ui-card p-6 shadow-xs flex flex-col justify-between space-y-5">
                    <div>
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center">
                                <Mail size={20} />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full border ${
                                    emailEnabled
                                        ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                                        : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                                }`}>
                                    {emailEnabled ? 'Preview on' : 'Disabled'}
                                </span>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={emailEnabled}
                                    onClick={() => toggle('emailEnabled')}
                                    aria-label="Toggle email preview"
                                    className={`w-11 h-6 rounded-full p-0.5 transition-colors relative cursor-pointer flex-shrink-0 touch-manipulation ${
                                        emailEnabled ? 'bg-[var(--theme-accent)]' : 'bg-[var(--theme-border)]'
                                    }`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-[var(--theme-bg-card)] shadow-xs transition-transform ${emailEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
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
                                    value="smtp.postmarkapp.com"
                                    aria-label="SMTP Host"
                                    readOnly
                                    className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Port</label>
                                    <input
                                        type="text"
                                        value="587"
                                        aria-label="SMTP Port"
                                        readOnly
                                        className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Security</label>
                                    <input
                                        type="text"
                                        value="TLS Encrypted"
                                        aria-label="SMTP Security"
                                        readOnly
                                        className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>


                </div>

                {/* SMS CONFIG */}
                <div className="ui-card p-6 shadow-xs flex flex-col justify-between space-y-5">
                    <div>
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] flex items-center justify-center">
                                <MessageSquare size={20} />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full border ${
                                    smsEnabled
                                        ? 'bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] border-[var(--theme-border-accent)]'
                                        : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                                }`}>
                                    {smsEnabled ? 'Preview on' : 'Disabled'}
                                </span>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={smsEnabled}
                                    onClick={() => toggle('smsEnabled')}
                                    aria-label="Toggle SMS preview"
                                    className={`w-11 h-6 rounded-full p-0.5 transition-colors relative cursor-pointer flex-shrink-0 touch-manipulation ${
                                        smsEnabled ? 'bg-[var(--theme-accent)]' : 'bg-[var(--theme-border)]'
                                    }`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-[var(--theme-bg-card)] shadow-xs transition-transform ${smsEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                </button>
                            </div>
                        </div>

                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] mb-1">Sovereign SMS Gateway</h3>
                        <p className="text-xs text-[var(--theme-text-secondary)] mb-4">Cellular SMS dispatch for driver dispatch, delivery updates, and OTPs.</p>

                        {!smsEnabled ? (
                            <div className="text-[var(--theme-text-secondary)] text-xs py-8 text-center border border-dashed border-[var(--theme-border)] rounded-xl bg-[var(--theme-bg-subtle)] font-medium">
                                SMS Notifications are currently disabled. Enable the toggle above to configure cellular dispatch.
                            </div>
                        ) : (
                            <div className="space-y-3 bg-[var(--theme-bg-subtle)] p-4 rounded-xl border border-[var(--theme-border)]">
                                <div>
                                    <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Provider</label>
                                    <input
                                        type="text"
                                        value={activeCountry === 'ET' ? 'Ethio Telecom Enterprise SMS' : 'Safaricom SMS / Africa\'s Talking'}
                                        aria-label="SMS Provider"
                                        readOnly
                                        className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] text-[var(--theme-text-secondary)] uppercase font-semibold tracking-wider block mb-1">Sender ID / Shortcode</label>
                                    <input
                                        type="text"
                                        value={activeCountry === 'ET' ? 'SIIFMART (+251 911 000 000)' : 'SIIFMART (+254 700 000 000)'}
                                        aria-label="SMS From Number"
                                        readOnly
                                        className="w-full bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs text-[var(--theme-text-primary)] font-mono font-medium outline-none"
                                    />
                                </div>
                            </div>
                        )}
                    </div>


                </div>
            </div>

            {/* TEMPLATES */}
            <div className="ui-card p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--theme-border)]">
                    <div>
                        <h3 className="text-sm font-semibold text-[var(--theme-text-primary)]">Notification Templates</h3>
                        <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">Edit and preview messages using sample data.</p>
                    </div>
                </div>

                <div className="space-y-3">
                    {templates.map(tmpl => (
                        <div
                            key={tmpl.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[var(--theme-bg-subtle)] rounded-xl border border-[var(--theme-border)] hover:border-[var(--theme-accent)]/30 transition-all group"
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
                                    onClick={() => setEditingTemplate(tmpl)}
                                    className="min-h-11 sm:h-8 px-3 text-xs bg-[var(--theme-bg-card)] hover:bg-[var(--theme-border)] text-[var(--theme-text-primary)] border border-[var(--theme-border)] rounded-xl font-semibold transition-colors cursor-pointer flex items-center gap-1 shadow-xs touch-manipulation"
                                >
                                    <Edit2 size={12} /> Edit
                                </button>
                                <button
                                    type="button"
                                    disabled={tmpl.channel === 'email' ? !emailEnabled : !smsEnabled}
                                    onClick={() => setPreview(tmpl)}
                                    className="min-h-11 sm:h-8 px-3 text-xs bg-[var(--theme-accent)] hover:opacity-90 active:scale-[0.98] text-[var(--theme-text-primary)] rounded-xl font-semibold transition-all cursor-pointer flex items-center gap-1 shadow-xs touch-manipulation"
                                >
                                    <Eye size={12} /> Preview
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {preview && <Modal isOpen onClose={() => setPreview(null)} title={preview.name}>
                <div className="space-y-3 p-4 break-words">
                    <p>Preview only. No message was sent.</p>
                    <h3 className="font-semibold">{preview.subject.replaceAll('{{order_number}}', 'AAAA0001').replaceAll('{{product_name}}', 'Coffee')}</h3>
                    <p className="whitespace-pre-wrap">{preview.body.replace(/\{\{(\w+)\}\}/g, (token, key: string) => {
                        const sample: Record<string, string> = { customer_name: 'Sam', total_amount: '100', product_name: 'Coffee', sku: activeCountry + '-001', min_stock: '10', site_name: 'Example store', driver_name: 'Alex', tracking_link: 'https://example.com' };
                        return Object.hasOwn(sample, key) ? sample[key] : token;
                    })}</p>
                </div>
            </Modal>}
            {/* TEMPLATE EDIT MODAL */}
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
                                onClick={handleSaveTemplate}
                                className="min-h-11 sm:h-9 px-4 bg-[var(--theme-accent)] hover:opacity-90 active:scale-[0.98] text-[var(--theme-text-primary)] rounded-xl text-xs font-semibold cursor-pointer shadow-xs transition-all touch-manipulation"
                            >
                                Save draft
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
                        <div className="p-3 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl text-[11px] text-[var(--theme-text-secondary)]">
                            <strong className="font-semibold text-[var(--theme-text-primary)]">Dynamic Variables:</strong> <code className="font-mono bg-[var(--theme-bg-card)] border border-[var(--theme-border)] px-1.5 py-0.5 rounded text-[var(--theme-text-primary)]">{"{{customer_name}}"}</code>, <code className="font-mono bg-[var(--theme-bg-card)] border border-[var(--theme-border)] px-1.5 py-0.5 rounded text-[var(--theme-text-primary)]">{"{{order_number}}"}</code>, <code className="font-mono bg-[var(--theme-bg-card)] border border-[var(--theme-border)] px-1.5 py-0.5 rounded text-[var(--theme-text-primary)]">{"{{total_amount}}"}</code>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}
