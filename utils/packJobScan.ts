import type { Product, WMSJob } from '../types';
import { formatJobId } from './jobIdFormatter';
import { matchesPackItemScan } from './packScanValidation';

export function findPackJobsForScan(jobs: WMSJob[], products: Product[], value: string): WMSJob[] {
    const scan = value.trim().toUpperCase();
    if (!scan) return [];
    const active = jobs.filter(job => job.type === 'PACK' && ['Pending', 'In-Progress'].includes(job.status));
    const exact = active.filter(job => [job.id, job.jobNumber, job.orderRef, job.trackingNumber, formatJobId(job)]
        .some(reference => reference?.trim().toUpperCase() === scan));
    if (exact.length) return exact;
    return active.filter(job => job.lineItems?.some(line => {
        const product = products.find(candidate => candidate.id === line.productId && candidate.siteId === job.siteId);
        return matchesPackItemScan(scan, line, product);
    }));
}
