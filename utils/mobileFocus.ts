export function isCoarsePointer(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return false;
    }
    try {
        return window.matchMedia('(pointer: coarse)').matches;
    } catch {
        return false;
    }
}

export function focusWithoutScroll(
    el: HTMLElement | null | undefined,
    skipOnTouch = false
): void {
    if (!el) return;
    if (skipOnTouch && isCoarsePointer()) return;
    try {
        el.focus({ preventScroll: true });
    } catch {
        el.focus();
    }
}
