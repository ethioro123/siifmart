// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransferWorkspace } from '../../../components/fulfillment/transfer/TransferWorkspace';

afterEach(cleanup);

describe('Transfer workspace', () => {
    it('labels the dialog, returns focus and keeps navigation locked while saving', async () => {
        const onClose = vi.fn();
        const { rerender, unmount } = render(<button type="button">Open transfers</button>);
        const trigger = screen.getByRole('button', { name: 'Open transfers' });
        trigger.focus();
        const workspace = (busy: boolean) => (
            <>
                <button type="button">Open transfers</button>
                <TransferWorkspace title="Transfer request" closeLabel="Dismiss" onClose={onClose} busy={busy}
                    navigation={<button type="button">Bulk distribution</button>}>
                    <input aria-label="Destination" />
                </TransferWorkspace>
            </>
        );
        rerender(workspace(false));
        expect(screen.getByRole('dialog', { name: 'Transfer request' })).toBeDefined();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Dismiss' })));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledOnce();

        rerender(workspace(true));
        const navigation = screen.getByRole('button', { name: 'Bulk distribution' });
        expect(navigation.matches(':disabled')).toBe(true);
        screen.getByRole('textbox', { name: 'Destination' }).focus();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledOnce();
        rerender(<><button type="button">Open transfers</button></>);
        expect(document.activeElement).toBe(trigger);
        unmount();
    });
});
