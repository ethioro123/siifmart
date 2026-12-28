import type { JobItem } from '../types';

export function recordedPutawayQuantity(line: JobItem): number | null {
    return ['Picked', 'Completed', 'Short'].includes(line.status) &&
        typeof line.pickedQty === 'number' && Number.isFinite(line.pickedQty) && line.pickedQty >= 0
        ? line.pickedQty : null;
}
