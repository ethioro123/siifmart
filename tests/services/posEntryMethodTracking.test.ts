// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import type { CartItem, Product } from '../../types';
import { usePOSCartActions } from '../../components/pos/hooks/usePOSCartActions';
import { barcodeResolution } from '../../utils/translations/barcodeResolution';
import { storePerformance } from '../../utils/translations/storePerformance';

const rpcMock = vi.hoisted(() => vi.fn());
vi.mock('../../lib/supabase', () => ({
    supabase: {
        rpc: rpcMock
    }
}));

import { salesService } from '../../services/sales.service';

const cookingOil: Product = {
    id: '11111111-1111-4111-8111-111111111111',
    siteId: 'site-1',
    name: 'Sunflower Cooking Oil 2L',
    sku: 'ET-OIL-001',
    barcode: '6291001234567',
    category: 'Grocery',
    price: 450,
    stock: 20,
    status: 'active',
    unit: 'UNIT',
    image: ''
};

describe('POS barcode scan vs manual product lookup tracking', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('tags scanned vs manual-lookup cart items and never inflates manual lookup to scanned', () => {
        const addNotification = vi.fn();
        const { result } = renderHook(() => {
            const [cart, setCart] = useState<CartItem[]>([]);
            const [weightPromptProduct, setWeightPromptProduct] = useState<Product | null>(null);
            const [miscItem, setMiscItem] = useState({ name: 'Misc', price: '50' });
            const [, setIsMiscOpen] = useState(false);
            const [, setDiscount] = useState(0);
            const [, setCode] = useState<string | null>(null);
            const [, setDetails] = useState<any>(null);
            const [, setInput] = useState('');
            const [, setErr] = useState('');
            const [, setRounding] = useState(true);

            const actions = usePOSCartActions({
                cart, setCart, weightPromptProduct, setWeightPromptProduct,
                miscItem, setMiscItem, setIsMiscItemModalOpen: setIsMiscOpen,
                activeSite: { id: 'site-1', name: 'Bole Store', code: 'ADD-STR-01', type: 'Store', status: 'Active', country: 'ET', address: '', manager: '' },
                addNotification, setCartDiscount: setDiscount, setAppliedDiscountCode: setCode,
                setAppliedDiscountCodeDetails: setDetails, setDiscountCodeInput: setInput,
                setDiscountCodeError: setErr, setIsRoundingEnabled: setRounding
            });

            return { cart, ...actions };
        });

        act(() => {
            result.current.addToCart(cookingOil, 'scanned');
        });
        expect(result.current.cart[0].entryMethod).toBe('scanned');

        // Adding another unit via manual lookup downgrades honest attribution to manual_lookup
        act(() => {
            result.current.addToCart(cookingOil, 'manual_lookup');
        });
        expect(result.current.cart[0].quantity).toBe(2);
        expect(result.current.cart[0].entryMethod).toBe('manual_lookup');
    });

    it('passes entry_method per line to create_pos_sale_atomic and maps it back', async () => {
        rpcMock.mockResolvedValueOnce({
            data: {
                id: 'sale-1',
                site_id: 'site-1',
                sale_date: '2026-12-25T06:55:00Z',
                subtotal: 500,
                tax: 0,
                total: 500,
                payment_method: 'Cash',
                status: 'Completed',
                items: [
                    { product_id: cookingOil.id, product_name: cookingOil.name, quantity: 1, price: 450, cost_price: 350, entry_method: 'scanned' },
                    { product_id: null, product_name: 'Carry Bag', quantity: 1, price: 50, cost_price: 0, entry_method: 'manual_lookup', is_misc: true }
                ]
            },
            error: null
        });

        const saved = await salesService.create(
            {
                id: 'sale-1',
                siteId: 'site-1',
                date: '2026-12-25T06:55:00Z',
                subtotal: 500,
                tax: 0,
                total: 500,
                method: 'Cash',
                status: 'Completed',
                items: []
            },
            [
                { ...cookingOil, quantity: 1, entryMethod: 'scanned' },
                { id: 'MISC-1', name: 'Carry Bag', price: 50, quantity: 1, isMisc: true, sku: 'MISC', entryMethod: 'scanned' }
            ]
        );

        expect(rpcMock).toHaveBeenCalledWith('create_pos_sale_atomic', expect.objectContaining({
            p_items: [
                { product_id: cookingOil.id, quantity: 1, entry_method: 'scanned' },
                { product_id: null, is_misc: true, product_name: 'Carry Bag', price: 50, quantity: 1, entry_method: 'manual_lookup' }
            ]
        }));
        expect(saved.items[0].entryMethod).toBe('scanned');
        expect(saved.items[1].entryMethod).toBe('manual_lookup');
    });

    it('provides synchronized en, am, and or translations for entry method and scan rate labels', () => {
        for (const key of ['entryScanned', 'entryManualLookup', 'entryMethodSummary', 'entryScanReminder'] as const) {
            expect(barcodeResolution[key].en).toBeTruthy();
            expect(barcodeResolution[key].am).toBeTruthy();
            expect(barcodeResolution[key].or).toBeTruthy();
        }
        for (const key of ['performanceScanRate', 'performanceScanBreakdown', 'performanceScanTip'] as const) {
            expect(storePerformance[key].en).toBeTruthy();
            expect(storePerformance[key].am).toBeTruthy();
            expect(storePerformance[key].or).toBeTruthy();
        }
    });
});
