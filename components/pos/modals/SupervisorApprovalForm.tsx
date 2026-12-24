import React, { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { usePOSSupervisorApprovalMutation } from '../../../hooks/usePOSSupervisorApprovalMutation';
import type { OverrideReasonCode } from '../../../types/pos-zero-trust';

interface Props {
    siteId?: string;
    type: 'cart_void' | 'no_sale_drawer_kick';
    reason: OverrideReasonCode;
    details?: string;
    value?: number;
    submitLabel: string;
    onCancel: () => void;
    onApproved: () => void;
    children: React.ReactNode;
}

export function SupervisorApprovalForm({ siteId, type, reason, details, value, submitLabel, onCancel, onApproved, children }: Props) {
    const { t } = useLanguage();
    const approve = usePOSSupervisorApprovalMutation();
    const pending = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const drawerAvailable = type !== 'no_sale_drawer_kick' || !!window.electronAPI?.openAuthorizedCashDrawer;

    const submit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!siteId || !drawerAvailable || pending.current) return;
        const form = event.currentTarget;
        const values = new FormData(form);
        const email = String(values.get('supervisorEmail') || '').trim();
        const password = String(values.get('supervisorPassword') || '');
        const passwordInput = form.elements.namedItem('supervisorPassword');
        if (passwordInput instanceof HTMLInputElement) passwordInput.value = '';
        pending.current = true;
        setBusy(true);
        setError('');
        try {
            const applied = await approve({ siteId, type, reason, details, value, email, password });
            if (applied) onApproved();
            else setError(t('pos.drawerPulseFailed'));
        } catch {
            setError(t('pos.supervisorApprovalFailed'));
        } finally {
            pending.current = false;
            setBusy(false);
        }
    };

    const fieldClass = 'w-full min-h-11 px-3 rounded-xl border border-[var(--theme-input-border)] bg-[var(--theme-input-bg)] text-[var(--theme-input-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]';
    return (
        <form onSubmit={submit} className="space-y-4">
            <fieldset disabled={busy} className="space-y-3">
                {children}
                <label className="block space-y-1 text-sm text-[var(--theme-text-secondary)]">
                    <span>{t('pos.supervisorEmail')}</span>
                    <input name="supervisorEmail" type="email" required className={fieldClass} autoComplete="off" />
                </label>
                <label className="block space-y-1 text-sm text-[var(--theme-text-secondary)]">
                    <span>{t('pos.supervisorPassword')}</span>
                    <input name="supervisorPassword" type="password" required className={fieldClass} autoComplete="off" />
                </label>
            </fieldset>
            {(error || !drawerAvailable) && <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">{error || t('pos.drawerDesktopRequired')}</p>}
            <div className="flex gap-3">
                <button type="button" onClick={onCancel} disabled={busy}
                    className="min-h-11 flex-1 rounded-xl border border-[var(--theme-border)] text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">
                    {t('common.cancel')}
                </button>
                <button type="submit" disabled={busy || !siteId || !drawerAvailable}
                    className="min-h-11 flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--theme-primary)] text-sm font-semibold text-[var(--theme-primary-text)] focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50">
                    {busy && <Loader2 size={16} aria-hidden className="motion-safe:animate-spin" />}
                    {submitLabel}
                </button>
            </div>
        </form>
    );
}
