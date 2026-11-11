// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFulfillmentDialogFocus } from '../../hooks/useFulfillmentDialogFocus';

afterEach(cleanup);

function Dialog({ onClose, canClose = true }: { onClose: () => void; canClose?: boolean }) {
    const ref = useFulfillmentDialogFocus(true, onClose, canClose);
    return (
        <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Job">
            <button type="button">First action</button>
            <button type="button">Last action</button>
        </div>
    );
}

describe('Fulfillment job dialog focus', () => {
    it('keeps keyboard focus in the dialog, honors submit locks, and restores focus', async () => {
        const trigger = document.createElement('button');
        document.body.append(trigger);
        trigger.focus();
        const onClose = vi.fn();
        const view = render(<Dialog onClose={onClose} canClose={false} />);
        const first = screen.getByRole('button', { name: 'First action' });
        const last = screen.getByRole('button', { name: 'Last action' });
        await waitFor(() => expect(document.activeElement).toBe(first));
        fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(last);
        fireEvent.keyDown(document, { key: 'Tab' });
        expect(document.activeElement).toBe(first);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
        view.rerender(<Dialog onClose={onClose} />);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledOnce();
        view.unmount();
        expect(document.activeElement).toBe(trigger);
        trigger.remove();
    });
});
