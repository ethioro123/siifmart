// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { POSCartPanel } from '../../components/pos/POSCartPanel';
import { pos } from '../../utils/translations/pos';

const { takePayment, showCart } = vi.hoisted(() => ({ takePayment: vi.fn(), showCart: vi.fn() }));
vi.mock('../../components/pos/POSContext', () => ({ usePOS: () => ({
    showCart: false, setShowCart: showCart, cart: [{ id: 'coffee', name: 'Coffee', quantity: 1, price: 45, unit: 'UNIT' }],
    total: 45, subtotal: 45, rawTotal: 45, tax: 0, cartDiscount: 0, roundingAdjustment: 0,
    taxBreakdown: [], staleCartPriceChanges: [], handleInitiatePayment: takePayment,
}) }));
vi.mock('../../contexts/DataContext', () => ({ useData: () => ({ heldOrders: [] }) }));
vi.mock('../../contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => {
    const label = pos[key.replace('pos.', '')];
    return typeof label === 'object' && typeof label.en === 'string' ? label.en : key;
} }) }));
vi.mock('../../components/pos/modals/CashDropModal', () => ({ CashDropModal: () => null }));
vi.mock('../../components/pos/modals/NoSaleKickModal', () => ({ NoSaleKickModal: () => null }));
vi.mock('../../components/pos/modals/VoidAuthorizationModal', () => ({ VoidAuthorizationModal: () => null }));
vi.mock('../../utils/native', () => ({ native: { haptic: vi.fn() } }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('keeps checkout first in the action order and opens the mobile cart before taking payment', () => {
    render(<POSCartPanel />);
    const payment = screen.getByRole('button', { name: /take payment/iu });
    const hold = screen.getByRole('button', { name: /^hold$/iu });
    expect(payment.compareDocumentPosition(hold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /review cart/iu }));
    expect(showCart).toHaveBeenCalledWith(true);
    expect(takePayment).not.toHaveBeenCalled();
    fireEvent.click(payment);
    expect(takePayment).toHaveBeenCalledOnce();
});
