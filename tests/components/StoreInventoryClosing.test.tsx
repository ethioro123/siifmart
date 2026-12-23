// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreInventoryClosing } from '../../components/fulfillment/count/StoreInventoryClosing';
import { closingReport, type ClosingReport } from '../../types/store-inventory-closing';
import { storeClosing } from '../../utils/translations/warehouse/storeClosing';

const { read, mutate } = vi.hoisted(() => ({ read: vi.fn(), mutate: vi.fn() }));
vi.mock('../../hooks/useStoreInventoryClosing', () => ({
    useStoreInventoryClosing: (...args: unknown[]) => ({ closing: { data: read(...args) }, command: { mutateAsync: mutate } }),
}));
vi.mock('../../contexts/LanguageContext', async () => {
    const { count } = await import('../../utils/translations/warehouse/count');
    return { useLanguage: () => ({ language: 'en', t: (key: string, params?: Record<string, string>) => {
        const label = key.replace('warehouse.', '');
        const entry = storeClosing[label];
        let text = (typeof entry === 'object' && typeof entry.en === 'string' ? entry.en : count[label]?.en) || label;
        Object.entries(params ?? {}).forEach(([name, value]) => { text = text.replace(`{${name}}`, String(value)); });
        return text;
    } }) };
});

const id = '00000000-0000-4000-8000-000000000001';
const itemId = '00000000-0000-4000-8000-000000000002';
const base = { canManage: true, id, startedAt: '2026-12-24T20:00:00+03:00', hasMore: true };
const product = { id: itemId, name: 'Cooking oil', sku: 'ET-OIL' };
const show = (report: ClosingReport) => {
    read.mockReturnValue(closingReport.parse(report));
    return render(<StoreInventoryClosing siteId="store-et" country="ET" viewerId="counter" />);
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Store inventory closing', () => {
    it('keeps financial and stock quantities out of the blind count and records a physical zero', async () => {
        mutate.mockResolvedValue('saved');
        show({ ...base, status: 'counting', remaining: 1, items: [
            { ...product, sold: null, expected: null, counted: null, shortage: null, countState: 'first' },
        ] });
        expect(screen.queryByRole('table')).toBeNull();
        expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Finalize closing report' }).disabled).toBe(true);
        fireEvent.change(screen.getByRole('spinbutton', { name: 'Physical quantity for ET-OIL' }), { target: { value: '0' } });
        fireEvent.click(screen.getByRole('button', { name: 'Record' }));
        await waitFor(() => expect(mutate).toHaveBeenCalledWith({ action: 'count', closingId: id, itemId, quantity: 0 }));
    });

    it('shows finalized stock and shortage figures and sends a server-side shortage filter', () => {
        show({ ...base, status: 'completed', remaining: 0, items: [
            { ...product, sold: 8, expected: 22, counted: 20, shortage: 2, countState: 'none' },
        ] });
        expect(screen.getAllByRole('cell').map((cell) => cell.lastChild?.textContent)).toEqual(['8', '22', '20', '2']);
        expect(screen.getAllByRole('columnheader').map((heading) => heading.textContent)).toEqual([
            'Product', 'Sold', 'Expected', 'Counted', 'Unexplained shortage',
        ]);
        fireEvent.click(screen.getByRole('checkbox', { name: 'Show shortages only' }));
        expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ siteId: 'store-et', country: 'ET' }), 'counter', 0, true);
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ siteId: 'store-et', country: 'ET' }), 'counter', 1, true);
    });
});
