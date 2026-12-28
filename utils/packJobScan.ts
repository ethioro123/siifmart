import type { Product, WMSJob } from '../types';
import { formatJobId } from './jobIdFormatter';
import { matchesPackItemScan } from './packScanValidation';

export function findPackJobsForScan(
    jobs: WMSJob[], products: Product[], value: string, resolveOrderRef: (reference: string) => string
): { matches: WMSJob[]; exactReference: boolean } {
    const scan = value.trim().toUpperCase();
    if (!scan) return { matches: [], exactReference: false };
    const active = jobs.filter(job => job.type === 'PACK' && ['Pending', 'In-Progress'].includes(job.status));
    const references = (job: WMSJob) => [
        job.id, job.jobNumber, job.orderRef, job.orderRef && resolveOrderRef(job.orderRef),
        job.trackingNumber, formatJobId(job)
    ];
    const exact = active.filter(job => references(job).some(reference => reference?.trim().toUpperCase() === scan));
    if (exact.length) return { matches: exact, exactReference: true };
    const clean = (reference: string) => reference.replace(/[-\s]/g, '').toUpperCase();
    const identifier = clean(scan);
    const equivalent = active.filter(job => references(job).some(reference => reference && clean(reference) === identifier));
    if (equivalent.length) return { matches: equivalent, exactReference: true };
    const matches = active.filter(job => job.lineItems?.some(line => {
        const product = products.find(candidate => candidate.id === line.productId && candidate.siteId === job.siteId);
        return matchesPackItemScan(scan, line, product);
    }));
    return { matches, exactReference: false };
}
