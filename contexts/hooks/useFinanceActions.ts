import { payrollRunsService } from '../../services/payroll-runs.service';
import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ExpenseRecord, Employee, Product, Supplier, SystemLog } from '../../types';
import { inventoryRequestsService, suppliersService } from '../../services/supabase.service';
import { logger } from '../../utils/logger';

interface UseFinanceActionsDeps {
    activeSiteId: string;
    activeSite: any;
    products: Product[];
    allProducts: Product[];
    employees: Employee[];
    setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
    setExpenses: React.Dispatch<React.SetStateAction<ExpenseRecord[]>>;
    setSuppliers: React.Dispatch<React.SetStateAction<Supplier[]>>;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
    logSystemEvent: (action: string, details: string, user: string, module: SystemLog['module']) => void;
    queries: any;
}

export function useFinanceActions(deps: UseFinanceActionsDeps) {
    const {
        activeSiteId, activeSite, products, allProducts, employees,
        setExpenses, setSuppliers, addNotification, logSystemEvent
    } = deps;
    const queryClient = useQueryClient();

    const addSupplier = useCallback(async (supplier: Supplier) => {
        try {
            const newSupplier = await suppliersService.create({
                ...supplier,
                countryCode: supplier.countryCode || activeSite?.country
            });
            setSuppliers(prev => [newSupplier, ...prev]);

            queryClient.setQueryData(['suppliers'], (old: Supplier[] | undefined) =>
                old ? [newSupplier, ...old] : [newSupplier]
            );

            addNotification('success', `Supplier ${supplier.name} added`);
            logSystemEvent('Add Supplier', `Added supplier ${supplier.name}`, 'System', 'Inventory');
        } catch (error) {
            logger.error('useFinanceActions', 'Failed to add supplier:', error);
            addNotification('alert', 'Failed to add supplier');
        }
    }, [activeSite, addNotification, logSystemEvent, queryClient]);

    const adjustStock = useCallback(async (productId: string, qty: number, type: 'IN' | 'OUT', reason: string, user: string) => {
        const product = products.find(item => item.id === productId) ?? allProducts.find(item => item.id === productId);
        const siteId = product?.siteId || product?.site_id;
        if (!product || !siteId) throw new Error('Stock adjustment product was not found');
        if (!Number.isFinite(qty) || qty <= 0 || reason.trim().length < 3) {
            throw new Error('Stock adjustment requires a positive quantity and a reason');
        }

        await inventoryRequestsService.create({
            productId,
            productName: product.name,
            productSku: product.sku,
            siteId,
            changeType: 'stock_adjustment',
            requestedBy: user,
            requestedAt: new Date().toISOString(),
            status: 'pending',
            adjustmentType: type,
            adjustmentQty: qty,
            adjustmentReason: reason
        });
        await queryClient.invalidateQueries({ queryKey: ['inventory_requests'] });
    }, [products, allProducts, queryClient]);

    const addExpense = useCallback(async (expense: ExpenseRecord) => {
        try {
            setExpenses(prev => [expense, ...prev]);
            // In-memory state is not confirmation of a saved financial record.
        } catch (error) {
            logger.error('useFinanceActions', 'Failed to add expense:', error);
            addNotification('alert', 'Failed to add expense');
        }
    }, [addNotification]);

    const deleteExpense = useCallback(async (id: string) => {
        try {
            setExpenses(prev => prev.filter(e => e.id !== id));
        } catch (error) {
            logger.error('useFinanceActions', 'Failed to delete expense:', error);
            addNotification('alert', 'Failed to delete expense');
        }
    }, [addNotification]);

    const processPayroll = useCallback(async (siteId: string, _user: string) => {
        if (!activeSite?.country || siteId !== activeSiteId) throw new Error('Select the payroll workplace');
        const period = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date());
        const run = await payrollRunsService.getLatestRun(siteId, activeSite.country, period);
        if (!run) throw new Error('No approved payroll run exists for this workplace and month');
        await payrollRunsService.prepare(run.id);
        await queryClient.invalidateQueries({ queryKey: ['expenses', siteId] });
    }, [activeSite?.country, activeSiteId, queryClient]);

    return { addSupplier, adjustStock, addExpense, deleteExpense, processPayroll };
}
