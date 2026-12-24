import type { VendorInvoice } from '../types';

export interface ApSummaryStats {
    totalOutstanding: number;
    matchedCount: number;
    matchedAmount: number;
    discrepancyCount: number;
    selectedAmount: number;
}

/** Remaining unpaid commercial balance for a vendor invoice. */
export function getInvoiceRemainingBalance(
    invoice: Pick<VendorInvoice, 'totalAmount' | 'amountPaid' | 'status'>
): number {
    if (invoice.status === 'Paid' || invoice.status === 'Voided') {
        return 0;
    }
    const total = Number(invoice.totalAmount) || 0;
    const paid = Number(invoice.amountPaid) || 0;
    return Math.max(0, Math.round((total - paid) * 100) / 100);
}

/** Whether an invoice satisfies AP 3-way match and balance requirements for payment batching. */
export function isInvoiceEligibleForPaymentRun(
    invoice: Pick<VendorInvoice, 'matchStatus' | 'status' | 'paymentRunId' | 'totalAmount' | 'amountPaid'>
): boolean {
    const isMatched =
        invoice.matchStatus === 'Matched' || invoice.matchStatus === 'Manual_Override';
    const isPayableStatus =
        invoice.status === 'Approved' || invoice.status === 'Partially_Paid';
    return (
        isMatched &&
        isPayableStatus &&
        !invoice.paymentRunId &&
        getInvoiceRemainingBalance(invoice) > 0
    );
}

/** Computes AP KPI ribbon metrics using unpaid remaining balances. */
export function calculateApSummaryStats(
    invoices: VendorInvoice[],
    selectedInvoiceIds: string[]
): ApSummaryStats {
    const selectedSet = new Set(selectedInvoiceIds);
    let totalOutstanding = 0;
    let matchedCount = 0;
    let matchedAmount = 0;
    let discrepancyCount = 0;
    let selectedAmount = 0;

    for (const inv of invoices) {
        const remaining = getInvoiceRemainingBalance(inv);
        if (inv.status !== 'Paid' && inv.status !== 'Voided') {
            totalOutstanding += remaining;
        }
        if (inv.matchStatus === 'Matched' || inv.matchStatus === 'Manual_Override') {
            matchedCount++;
            if (inv.status !== 'Paid' && inv.status !== 'Voided') {
                matchedAmount += remaining;
            }
        } else if (inv.matchStatus.startsWith('Discrepancy')) {
            discrepancyCount++;
        }
        if (selectedSet.has(inv.id)) {
            selectedAmount += remaining;
        }
    }

    return {
        totalOutstanding: Math.round(totalOutstanding * 100) / 100,
        matchedCount,
        matchedAmount: Math.round(matchedAmount * 100) / 100,
        discrepancyCount,
        selectedAmount: Math.round(selectedAmount * 100) / 100,
    };
}

export interface InvoiceApAgingSummary {
    current: number;
    days1to30: number;
    days31to60: number;
    days60Plus: number;
    totalOutstanding: number;
}

/** Computes exact AP Aging brackets from unpaid Vendor Invoices using real due dates. */
export function calculateInvoiceApAging(invoices: VendorInvoice[]): InvoiceApAgingSummary {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();
    const dayMs = 24 * 3600 * 1000;

    let current = 0;
    let days1to30 = 0;
    let days31to60 = 0;
    let days60Plus = 0;
    let totalOutstanding = 0;

    for (const inv of invoices || []) {
        const remaining = getInvoiceRemainingBalance(inv);
        if (remaining <= 0) continue;

        const dueStr = inv.dueDate || inv.invoiceDate;
        const dueDate = dueStr ? new Date(dueStr) : new Date(todayMs);
        dueDate.setHours(0, 0, 0, 0);
        const daysOverdue = Math.floor((todayMs - dueDate.getTime()) / dayMs);

        if (daysOverdue <= 0) current += remaining;
        else if (daysOverdue <= 30) days1to30 += remaining;
        else if (daysOverdue <= 60) days31to60 += remaining;
        else days60Plus += remaining;

        totalOutstanding += remaining;
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;
    return {
        current: round2(current),
        days1to30: round2(days1to30),
        days31to60: round2(days31to60),
        days60Plus: round2(days60Plus),
        totalOutstanding: round2(totalOutstanding),
    };
}
