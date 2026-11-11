// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { useDashboardData } from '../../hooks/useDashboardData';
import { ExistingDashboardContent } from '../../components/dashboard/shared/ExistingDashboardContent';

vi.mock('../../contexts/DataContext', () => ({ useData: () => ({ activeSite: null }) }));
vi.mock('../../utils/permissions', () => ({ canAccessModule: () => true, hasPermission: () => true }));
vi.mock('../../components/shared', () => ({ ModuleErrorBoundary: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('../../pages/CentralOperations', () => ({ default: () => <p>Operating detail</p> }));
const demand = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useOperationalDataDemand', () => ({ useOperationalDataDemand: demand }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('deferred territorial operations', () => {
    it('waits for complete primary figures and then viewport proximity', async () => {
        let inspect: IntersectionObserverCallback | undefined;
        const observe = vi.fn();
        const disconnect = vi.fn();
        vi.stubGlobal('IntersectionObserver', class {
            constructor(callback: IntersectionObserverCallback) { inspect = callback; }
            observe = observe;
            disconnect = disconnect;
        });
        const data = { territorial: true, countryWide: true, complete: false, user: { role: 'country_managing_director' } } as unknown as ReturnType<typeof useDashboardData>;
        const screen = render(<ExistingDashboardContent data={data} />);
        expect(observe).not.toHaveBeenCalled();
        expect(demand).toHaveBeenLastCalledWith(false);
        screen.rerender(<ExistingDashboardContent data={{ ...data, complete: true }} />);
        expect(observe).toHaveBeenCalledTimes(1);
        expect(demand).toHaveBeenLastCalledWith(false);
        await act(async () => { inspect?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver); });
        expect(demand).toHaveBeenLastCalledWith(true);
        expect(disconnect).toHaveBeenCalled();
    });
});
