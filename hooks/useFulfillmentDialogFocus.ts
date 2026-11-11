import { useEffect, useRef } from 'react';

const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let openDialogCount = 0;
let previousBodyOverflow = '';

/** Keyboard focus and scroll handling for the full-screen Fulfillment job dialogs. */
export function useFulfillmentDialogFocus(isOpen: boolean, onClose: () => void, canClose = true) {
    const dialogRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    const canCloseRef = useRef(canClose);
    onCloseRef.current = onClose;
    canCloseRef.current = canClose;

    useEffect(() => {
        if (!isOpen) return;
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (openDialogCount === 0) {
            previousBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
        }
        openDialogCount += 1;
        const frame = window.requestAnimationFrame(() => {
            (dialogRef.current?.querySelector<HTMLElement>(focusableSelector) || dialogRef.current)?.focus();
        });
        const onKeyDown = (event: KeyboardEvent) => {
            const dialog = dialogRef.current;
            if (!dialog?.contains(document.activeElement)) return;
            if (event.key === 'Escape' && canCloseRef.current) {
                event.preventDefault();
                onCloseRef.current();
                return;
            }
            if (event.key !== 'Tab') return;
            const items = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector));
            if (!items.length) {
                event.preventDefault();
                dialog.focus();
            } else if (event.shiftKey && (document.activeElement === items[0] || document.activeElement === dialog)) {
                event.preventDefault();
                items[items.length - 1].focus();
            } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
                event.preventDefault();
                items[0].focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            window.cancelAnimationFrame(frame);
            document.removeEventListener('keydown', onKeyDown);
            openDialogCount = Math.max(0, openDialogCount - 1);
            if (openDialogCount === 0) document.body.style.overflow = previousBodyOverflow;
            previousFocus?.focus();
        };
    }, [isOpen]);

    return dialogRef;
}
