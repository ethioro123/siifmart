import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { getPoApprovalPolicy } from '../../utils/poApprovalPolicy';
import { ReceiptPreview } from '../../components/settings/ReceiptPreview';
import { generateReprintReceiptHtml } from '../../components/pos-command/utils/receiptTemplate';
import type { PurchaseOrder, Site } from '../../types';

const baseSite: Site = {
    id: 'site-1',
    name: 'Nairobi Hub',
    code: 'WH-KE-01',
    type: 'Warehouse',
    address: 'Nairobi',
    status: 'Active',
    country: 'KE',
    regionCode: 'REG-KE-1',
};

const makePO = (overrides: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
    id: 'po-1',
    poNumber: 'PO-2026-0001',
    siteId: 'site-1',
    supplierId: 'sup-1',
    supplierName: 'FreshCo',
    date: '2026-11-13',
    expectedDelivery: null,
    status: 'Pending',
    totalAmount: 150_000_000,
    itemsCount: 1,
    currency: 'KES',
    country_code: 'KE',
    region_code: 'REG-KE-1',
    createdBy: 'Buyer Alice',
    requestedBy: 'Buyer Alice',
    financeClearedAt: '2026-11-13T10:00:00Z',
    financeClearedAmount: 150_000_000,
    financeClearedSupplierId: 'sup-1',
    financeClearedCurrency: 'KES',
    financeClearedPaymentTerms: 'Net 30',
    paymentTerms: 'Net 30',
    lineItems: [],
    ...overrides,
});

describe('getPoApprovalPolicy — Tier 3 MD recommendation & group_ceo self-approval block', () => {
    it('requires Country MD recommendation even for group_ceo above 100M', () => {
        const policyWithoutMd = getPoApprovalPolicy({
            po: makePO(),
            role: 'group_ceo',
            actorName: 'CEO Bob',
            sites: [baseSite],
            regions: [{ code: 'REG-KE-1', name: 'Nairobi', country: 'KE', status: 'active', autonomous_po_limit: 10_000_000 } as any],
        });
        expect(policyWithoutMd.isGroupTier).toBe(true);
        expect(policyWithoutMd.countryMdRecommended).toBe(false);
        expect(policyWithoutMd.canApprove).toBe(false);

        const policyWithMd = getPoApprovalPolicy({
            po: makePO({ countryMdRecommendedAt: '2026-11-13T11:00:00Z' } as any),
            role: 'group_ceo',
            actorName: 'CEO Bob',
            sites: [baseSite],
            regions: [{ code: 'REG-KE-1', name: 'Nairobi', country: 'KE', status: 'active', autonomous_po_limit: 10_000_000 } as any],
        });
        expect(policyWithMd.canApprove).toBe(true);
    });

    it('blocks self-approval for group_ceo when group_ceo created or requested the PO', () => {
        const policySelf = getPoApprovalPolicy({
            po: makePO({
                totalAmount: 5_000_000,
                createdBy: 'CEO Bob',
                requestedBy: 'CEO Bob',
            }),
            role: 'group_ceo',
            actorName: 'CEO Bob',
            sites: [baseSite],
            regions: [{ code: 'REG-KE-1', name: 'Nairobi', country: 'KE', status: 'active', autonomous_po_limit: 10_000_000 } as any],
        });
        expect(policySelf.isCreator).toBe(true);
        expect(policySelf.canApprove).toBe(false);
    });
});

describe('ReceiptPreview & generateReprintReceiptHtml — Settings-controlled selling tax', () => {
    it('hides tax row and eTIMS invoice note and keeps TOTAL at 2,657.00 when taxOnSelling is false', () => {
        const markup = renderToStaticMarkup(
            React.createElement(ReceiptPreview, {
                settings: {
                    country: 'KE',
                    currency: 'KES',
                    taxRate: 16,
                    taxOnSelling: false,
                    countryConfigs: {
                        KE: { taxRate: 16, taxOnSelling: false, taxOnPurchasing: false },
                    } as any,
                },
            })
        );
        expect(markup).not.toContain('eTIMS Compliant');
        expect(markup).not.toContain('Tax (16%)');
        expect(markup).toContain('KSh2,657.00');
    });

    it('renders tax row, eTIMS invoice note, and taxed TOTAL when taxOnSelling is true', () => {
        const markup = renderToStaticMarkup(
            React.createElement(ReceiptPreview, {
                settings: {
                    country: 'KE',
                    currency: 'KES',
                    taxRate: 16,
                    taxOnSelling: true,
                    countryConfigs: {
                        KE: { taxRate: 16, taxOnSelling: true, taxOnPurchasing: false },
                    } as any,
                },
            })
        );
        expect(markup).toContain('eTIMS Compliant - Valid Tax Invoice');
        expect(markup).toContain('Tax (16%)');
        expect(markup).toContain('KSh425.12');
        expect(markup).toContain('KSh3,082.12');
    });

    it('omits Tax row on zero-tax reprint receipts and formats Kenya receipts in KSh', () => {
        const untaxedHtml = generateReprintReceiptHtml({
            id: 'sale-1',
            date: '2026-11-13T12:00:00Z',
            countryCode: 'KE',
            currency: 'KSh',
            subtotal: 500,
            tax: 0,
            total: 500,
            method: 'Cash',
            items: [{ name: 'Cooking Oil 1L', quantity: 1, price: 500 }],
        });
        expect(untaxedHtml).not.toContain('<span>Tax:</span>');
        expect(untaxedHtml).toContain('KSh 500');

        const taxedHtml = generateReprintReceiptHtml({
            id: 'sale-2',
            date: '2026-11-13T12:00:00Z',
            countryCode: 'KE',
            currency: 'KSh',
            subtotal: 500,
            tax: 80,
            total: 580,
            method: 'Card',
            items: [{ name: 'Cooking Oil 1L', quantity: 1, price: 500 }],
        });
        expect(taxedHtml).toContain('<span>Tax:</span>');
        expect(taxedHtml).toContain('KSh 80');
        expect(taxedHtml).toContain('KSh 580');
    });
});
