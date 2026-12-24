// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReturnModal } from '../../../components/pos/modals/ReturnModal';

const mockUsePOS = vi.fn();
const mockUseLanguage = vi.fn();
vi.mock('../../../components/pos/POSContext', () => ({
    usePOS: () => mockUsePOS()
}));

vi.mock('../../../contexts/LanguageContext', () => ({
    useLanguage: () => mockUseLanguage()
}));

describe('POS return approval', () => {
    it('submits a cash return for independent review', () => {
        const handleProcessReturn = vi.fn();
        const updateReturnConfig = vi.fn();
        const handleSearchForReturn = vi.fn();

        mockUsePOS.mockReturnValue({
            isReturnModalOpen: true,
            setIsReturnModalOpen: vi.fn(),
            foundSaleForReturn: {
                id: 'SALE-001',
                receiptNumber: 'TX-9001',
                date: '2026-10-28',
                items: [
                    { id: 'PROD-1', name: 'Cooking Oil 5L', price: 1200, quantity: 2 }
                ]
            },
            setFoundSaleForReturn: vi.fn(),
            returnSearchId: 'TX-9001',
            setReturnSearchId: vi.fn(),
            handleSearchForReturn,
            returnConfig: { 'PROD-1': { qty: 1, condition: 'Resalable', reason: 'Customer Changed Mind' } },
            updateReturnConfig,
            handleProcessReturn,
            isProcessing: false
        });

        mockUseLanguage.mockReturnValue({
            t: (k: string) => k,
            isKenya: false
        });

        render(<ReturnModal />);
        fireEvent.click(screen.getByRole('button', { name: 'pos.cash' }));
        expect(screen.getByText('pos.cashReturnReview')).toBeDefined();
        fireEvent.click(screen.getByRole('button', { name: 'pos.requestReturnApproval' }));
        expect(handleProcessReturn).toHaveBeenCalledExactlyOnceWith('CASH', '');
    });
});
