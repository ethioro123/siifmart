import { describe, expect, it, vi } from 'vitest';
import { triggerReceiptPrint } from '../../../pages/sales-history/utils/receiptPrinter';
import * as printHelper from '../../../utils/printHelper';
import { SaleRecord, Site } from '../../../types';

describe('receiptPrinter', () => {
    it('prints receipt without throwing when item price or quantity is missing/undefined', () => {
        const printSpy = vi.spyOn(printHelper, 'printHtmlContent').mockImplementation(async () => ({ success: true }));

        const mockSale = {
            id: 'test-sale-1',
            siteId: 'site-1',
            date: '2026-11-06T10:00:00.000Z',
            receiptNumber: 'REC-001',
            cashierName: 'Cashier 1',
            method: 'Cash',
            status: 'Completed',
            subtotal: 100,
            tax: 0,
            total: 100,
            items: [
                {
                    id: 'item-1',
                    name: 'Test Product',
                    quantity: undefined as unknown as number,
                    price: undefined as unknown as number,
                }
            ]
        } as unknown as SaleRecord;

        const mockSettings = {
            storeName: 'Test Store'
        };

        const mockSites: Site[] = [
            { id: 'site-1', name: 'Test Site', country: 'ET', location: 'Addis', code: 'ET-1', type: 'Store' } as any
        ];

        expect(() => {
            triggerReceiptPrint(mockSale, mockSettings, mockSites, 'ETB');
        }).not.toThrow();

        expect(printSpy).toHaveBeenCalled();
        const html = printSpy.mock.calls[0][0];
        expect(html).toContain('Test Product');
        expect(html).toContain('ETB');

        printSpy.mockRestore();
    });

    it('handles empty items array gracefully without crashing', () => {
        const printSpy = vi.spyOn(printHelper, 'printHtmlContent').mockImplementation(async () => ({ success: true }));

        const mockSale = {
            id: 'test-sale-2',
            siteId: 'site-1',
            date: '2026-11-06T10:00:00.000Z',
            receiptNumber: 'REC-002',
            method: 'Card',
            status: 'Completed',
            total: 250,
            items: []
        } as unknown as SaleRecord;

        expect(() => {
            triggerReceiptPrint(mockSale, {}, [], 'KES');
        }).not.toThrow();

        expect(printSpy).toHaveBeenCalled();
        const html = printSpy.mock.calls[0][0];
        expect(html).toContain('No line items recorded');

        printSpy.mockRestore();
    });
});
