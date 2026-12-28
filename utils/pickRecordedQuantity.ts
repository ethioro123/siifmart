import type { JobItem } from '../types';

export function recordedPickedQuantity(item: JobItem): number | null {
    return typeof item.pickedQty === 'number' && Number.isFinite(item.pickedQty) && item.pickedQty >= 0
        ? item.pickedQty : null;
}

export function remainingPickedReturnQuantity(item: JobItem): number {
    const returned = item.returnedQty ?? 0;
    if (!Number.isFinite(returned) || returned < 0) return 0;
    return Math.max(0, (recordedPickedQuantity(item) ?? 0) - returned);
}

export function parsePickAmendedQuantity(value: string): number | null {
    const normalized = value.trim();
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : null;
}
