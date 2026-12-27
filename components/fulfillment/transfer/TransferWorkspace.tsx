import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';

interface TransferWorkspaceProps {
    title: string;
    closeLabel: string;
    onClose: () => void;
    children: ReactNode;
    navigation?: ReactNode;
    description?: string;
    busy?: boolean;
    size?: 'workspace' | 'details' | 'receipt' | 'exception';
    header?: ReactNode;
}

const sizes = {
    workspace: 'max-w-[1440px] md:h-[min(860px,92dvh)]',
    details: 'max-w-5xl md:h-auto',
    receipt: 'max-w-2xl md:h-auto',
    exception: 'max-w-3xl md:h-auto',
};

export function TransferWorkspace({
    title, closeLabel, onClose, children, navigation, description, busy = false,
    size = 'workspace', header,
}: TransferWorkspaceProps) {
    const dialogRef = useFulfillmentDialogFocus(true, onClose, !busy);

    return createPortal(
        <div className={`fixed inset-0 flex items-center justify-center bg-[var(--theme-overlay)] md:p-5 ${size === 'details' ? 'z-[150]' : 'z-[9999]'}`}>
            <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} aria-busy={busy}
                className={`ui-dialog workspace-modal flex h-[100dvh] w-full min-w-0 flex-col overflow-hidden rounded-none pt-[env(safe-area-inset-top)] md:max-h-[92dvh] md:rounded-2xl md:pt-0 ${sizes[size]}`}>
                {header ?? (
                    <header className="shrink-0 border-b border-[var(--theme-border)] bg-[var(--theme-bg-panel)] px-4 py-3 md:px-6">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <h2 className="break-words text-lg font-semibold text-[var(--theme-text-primary)]">{title}</h2>
                                {description && <p className="mt-0.5 text-sm text-[var(--theme-text-secondary)]">{description}</p>}
                            </div>
                            <button type="button" aria-label={closeLabel} disabled={busy} onClick={onClose}
                                className="ui-action ui-action--ghost size-11 shrink-0 p-0">
                                <X size={18} aria-hidden="true" />
                            </button>
                        </div>
                        {navigation && <fieldset disabled={busy} className="mt-3 min-w-0">{navigation}</fieldset>}
                    </header>
                )}
                {children}
            </div>
        </div>,
        document.body,
    );
}
