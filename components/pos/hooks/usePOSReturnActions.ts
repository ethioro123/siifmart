import {useLanguage} from '../../../contexts/LanguageContext';
import React from 'react';
import { SaleRecord, ReturnItem, ReturnCondition, ReturnReason, RefundTenderMethod, ReturnSubmissionOptions, User, Site } from '../../../types';
import { CURRENCY_SYMBOL } from '../../../constants';

interface UsePOSReturnActionsProps {
    returnSearchId: string;
    setReturnSearchId: React.Dispatch<React.SetStateAction<string>>;
    foundSaleForReturn: SaleRecord | null;
    setFoundSaleForReturn: React.Dispatch<React.SetStateAction<SaleRecord | null>>;
    returnConfig: Record<string, { qty: number, condition: ReturnCondition, reason: ReturnReason }>;
    setReturnConfig: React.Dispatch<React.SetStateAction<Record<string, { qty: number, condition: ReturnCondition, reason: ReturnReason }>>>;
    setIsReturnModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setIsProcessing: React.Dispatch<React.SetStateAction<boolean>>;
    sales: SaleRecord[];
    user: User | null;
    processReturn: any;
    addNotification: (type: 'alert' | 'success' | 'info', message: string, userId?: string, isGlobal?: boolean) => void;
    activeSite?: Site | undefined;
}

export const usePOSReturnActions = ({
    returnSearchId,
    setReturnSearchId,
    foundSaleForReturn,
    setFoundSaleForReturn,
    returnConfig,
    setReturnConfig,
    setIsReturnModalOpen,
    setIsProcessing,
    sales,
    user,
    processReturn,
    addNotification,
    activeSite
}: UsePOSReturnActionsProps) => {

    const {t}=useLanguage();const returnLock=React.useRef(false);
    const handleSearchForReturn = React.useCallback(() => {
        const query = returnSearchId.trim().toLowerCase();
        if (!query) {
            setFoundSaleForReturn(null);
            return;
        }
        const sale = sales.find(s => {
            const sId = (s.id || '').toLowerCase();
            const rNum = (s.receiptNumber || '').toLowerCase();
            return sId === query || rNum === query || `tx-${sId}` === query || sId.replace(/[^a-z0-9]/g, '') === query.replace(/[^a-z0-9]/g, '');
        });
        if (sale) {
            // Zero-Trust & National Sovereignty: Verify store boundary
            const saleSiteId = sale.siteId || (sale as any).site_id;
            if (activeSite?.id && saleSiteId && saleSiteId !== activeSite.id) {
                setFoundSaleForReturn(null);
                addNotification('alert', 'Zero-Trust Notice: This receipt belongs to a different store. Cross-store returns require Central HQ Manager transfer.');
                return;
            }

            setFoundSaleForReturn(sale);
            const initialConfig: Record<string, any> = {};
            sale.items.forEach(item => {
                initialConfig[item.id] = { qty: 0, condition: 'Resalable', reason: 'Customer Changed Mind' };
            });
            setReturnConfig(initialConfig);
        } else {
            setFoundSaleForReturn(null);
            addNotification('alert', 'Transaction not found.');
        }
    }, [sales, returnSearchId, activeSite, setFoundSaleForReturn, setReturnConfig, addNotification,t]);

    const updateReturnConfig = React.useCallback((itemId: string, field: string, value: any) => {
        setReturnConfig(prev => ({
            ...prev,
            [itemId]: { ...prev[itemId], [field]: value }
        }));
    }, [setReturnConfig]);

    const handleProcessReturn = React.useCallback(async (refundMethod: string = 'STORE_CREDIT', customerPhone: string = '', hqOtp?: string) => {
        if (!foundSaleForReturn||returnLock.current) return;
        returnLock.current=true;
        try{
        setIsProcessing(true);
        const returnItems: ReturnItem[] = [];
        let refundTotal = 0;
        foundSaleForReturn.items.forEach(item => {
            const config = returnConfig[item.id];
            if (config && config.qty > 0) {
                // Safeguard: Ensure return quantity never exceeds purchased quantity (up to 3 decimals for weighted items)
                const safeQty = Math.round(Math.min(config.qty, item.quantity) * 1000) / 1000;
                const refundAmount = Math.round(item.price * safeQty * 100) / 100;
                refundTotal += refundAmount;
                returnItems.push({
                    productId: item.id,
                    quantity: safeQty,
                    reason: config.reason,
                    condition: config.condition,
                    action: config.condition === 'Resalable' ? 'Restock' : 'Discard',
                    refundAmount
                });
            }
        });
        refundTotal = Math.round(refundTotal * 100) / 100;
        if (returnItems.length > 0) {
            const trimmedOtp = hqOtp?.trim() || '';
            const options: ReturnSubmissionOptions = {
                refundMethod: refundMethod as RefundTenderMethod,
                customerPhone: customerPhone?.trim() || undefined,
                hqOtpVerified: refundMethod === 'CASH' && trimmedOtp.length === 6,
                supervisorVerified: refundMethod !== 'CASH' && trimmedOtp.length >= 4
            };
            await processReturn(foundSaleForReturn.id, returnItems, refundTotal, user?.name || 'System', options);
            addNotification('success',t('warehouse.returnPendingSaved'));
        }
        setIsProcessing(false);
        setIsReturnModalOpen(false);
        setFoundSaleForReturn(null);
        setReturnSearchId('');
        setReturnConfig({});
        }catch{addNotification('alert',t('warehouse.returnSubmitFailed'));}finally{returnLock.current=false;setIsProcessing(false);}
    }, [foundSaleForReturn, returnConfig, processReturn, user, setIsProcessing, setIsReturnModalOpen, setFoundSaleForReturn, setReturnSearchId, setReturnConfig, addNotification,t]);

    return {
        handleSearchForReturn,
        updateReturnConfig,
        handleProcessReturn
    };
};
