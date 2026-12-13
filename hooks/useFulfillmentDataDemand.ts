import { useEffect, useSyncExternalStore } from 'react';

const consumers = new Set<symbol>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
const snapshot = () => consumers.size > 0;
const notify = () => listeners.forEach(listener => listener());

// UI demand only: domain data and authorization remain in the existing queries.
export function useFulfillmentDataDemand(needed: boolean) {
    useEffect(() => {
        if (!needed) return;
        const consumer = Symbol();
        consumers.add(consumer);
        notify();
        return () => {
            consumers.delete(consumer);
            notify();
        };
    }, [needed]);
}

export function useHasFulfillmentDataDemand() {
    return useSyncExternalStore(subscribe, snapshot, () => false);
}
