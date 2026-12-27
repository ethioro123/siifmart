import React, { useState } from 'react';
import { Plus, Trash2, Webhook } from 'lucide-react';
import { useWebhookSubscriptions } from '../../hooks/useLiveSettings';
import { WEBHOOK_EVENT_TYPES, type WebhookEventType } from '../../services/live-settings.service';
import type { Country } from '../../utils/localization';

interface WebhookSubscriptionsPanelProps {
    activeCountry: Country;
}

export function WebhookSubscriptionsPanel({ activeCountry }: WebhookSubscriptionsPanelProps) {
    const { query, createMutation, toggleMutation, removeMutation, canRead, canManage } =
        useWebhookSubscriptions(activeCountry);
    const [eventType, setEventType] = useState<WebhookEventType>('order.created');
    const [endpointUrl, setEndpointUrl] = useState('');
    const [description, setDescription] = useState('');
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

    if (!canRead) {
        return (
            <p role="status" className="text-xs text-[var(--theme-text-secondary)]">
                Webhook management is available to authorized IT and executive leadership.
            </p>
        );
    }

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();
        if (!endpointUrl.trim()) return;
        createMutation.mutate(
            {
                event_type: eventType,
                endpoint_url: endpointUrl.trim(),
                description: description.trim() || undefined,
            },
            {
                onSuccess: () => {
                    setEndpointUrl('');
                    setDescription('');
                },
            }
        );
    };

    const subscriptions = query.data ?? [];

    return (
        <div className="space-y-5">
            <div className="pb-4 border-b border-[var(--theme-border)]">
                <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Event Webhooks ({activeCountry})</h3>
                <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                    Register HTTPS endpoints per country for order, inventory, customer, procurement, and shift events.
                    {!canManage && ' Read-only access for this account.'}
                </p>
            </div>

            {canManage && (
                <form onSubmit={handleSubmit} className="p-4 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-2xl space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="space-y-1">
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-secondary)] block">
                                Event
                            </label>
                            <select
                                aria-label="Webhook event type"
                                value={eventType}
                                onChange={(e) => setEventType(e.target.value as WebhookEventType)}
                                className="w-full h-10 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 text-xs text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-accent)]"
                            >
                                {WEBHOOK_EVENT_TYPES.map(ev => (
                                    <option key={ev} value={ev}>{ev}</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1 md:col-span-2">
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-secondary)] block">
                                HTTPS Endpoint URL
                            </label>
                            <input
                                type="url"
                                required
                                value={endpointUrl}
                                onChange={(e) => setEndpointUrl(e.target.value)}
                                placeholder="https://api.example.com/webhooks/siifmart"
                                className="w-full h-10 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 text-xs font-mono text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-accent)]"
                            />
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                        <div className="flex-1 space-y-1">
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--theme-text-secondary)] block">
                                Description (optional)
                            </label>
                            <input
                                type="text"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="e.g. ERP order sync receiver"
                                className="w-full h-10 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3 text-xs text-[var(--theme-text-primary)] outline-none focus:border-[var(--theme-accent)]"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={createMutation.isPending}
                            className="h-10 px-4 bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                            <Plus size={14} />
                            <span>{createMutation.isPending ? 'Adding...' : 'Add Webhook'}</span>
                        </button>
                    </div>
                </form>
            )}

            {query.isError ? (
                <div role="alert" className="text-xs text-[var(--theme-status-danger-text)]">
                    Could not load webhook subscriptions.{' '}
                    <button type="button" onClick={() => void query.refetch()} className="underline font-semibold cursor-pointer">
                        Retry
                    </button>
                </div>
            ) : query.isPending ? (
                <p role="status" className="text-xs text-[var(--theme-text-secondary)]">Loading webhook subscriptions...</p>
            ) : subscriptions.length === 0 ? (
                <div className="p-6 text-center bg-[var(--theme-bg-subtle)] border border-dashed border-[var(--theme-border)] rounded-2xl text-xs text-[var(--theme-text-secondary)]">
                    <Webhook size={20} className="mx-auto mb-2 opacity-50" />
                    No webhook endpoints registered for {activeCountry} yet.
                </div>
            ) : (
                <div className="divide-y divide-[var(--theme-border)] border border-[var(--theme-border)] rounded-2xl overflow-hidden">
                    {subscriptions.map(sub => (
                        <div key={sub.id} className="p-4 bg-[var(--theme-bg-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]">
                                        {sub.event_type}
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                        sub.is_active
                                            ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                                            : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                                    }`}>
                                        {sub.is_active ? 'Active' : 'Paused'}
                                    </span>
                                </div>
                                <p className="text-xs font-mono text-[var(--theme-text-primary)] truncate">{sub.endpoint_url}</p>
                                {sub.description && (
                                    <p className="text-[11px] text-[var(--theme-text-secondary)]">{sub.description}</p>
                                )}
                            </div>
                            {canManage && (
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        disabled={toggleMutation.isPending}
                                        onClick={() => toggleMutation.mutate({ id: sub.id, is_active: !sub.is_active })}
                                        className="h-8 px-3 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-lg text-[11px] font-semibold text-[var(--theme-text-primary)] cursor-pointer disabled:opacity-50"
                                    >
                                        {sub.is_active ? 'Pause' : 'Resume'}
                                    </button>
                                    {pendingDeleteId === sub.id ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setPendingDeleteId(null)}
                                                className="h-8 px-2.5 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-lg text-[11px] font-semibold text-[var(--theme-text-secondary)] cursor-pointer"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                disabled={removeMutation.isPending}
                                                onClick={() => {
                                                    setPendingDeleteId(null);
                                                    removeMutation.mutate(sub.id);
                                                }}
                                                className="h-8 px-2.5 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-lg text-[11px] font-semibold text-[var(--theme-status-danger-text)] cursor-pointer disabled:opacity-50"
                                            >
                                                Confirm
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setPendingDeleteId(sub.id)}
                                            className="h-8 px-2.5 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-lg text-[var(--theme-status-danger-text)] cursor-pointer"
                                            title="Remove webhook"
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
