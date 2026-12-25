import { useEffect } from 'react';
import { expensesService } from '../services/expenses.service';
import { getDateRangeBounds } from './financialsHelpers';
import { logger } from '../utils/logger';
import { ExpenseRecord } from '../types';
import { DateRangeOption } from './useDateFilter';

export interface ServerFinancialsData {
    total_revenue?: number;
    total_expenses?: number;
    total_refunds?: number;
    total_cogs?: number;
    total_inventory_value?: number;
    total_tax_collected?: number;
    total_purchasing_tax?: number;
    sales_count?: number;
    po_count?: number;
    override_count_period?: number;
    expense_breakdown?: Array<{ name: string; value: number }>;
    cashflow_data?: Array<{ name: string; income: number; expense: number }>;
    expense_status_counts?: {
        pending?: number;
        approved_or_paid?: number;
        voided?: number;
        rejected?: number;
    };
}

interface UseFinancialsDataFetchParams {
    activeTab: string;
    currentExpensesPage: number;
    expensesPerPage: number;
    dateRange: DateRangeOption;
    isCountryAdmin: boolean;
    activeSiteId?: string;
    activeCountry: string;
    setLocalExpenses: (expenses: ExpenseRecord[]) => void;
    setTotalExpensesCount: (count: number) => void;
    setExpensesLoading: (loading: boolean) => void;
    setServerFinancials: (data: ServerFinancialsData | null) => void;
}

export function useFinancialsDataFetch({
    activeTab,
    currentExpensesPage,
    expensesPerPage,
    dateRange,
    isCountryAdmin,
    activeSiteId,
    activeCountry,
    setLocalExpenses,
    setTotalExpensesCount,
    setExpensesLoading,
    setServerFinancials
}: UseFinancialsDataFetchParams) {
    // 1. Fetch Paginated Expenses (Country & Site Scoped) with cancellation guard
    useEffect(() => {
        if (activeTab !== 'expenses') return;
        let cancelled = false;

        const fetchExpenses = async () => {
            setExpensesLoading(true);
            try {
                const offset = (currentExpensesPage - 1) * expensesPerPage;
                const { startDate, endDate } = getDateRangeBounds(dateRange);
                const querySiteId = isCountryAdmin ? undefined : activeSiteId;

                const { data, count } = await expensesService.getAll(querySiteId, expensesPerPage, offset, {
                    startDate,
                    endDate,
                    countryCode: activeCountry
                });

                if (cancelled) return;
                setLocalExpenses(data);
                setTotalExpensesCount(count);
            } catch (error) {
                if (cancelled) return;
                logger.error('useFinancialsDataFetch', 'Failed to fetch expenses', error as Error);
            } finally {
                if (!cancelled) setExpensesLoading(false);
            }
        };
        fetchExpenses();

        return () => {
            cancelled = true;
        };
    }, [activeTab, currentExpensesPage, activeSiteId, isCountryAdmin, dateRange, activeCountry, expensesPerPage, setLocalExpenses, setTotalExpensesCount, setExpensesLoading]);

    // 2. Fetch Server Financial Metrics with Country Isolation and cancellation guard
    useEffect(() => {
        if (!['overview', 'expenses', 'budget', 'tax', 'workbenches'].includes(activeTab)) return;
        let cancelled = false;

        const fetchFinancials = async () => {
            try {
                const { startDate, endDate } = getDateRangeBounds(dateRange);
                const querySiteId = isCountryAdmin ? undefined : activeSiteId;
                const data = await expensesService.getFinancialMetrics(
                    querySiteId,
                    startDate ? `${startDate}T00:00:00.000Z` : undefined,
                    endDate ? `${endDate}T23:59:59.999Z` : undefined,
                    activeCountry
                );
                if (cancelled) return;
                setServerFinancials(data as ServerFinancialsData | null);
            } catch (err) {
                if (cancelled) return;
                logger.error('useFinancialsDataFetch', 'Error fetching financial metrics:', err);
            }
        };
        fetchFinancials();

        return () => {
            cancelled = true;
        };
    }, [activeTab, dateRange, activeSiteId, isCountryAdmin, activeCountry, setServerFinancials]);
}
