import type { PurchaseOrder, User, WMSJob } from '../types';

const facilityReceivers = [
    'store_manager', 'picker', 'packer', 'receiver', 'inventory_specialist',
    'forklift_operator', 'stock_clerk', 'driver', 'receiving_operator',
    'putaway_operator', 'inbound_qc_inspector', 'returns_operator', 'returns_clerk'
];
const receivingSupervisors = ['group_ceo', 'warehouse_manager', 'country_operations_director', 'country_managing_director'];

export function usesFacilityReceivingManifest(role?: string) {
    return Boolean(role && facilityReceivers.includes(role));
}

export function isOpenForReceiving(status: PurchaseOrder['status']) {
    return ['Approved', 'Ordered', 'Partially Received'].includes(status);
}

export function matchesReceivingJob(order: PurchaseOrder, job: WMSJob) {
    return job.type === 'RECEIVE' && Boolean(job.orderRef)
        && [order.id, order.poNumber, order.po_number].includes(job.orderRef);
}

export function canProcessReceivingOrder(order: PurchaseOrder, jobs: WMSJob[], user?: User | null, siteId?: string) {
    if (!user || !isOpenForReceiving(order.status) || (siteId && order.siteId !== siteId)) return false;
    if (receivingSupervisors.includes(user.role)) return true;
    const activeJobs = jobs.filter(job => matchesReceivingJob(order, job)
        && !['Completed', 'Cancelled', 'Deleted'].includes(job.status));
    if (activeJobs.some(job => job.assignedTo && [user.id, user.employeeId].includes(job.assignedTo))) return true;
    return usesFacilityReceivingManifest(user.role) && order.siteId === user.siteId
        && (activeJobs.length === 0 || activeJobs.some(job => !job.assignedTo));
}
