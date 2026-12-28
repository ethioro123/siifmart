import type { JobItem } from '../types';

export function remainingPackedReturnQuantity(item: JobItem): number {
    const packed = item.packedQty;
    const returned = item.returnedQty ?? 0;
    if (typeof packed !== 'number' || !Number.isFinite(packed) || !Number.isFinite(returned) || returned < 0) return 0;
    return Math.max(0, packed - returned);
}
