import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { generatePOHTML, POPrintView } from '../../../components/procurement/POPrintView';
import type { PurchaseOrder, SystemConfig } from '../../../types';

const order: PurchaseOrder = {
    id: 'po-1', siteId: 'store-1', countryCode: 'KE', supplierId: 'supplier-1',
    supplierName: 'Coffee producer', date: '2026-12-23', status: 'Approved',
    totalAmount: 100, itemsCount: 0, expectedDelivery: null, lineItems: [],
};

const settings: Partial<SystemConfig> = {
    country: 'ET', registeredAddress: 'Ethiopia address',
    countryConfigs: {
        KE: {
            legalBusinessName: 'Kenya Trading & Retail',
            registeredAddress: 'Kenya <registered> address',
            taxVatNumber: 'KE-VAT-010',
            taxOnPurchasing: true,
            supportContact: 'support@example.test',
            supportPhone: '+254 700 000 000',
        },
    },
};

describe('purchase order issuer', () => {
    it('uses escaped issuer details from the document country in both print paths', () => {
        const html = generatePOHTML(order, [], null, [], settings);
        const printView = renderToStaticMarkup(
            <POPrintView po={order} sites={[]} user={null} allProducts={[]} settings={settings} />,
        );
        for (const output of [html, printView]) {
            expect(output).toContain('Kenya Trading &amp; Retail');
            expect(output).toContain('Kenya &lt;registered&gt; address');
            expect(output).toContain('KE-VAT-010');
            expect(output).toContain('support@example.test');
            expect(output).toContain('+254 700 000 000');
            expect(output).not.toContain('Ethiopia address');
        }
    });

    it('omits issuer details on older orders without an identifiable country or site', () => {
        const html = generatePOHTML({ ...order, countryCode: undefined }, [], null, [], settings);
        expect(html).not.toContain('Ethiopia address');
        expect(html).not.toContain('Kenya Trading');
    });

    it('hides the VAT registration when procurement tax is disabled for the country', () => {
        const noTax = { ...settings, countryConfigs: { KE: {
            ...settings.countryConfigs?.KE, taxOnPurchasing: false,
        } } };
        expect(generatePOHTML(order, [], null, [], noTax)).not.toContain('KE-VAT-010');
    });

    it('matches subtotal across print HTML and preview when shipping, tax, and discount are present', () => {
        const pricedOrder: PurchaseOrder = {
            ...order,
            totalAmount: 1180,
            shippingCost: 100,
            taxAmount: 130,
            discount: 50,
            lineItems: [],
        };
        const html = generatePOHTML(pricedOrder, [], null, [], settings);
        const printView = renderToStaticMarkup(
            <POPrintView po={pricedOrder} sites={[]} user={null} allProducts={[]} settings={settings} />,
        );
        for (const output of [html, printView]) {
            expect(output).toContain('1,000');
            expect(output).toContain('- KSh 50');
            expect(output).toContain('100');
            expect(output).toContain('130');
            expect(output).toContain('1,180');
        }
    });
});
