// @vitest-environment jsdom
import { renderHook, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useHasOperationalDataDemand, useOperationalDataDemand } from '../../hooks/useOperationalDataDemand';

afterEach(cleanup);

describe('operational data demand', () => {
    it('keeps startup idle and releases demand when the screen unmounts', () => {
        const observer = renderHook(() => useHasOperationalDataDemand());
        expect(observer.result.current).toBe(false);
        const screen = renderHook(() => useOperationalDataDemand(true));
        expect(observer.result.current).toBe(true);
        screen.unmount();
        expect(observer.result.current).toBe(false);
    });

    it('retains demand while another screen still needs the working set', () => {
        const first = renderHook(() => useOperationalDataDemand(true));
        const second = renderHook(() => useOperationalDataDemand(true));
        const observer = renderHook(() => useHasOperationalDataDemand());
        first.unmount();
        expect(observer.result.current).toBe(true);
        second.unmount();
        expect(observer.result.current).toBe(false);
    });
});
