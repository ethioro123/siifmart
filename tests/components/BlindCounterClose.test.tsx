// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BlindCounterClose } from '../../components/pos/BlindCounterClose';
import { recordSyncQueueTelemetry } from '../../utils/terminalTelemetryState';

vi.mock('../../contexts/LanguageContext', () => ({
    useLanguage: () => ({
        currencySymbol: 'ETB',
        t: (key: string) => key
    })
}));

vi.mock('../../contexts/DataContext', () => ({
    useData: () => ({
        effectiveCountry: 'ET'
    })
}));

describe('BlindCounterClose sync safety gate', () => {
    beforeEach(() => {
        recordSyncQueueTelemetry({
            pendingCount: 0,
            failedCount: 0,
            lastSyncError: null,
            lastSyncedAtIso: null
        });
        Object.defineProperty(window.navigator, 'onLine', {
            configurable: true,
            value: true
        });
    });

    afterEach(() => {
        cleanup();
    });

    it('blocks Z-Report submission when offline sales remain pending', () => {
        recordSyncQueueTelemetry({ pendingCount: 3 });
        const onSubmit = vi.fn();

        render(
            <BlindCounterClose
                isOpen={true}
                pending={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
                denominations={{}}
                setDenominations={vi.fn()}
                notes=""
                setNotes={vi.fn()}
            />
        );

        expect(screen.getByText('pos.counterSyncPendingBlock')).toBeTruthy();
        expect(screen.getByText('pos.counterPendingCountLabel: 3')).toBeTruthy();
        const submitBtn = screen.getByRole('button', { name: 'pos.counterSubmit' }) as HTMLButtonElement;
        expect(submitBtn.disabled).toBe(true);
    });

    it('permits Z-Report submission once online and queue is empty', () => {
        const onSubmit = vi.fn();
        render(
            <BlindCounterClose
                isOpen={true}
                pending={false}
                onClose={vi.fn()}
                onSubmit={onSubmit}
                denominations={{ '100': 2 }}
                setDenominations={vi.fn()}
                notes=""
                setNotes={vi.fn()}
            />
        );

        expect(screen.queryByText('pos.counterSyncPendingBlock')).toBeNull();
        const checkbox = screen.getByRole('checkbox');
        fireEvent.click(checkbox);
        const submitBtn = screen.getByRole('button', { name: 'pos.counterSubmit' }) as HTMLButtonElement;
        expect(submitBtn.disabled).toBe(false);
        fireEvent.click(submitBtn);
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });
});
