// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Modal from '../../../components/Modal';
import { MobileTabSelector } from '../../../components/fulfillment/TabSelectors';
import { FulfillmentRecoveryControls } from '../../../components/fulfillment/FulfillmentRecoveryControls';
import { focusWithoutScroll } from '../../../utils/mobileFocus';
import type { OpTab } from '../../../components/fulfillment/FulfillmentContext';

const fulfillmentDataState = vi.hoisted(() => ({
    value: {
        queueError: false,
        queueHasMore: false,
        queueLoading: false,
        historyError: false,
        historyHasMore: false,
        historyLoading: false,
        refreshJobs: vi.fn(),
        loadMoreJobs: vi.fn(),
        loadHistoricalJobs: vi.fn(),
        loadMoreHistory: vi.fn(),
    }
}));

vi.mock('../../../components/fulfillment/FulfillmentDataProvider', () => ({
    useFulfillmentData: () => fulfillmentDataState.value,
}));

vi.mock('../../../contexts/CentralStore', () => ({
    useStore: () => ({ user: { id: 'worker-1', role: 'warehouse_manager' } }),
}));

vi.mock('../../../contexts/GamificationContext', () => ({
    useGamification: () => ({ workerPoints: [], getWorkerPoints: vi.fn(), getLeaderboard: vi.fn(() => []) }),
}));

describe('Fulfillment mobile viewport stability', () => {
    const originalMatchMedia = window.matchMedia;

    beforeEach(() => {
        vi.restoreAllMocks();
        fulfillmentDataState.value = {
            queueError: false,
            queueHasMore: false,
            queueLoading: false,
            historyError: false,
            historyHasMore: false,
            historyLoading: false,
            refreshJobs: vi.fn(),
            loadMoreJobs: vi.fn(),
            loadHistoricalJobs: vi.fn(),
            loadMoreHistory: vi.fn(),
        };
    });

    afterEach(() => {
        cleanup();
        window.matchMedia = originalMatchMedia;
    });

    it('FulfillmentRecoveryControls renders null when idle so no phantom gap pushes content down', () => {
        const { container } = render(<FulfillmentRecoveryControls />);
        expect(container.firstChild).toBeNull();
    });

    it('MobileTabSelector keeps quickTabs button order fixed when activeTab changes', () => {
        const visibleTabs: OpTab[] = ['RECEIVE', 'PICK', 'PACK', 'PUTAWAY', 'COUNT'];
        const setActiveTab = vi.fn();
        const t = (k: string) => k.split('.').pop() || k;

        const { rerender } = render(
            <MobileTabSelector
                activeTab="PICK"
                setActiveTab={setActiveTab}
                visibleTabs={visibleTabs}
                t={t}
                filteredJobs={[]}
            />
        );

        const getPrimaryLabels = () =>
            Array.from(screen.getByRole('group', { name: 'primaryOperations' }).querySelectorAll('button'))
                .slice(0, 3)
                .map(btn => btn.textContent?.trim());

        const initialOrder = getPrimaryLabels();
        expect(initialOrder).toEqual(['pick', 'pack', 'putaway']);

        rerender(
            <MobileTabSelector
                activeTab="RECEIVE"
                setActiveTab={setActiveTab}
                visibleTabs={visibleTabs}
                t={t}
                filteredJobs={[]}
            />
        );
        expect(getPrimaryLabels()).toEqual(initialOrder);

        fireEvent.click(screen.getByRole('button', { name: 'pack' }));
        expect(setActiveTab).toHaveBeenCalledWith('PACK');
    });

    it('focusWithoutScroll skips focusing on coarse pointers when skipOnTouch=true and passes preventScroll on desktop', () => {
        const focusSpy = vi.fn();
        const fakeInput = { focus: focusSpy } as unknown as HTMLElement;

        window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as any;
        focusWithoutScroll(fakeInput, true);
        expect(focusSpy).not.toHaveBeenCalled();

        window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as any;
        focusWithoutScroll(fakeInput, true);
        expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    });

    it('Modal with mobileFullScreen omits 1rem inline wrapper padding and sets 100dvh maxHeight', () => {
        render(
            <Modal isOpen title="Receive Details" onClose={vi.fn()} mobileFullScreen>
                <div>Body content</div>
            </Modal>
        );

        const dialog = screen.getByRole('dialog', { name: 'Receive Details' });
        const wrapper = dialog.parentElement as HTMLElement;
        expect(wrapper.style.paddingTop).toBe('');
        expect(dialog.style.maxHeight).toBe('100dvh');
    });
});
