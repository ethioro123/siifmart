import type { JobItem, Product } from '../types';

function barcodeAliases(value: unknown): string[] {
    if (Array.isArray(value)) return value.filter((code): code is string => typeof code === 'string');
    if (typeof value !== 'string') return [];
    const text = value.trim();
    if (text.startsWith('[') && text.endsWith(']')) {
        try { return barcodeAliases(JSON.parse(text)); } catch { /* Legacy delimited aliases. */ }
    }
    if (text.startsWith('{') && text.endsWith('}') || text.startsWith('[') && text.endsWith(']')) {
        return text.slice(1, -1).split(',').map(code => code.trim().replace(/^"|"$/g, ''));
    }
    return text ? [text] : [];
}

export function matchesPutawayBarcode(value: string, line: JobItem, product?: Product): boolean {
    const scan = value.trim().toUpperCase();
    return Boolean(scan) && [line.sku, line.barcode, ...barcodeAliases(line.barcodes), product?.barcode, ...barcodeAliases(product?.barcodes)]
        .some(code => code?.trim().toUpperCase() === scan);
}
