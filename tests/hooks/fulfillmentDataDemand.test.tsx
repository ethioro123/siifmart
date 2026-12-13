// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useFulfillmentDataDemand, useHasFulfillmentDataDemand } from '../../hooks/useFulfillmentDataDemand';

describe('useFulfillmentDataDemand', () => {
    it('stays false with zero consumers and flips true only while an active consumer is mounted', () => {
        const { result: demandResult } = renderHook(() => useHasFulfillmentDataDemand());
        expect(demandResult.current).toBe(false);

        const { unmount } = renderHook(() => useFulfillmentDataDemand(true));
        expect(demandResult.current).toBe(true);

        unmount();
        expect(demandResult.current).toBe(false);
    });
});
