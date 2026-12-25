import { payrollRunsService } from '../services/payroll-runs.service';
import { getPayrollReviewExport } from '../services/payroll-review-export.service';
import { downloadPayrollReview } from '../utils/payrollReviewExport';
import { useState, useMemo, useEffect } from 'react';
import { ExpenseRecord, Employee } from '../types';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { DateRangeOption } from '../hooks/useDateFilter';
import { logger } from '../utils/logger';
import { getCountryProfile, Country } from '../utils/localization';
import { isAdminSite } from '../utils/countryAdmin';
import {
   getCountryTaxConfig,
   getQuarterInfo,
   getDateRangeLabels,
   isWithinRange,
   calculateEmployeeBonus,
   calculateApAging,
   computeWeeklyCashflow,
   isRecognizedExpense
} from './financialsHelpers';
import {
   exportPnLReportJson,
   exportTaxDeclarationFile,
   generateQuarterlyPdf
} from './financialsExportHelpers';
import { useFinancialPayrollState } from './useFinancialPayrollState';
import { useFinancialsDataFetch, type ServerFinancialsData } from './useFinancialsDataFetch';
import { useExpenseActions } from './useExpenseActions';

const EXPENSES_PER_PAGE = 20;

export function useFinancialsState(initialTab: 'overview' | 'payroll' | 'margin' = 'overview') {
   const { user, theme } = useStore();
   const accentColor = 'var(--theme-accent)';
   const {
      employees,
      sales,
      allSales,
      expenses,
      allProducts,
      allOrders,
      addExpense,
      processPayroll,
      activeSite,
      effectiveCountry,
      addNotification,
      settings,
      sites,
      getStorePoints
   } = useData();

   const activeCountry: Country = (effectiveCountry || settings?.country || 'ET') as Country;
   const countryProfile = useMemo(() => getCountryProfile(activeCountry), [activeCountry]);
   const currencySymbol = countryProfile.currencySymbol || 'ETB';
   const isCountryAdmin = useMemo(() => isAdminSite(activeSite), [activeSite]);

   const [activeTab, setActiveTab] = useState<any>(initialTab);
   const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
   const [isSubmitting, setIsSubmitting] = useState(false);

   // Legacy compatibility modal hooks
   const [isDeleteExpenseModalOpen, setIsDeleteExpenseModalOpen] = useState(false);
   const [expenseToDelete, setExpenseToDelete] = useState<string | null>(null);
   const [deleteInput, setDeleteInput] = useState('');

   const [isPayrollModalOpen, setIsPayrollModalOpen] = useState(false);

   // Sovereign Country Tax Configuration
   const countryPartition = settings?.countryConfigs?.[activeCountry];
   const effectiveSettingsTaxRate = countryPartition?.taxRate ?? (
      activeCountry === (settings?.country || 'ET') ? settings?.taxRate : undefined
   );
   const taxOnSelling = countryPartition?.taxOnSelling ?? (
      activeCountry === (settings?.country || 'ET') ? settings?.taxOnSelling : undefined
   ) ?? false;
   const taxOnPurchasing = countryPartition?.taxOnPurchasing ?? (
      activeCountry === (settings?.country || 'ET') ? settings?.taxOnPurchasing : undefined
   ) ?? false;

   const currentTaxConfig = useMemo(() => {
      return getCountryTaxConfig(activeCountry, effectiveSettingsTaxRate);
   }, [activeCountry, effectiveSettingsTaxRate]);

   const [newExpData, setNewExpData] = useState<Partial<ExpenseRecord>>({
      category: 'Other',
      status: 'Pending',
      date: new Date().toISOString().split('T')[0]
   });

   const [dateRange, setDateRange] = useState<DateRangeOption>('This Quarter');

   const [localExpenses, setLocalExpenses] = useState<ExpenseRecord[]>([]);
   const [expensesLoading, setExpensesLoading] = useState(false);
   const [totalExpensesCount, setTotalExpensesCount] = useState(0);
   const [currentExpensesPage, setCurrentExpensesPage] = useState(1);

   const [serverFinancials, setServerFinancials] = useState<ServerFinancialsData | null>(null);

   // Reset pagination and clear stale server metrics on country/date-range switches
   useEffect(() => {
      setCurrentExpensesPage(1);
      setServerFinancials(null);
   }, [activeCountry, dateRange]);

   const countrySiteIds = useMemo(() => new Set(
      (sites || [])
         .filter(s => String(s.country || '').toUpperCase() === activeCountry)
         .map(s => s.id)
   ), [sites, activeCountry]);

   // Country & site scoped active employees (exclude Terminated staff)
   const scopedActiveEmployees = useMemo(() => {
      return (employees || []).filter(emp => {
         if ((emp.status || 'Active') === 'Terminated') return false;
         const empSiteId = emp.siteId || (emp as Employee & { site_id?: string }).site_id;
         if (isCountryAdmin) return Boolean(empSiteId) && countrySiteIds.has(empSiteId as string);
         return empSiteId === activeSite?.id;
      });
   }, [employees, countrySiteIds, isCountryAdmin, activeSite?.id]);

   // Payroll Sub-State Hook
   const payroll = useFinancialPayrollState(scopedActiveEmployees);

   // Data fetching effects extracted to sub-hook
   useFinancialsDataFetch({
      activeTab,
      currentExpensesPage,
      expensesPerPage: EXPENSES_PER_PAGE,
      dateRange,
      isCountryAdmin,
      activeSiteId: activeSite?.id,
      activeCountry,
      setLocalExpenses,
      setTotalExpensesCount,
      setExpensesLoading,
      setServerFinancials
   });

   const localGetDateRangeLabels = () => getDateRangeLabels(dateRange);
   const localIsWithinRange = (dateString: string) => isWithinRange(dateString, dateRange);

   const getQuarterProgress = () => {
      const now = new Date();
      const { start, end } = getQuarterInfo(now);
      const totalDays = (end.getTime() - start.getTime()) / (1000 * 3600 * 24);
      const daysPassed = (now.getTime() - start.getTime()) / (1000 * 3600 * 24);
      return Math.min(100, Math.max(0, (daysPassed / totalDays) * 100));
   };

   // Resolve active datasets with strict multi-country isolation
   const targetSales = useMemo(() => {
      const baseSales = isCountryAdmin ? (allSales || []) : (sales || []);
      return baseSales.filter(s => {
         const sSiteId = s.siteId || s.site_id;
         if (!isCountryAdmin) return sSiteId === activeSite?.id;
         const sCountry = (s.countryCode || s.country_code || '').toUpperCase();
         return sCountry === activeCountry || Boolean(sSiteId && countrySiteIds.has(sSiteId));
      });
   }, [isCountryAdmin, allSales, sales, activeSite?.id, activeCountry, countrySiteIds]);

   const targetExpenses = useMemo(() => {
      return (expenses || []).filter(e => {
         const eSiteId = e.siteId || (e as ExpenseRecord & { site_id?: string }).site_id;
         if (!isCountryAdmin) return eSiteId === activeSite?.id;
         const eCountry = String(e.countryCode || (e as ExpenseRecord & { country_code?: string }).country_code || '').toUpperCase();
         return eCountry === activeCountry || Boolean(eSiteId && countrySiteIds.has(eSiteId));
      });
   }, [isCountryAdmin, expenses, activeSite?.id, activeCountry, countrySiteIds]);

   const filteredExpenses = useMemo(() => {
      return targetExpenses.filter(e => localIsWithinRange(e.date));
   }, [targetExpenses, dateRange]);

   const approvedFilteredExpenses = useMemo(() => {
      return filteredExpenses.filter(isRecognizedExpense);
   }, [filteredExpenses]);

   const filteredSales = useMemo(() => {
      return targetSales.filter(s => localIsWithinRange(s.created_at || s.date || new Date().toISOString()));
   }, [targetSales, dateRange]);

   // Expense Breakdown (Strictly Approved & Paid OpEx)
   const expenseBreakdownData = useMemo(() => {
      if (serverFinancials?.expense_breakdown && serverFinancials.expense_breakdown.length > 0) {
         return serverFinancials.expense_breakdown.map((item: any, _: number, arr: any[]) => {
            const total = arr.reduce((s, i) => s + i.value, 0);
            return {
               name: item.name,
               value: total > 0 ? parseFloat(((item.value / total) * 100).toFixed(1)) : 0
            };
         });
      }
      const expensesByCategory = approvedFilteredExpenses.reduce((acc: Record<string, number>, exp: any) => {
         const cat = exp.category || 'Other';
         acc[cat] = (acc[cat] || 0) + (Number(exp.amount) || 0);
         return acc;
      }, {} as Record<string, number>);

      const totalRecordedExpenses = Object.values(expensesByCategory).reduce<number>((sum, val) => sum + val, 0);
      return Object.entries(expensesByCategory).map(([name, value]) => ({
         name,
         value: totalRecordedExpenses > 0 ? parseFloat(((value / totalRecordedExpenses) * 100).toFixed(1)) : 0
      }));
   }, [approvedFilteredExpenses, serverFinancials]);

   // Cashflow Trend
   const cashflowData = useMemo(() => {
      if (serverFinancials?.cashflow_data && serverFinancials.cashflow_data.length > 0) {
         return serverFinancials.cashflow_data.map((d: any) => {
            const inc = Number(d.income) || 0;
            const exp = Number(d.expense) || 0;
            return {
               name: new Date(d.name).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
               income: inc,
               expense: exp,
               revenue: inc,
               expenses: exp
            };
         });
      }
      return computeWeeklyCashflow(filteredSales, approvedFilteredExpenses);
   }, [filteredSales, approvedFilteredExpenses, serverFinancials]);

   // Bonus and Salary Calculations
   const localCalculateEmployeeBonus = (emp: Employee) => calculateEmployeeBonus(emp, sites, getStorePoints, settings);

   const totalRevenue = useMemo(() => {
      if (serverFinancials?.total_revenue !== undefined) return serverFinancials.total_revenue;
      const excluded = new Set(['Refunded', 'Cancelled', 'Void']);
      return filteredSales
         .filter(s => !excluded.has(s.status))
         .reduce((sum, s) => sum + (s.total || (s as { total_amount?: number }).total_amount || 0), 0);
   }, [filteredSales, serverFinancials]);

   const totalSalaries = useMemo(() => {
      return scopedActiveEmployees.reduce((sum, emp) => sum + (Number(emp.salary) || 0), 0);
   }, [scopedActiveEmployees]);

   const totalOpEx = useMemo(() => {
      if (serverFinancials?.total_expenses !== undefined) return Number(serverFinancials.total_expenses);
      return approvedFilteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
   }, [approvedFilteredExpenses, serverFinancials]);

   const totalBonuses = useMemo(() => {
      return scopedActiveEmployees.reduce((sum, emp) => sum + localCalculateEmployeeBonus(emp), 0);
   }, [scopedActiveEmployees, localCalculateEmployeeBonus]);

   const totalInventoryValue = useMemo(() => {
      if (serverFinancials?.total_inventory_value !== undefined) {
         return Number(serverFinancials.total_inventory_value);
      }
      return (allProducts || [])
         .filter((p) => (p.status || 'active').toLowerCase() !== 'archived')
         .reduce((sum, p) => {
            const pRec = p as typeof p & { inventory?: Record<string, number>; cost_price?: number };
            const pSiteId = p.siteId || p.site_id;
            let qty = 0;
            if (isCountryAdmin) {
               if (pRec.inventory && Object.keys(pRec.inventory).length > 0) {
                  qty = Object.entries(pRec.inventory).reduce((a, [k, v]) => countrySiteIds.has(k) ? a + (Number(v) || 0) : a, 0);
               } else if (pSiteId && countrySiteIds.has(pSiteId)) {
                  qty = p.stock || 0;
               }
            } else {
               qty = pRec.inventory?.[activeSite?.id || ''] ?? (pSiteId === activeSite?.id ? (p.stock || 0) : 0);
            }
            return sum + (Math.max(0, Number(qty) || 0) * (Number(pRec.cost_price ?? p.costPrice) || 0));
         }, 0);
   }, [allProducts, isCountryAdmin, activeSite?.id, countrySiteIds, serverFinancials]);

   const totalExpenses = totalOpEx + totalSalaries + totalBonuses;
   const totalRefunds = Number(serverFinancials?.total_refunds ?? 0);
   const totalCOGS = Number(serverFinancials?.total_cogs ?? 0);
   const netRevenue = Math.max(0, totalRevenue - totalRefunds);
   const grossProfit = netRevenue - totalCOGS;

   const expenseStatusCounts = useMemo(() => {
      if (serverFinancials?.expense_status_counts) {
         const counts = serverFinancials.expense_status_counts;
         return {
            pending: Number(counts.pending ?? 0),
            approved_or_paid: Number(counts.approved_or_paid ?? 0),
            voided: Number(counts.voided ?? 0),
            rejected: Number(counts.rejected ?? 0),
         };
      }
      let pending = 0;
      let approved_or_paid = 0;
      let voided = 0;
      let rejected = 0;
      for (const e of targetExpenses) {
         if (e.status === 'Pending') pending++;
         else if (e.status === 'Approved' || e.status === 'Paid') approved_or_paid++;
         else if (e.status === 'Voided') voided++;
         else if (e.status === 'Rejected') rejected++;
      }
      return { pending, approved_or_paid, voided, rejected };
   }, [serverFinancials, targetExpenses]);

   const salesCount = Number(serverFinancials?.sales_count ?? filteredSales.length);
   const poCount = Number(serverFinancials?.po_count ?? 0);
   const overrideCountPeriod = Number(serverFinancials?.override_count_period ?? 0);

   // Sovereign Tax Compliance Engine
   const estimatedTaxLiability = useMemo(() => {
      if (!taxOnSelling) return 0;
      if (serverFinancials?.total_tax_collected !== undefined) {
         return Math.round(Number(serverFinancials.total_tax_collected) * 100) / 100;
      }
      const rate = (currentTaxConfig.rate ?? 0) / 100;
      return Math.round(netRevenue * rate * 100) / 100;
   }, [taxOnSelling, netRevenue, currentTaxConfig.rate, serverFinancials]);

   const inputTaxCredit = useMemo(() => {
      if (!taxOnPurchasing) return 0;
      const rate = (currentTaxConfig.rate ?? 0) / 100;
      const poTax = Number(serverFinancials?.total_purchasing_tax ?? 0);
      const opExTax = rate > 0 ? totalOpEx * (rate / (1 + rate)) : 0;
      return Math.round((poTax + opExTax) * 100) / 100;
   }, [taxOnPurchasing, totalOpEx, currentTaxConfig.rate, serverFinancials]);

   const netTaxPayable = Math.max(0, Math.round((estimatedTaxLiability - inputTaxCredit) * 100) / 100);
   const netProfit = grossProfit - totalExpenses - netTaxPayable;
   const profitMargin = netRevenue > 0 ? (netProfit / netRevenue) * 100 : 0;

   // Accounts Payable Aging & Forecasting (strictly scoped to active country)
   const scopedOrders = useMemo(() => {
      return (allOrders || []).filter(o => {
         const oSiteId = o.siteId || o.site_id;
         const oCountry = String((o as typeof o & { countryCode?: string; country_code?: string }).countryCode || (o as typeof o & { country_code?: string }).country_code || '').toUpperCase();
         return oCountry === activeCountry || Boolean(oSiteId && countrySiteIds.has(oSiteId));
      });
   }, [allOrders, activeCountry, countrySiteIds]);
   const apAging = useMemo(() => calculateApAging(scopedOrders), [scopedOrders]);

   // Convert weekly cashflow points to monthly run-rate (52 / 12 ≈ 4.3333 weeks per month)
   const forecastData = useMemo(() => {
      const historicalPoints = cashflowData.slice(-6);
      const avgWeeklyRevenue = historicalPoints.length > 0
         ? historicalPoints.reduce((acc: number, p: any) => acc + (Number(p.revenue ?? p.income) || 0), 0) / historicalPoints.length
         : 0;
      const avgMonthlyRevenue = avgWeeklyRevenue * (52 / 12);

      const growthRate = 1.05;
      return [
         { name: 'Month +1', projectedRevenue: Math.round(avgMonthlyRevenue * Math.pow(growthRate, 1)), confidenceLow: Math.round(avgMonthlyRevenue * 0.95), confidenceHigh: Math.round(avgMonthlyRevenue * 1.1) },
         { name: 'Month +2', projectedRevenue: Math.round(avgMonthlyRevenue * Math.pow(growthRate, 2)), confidenceLow: Math.round(avgMonthlyRevenue * 0.92), confidenceHigh: Math.round(avgMonthlyRevenue * 1.15) },
         { name: 'Month +3', projectedRevenue: Math.round(avgMonthlyRevenue * Math.pow(growthRate, 3)), confidenceLow: Math.round(avgMonthlyRevenue * 0.88), confidenceHigh: Math.round(avgMonthlyRevenue * 1.22) }
      ];
   }, [cashflowData]);

   const COLORS = [
      accentColor,
      'var(--theme-status-info)',
      'var(--theme-status-warning)',
      'var(--theme-status-danger)',
      'var(--theme-status-success)',
      'var(--theme-text-muted)'
   ];

   const expenseActions = useExpenseActions({
      user,
      activeSiteId: activeSite?.id,
      activeCountry,
      effectiveCountry,
      thresholdLimit: settings?.expenseApprovalLimit,
      localExpenses,
      setLocalExpenses,
      newExpData,
      setNewExpData,
      setIsAddExpenseOpen,
      setIsSubmitting,
      addNotification
   });

   const handleDeleteExpense = (id: string) => expenseActions.handleTriggerVoidExpense(id);
   const handleConfirmDeleteExpense = () => expenseActions.handleConfirmVoidExpense('Administrative Correction');

   // Reporting & Disbursements
   const handleExportPnL = () => {
      exportPnLReportJson({
         activeCountry,
         currencySymbol,
         totalRevenue,
         totalRefunds,
         totalCOGS,
         grossProfit,
         totalOpEx,
         totalSalaries,
         totalBonuses,
         currentTaxConfig,
         netTaxPayable,
         netProfit,
         profitMargin
      });
   };

   const handleProcessPayroll = () => setIsPayrollModalOpen(true);

   const handleConfirmPayroll = async () => {
      if (!activeSite?.id) {
         addNotification('alert', 'Select an active workplace before processing payroll.');
         return;
      }
      setIsSubmitting(true);
      try {
         await processPayroll(activeSite.id, user?.name || 'Admin');
         setIsPayrollModalOpen(false);
      } catch (error) {
         logger.error('useFinancialsState', 'Payroll confirmation failed', error as Error);
         addNotification('alert', error instanceof Error ? error.message : 'Payroll processing failed.');
      } finally {
         setIsSubmitting(false);
      }
   };

   const handleGenerateFiling = () => {
      setIsSubmitting(true);
      try {
         const filename = exportTaxDeclarationFile({
            activeCountry,
            currencySymbol,
            currentTaxConfig,
            totalRevenue,
            totalRefunds,
            totalOpEx,
            estimatedTaxLiability,
            inputTaxCredit,
            netTaxPayable
         });
         addNotification('success', `Exported sovereign tax declaration: ${filename}`);
      } catch (error) {
         logger.error('useFinancialsState', 'Failed to export tax filing', error as Error);
         addNotification('alert', 'Failed to generate tax filing');
      } finally {
         setIsSubmitting(false);
      }
   };

   const handleDownloadBankFile = async () => {
      setIsSubmitting(true);
      try {
         if (!activeSite?.id) throw new Error('Select the payroll workplace');
         const period = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date());
         const run = await payrollRunsService.getLatestRun(activeSite.id, activeCountry, period);
         if (!run) throw new Error('No approved payroll exists for this workplace and period');
         const review = await getPayrollReviewExport(run.id);
         const filename = downloadPayrollReview(review);
         addNotification('success', `Payroll review downloaded: ${filename}`);
      } catch (error) {
         addNotification('alert', error instanceof Error ? error.message : 'Payroll review could not be exported');
      } finally { setIsSubmitting(false); }
   };

   const localGetQuarterInfo = (d = new Date()) => getQuarterInfo(d);

   const handleGenerateReport = () => {
      generateQuarterlyPdf({
         totalRevenue,
         totalExpenses,
         totalRefunds,
         totalCOGS,
         grossProfit,
         totalBonuses,
         netProfit,
         profitMargin,
         totalSalaries,
         totalOpEx,
         dateRangeLabel: localGetDateRangeLabels(),
         currencySymbol
      });
   };

   return {
      user, theme, accentColor, employees, sales, expenses, allProducts, addExpense, deleteExpense: handleDeleteExpense, processPayroll,
      activeSite, addNotification, settings, sites, getStorePoints, activeTab, setActiveTab, isAddExpenseOpen,
      setIsAddExpenseOpen, isSubmitting, setIsSubmitting, isDeleteExpenseModalOpen, setIsDeleteExpenseModalOpen,
      expenseToDelete, setExpenseToDelete, deleteInput, setDeleteInput, isPayrollModalOpen, setIsPayrollModalOpen,
      effectiveCountry: activeCountry, countryProfile, currencySymbol, currentTaxConfig, taxOnSelling, taxOnPurchasing, newExpData, setNewExpData,
      dateRange, setDateRange, localExpenses, setLocalExpenses, expensesLoading, setExpensesLoading, totalExpensesCount,
      setTotalExpensesCount, currentExpensesPage, setCurrentExpensesPage, serverFinancials, setServerFinancials,
      filteredExpenses, filteredSales, expenseBreakdownData, cashflowData, ...payroll, totalRevenue, totalSalaries,
      totalOpEx, calculateEmployeeBonus: localCalculateEmployeeBonus, totalBonuses, totalInventoryValue, totalExpenses,
      totalRefunds, totalCOGS, grossProfit, netRevenue, scopedActiveEmployees, expenseStatusCounts,
      salesCount, poCount, overrideCountPeriod, estimatedTaxLiability, inputTaxCredit, netTaxPayable, netProfit, profitMargin, forecastData, COLORS,
      EXPENSES_PER_PAGE, apAging, getQuarterProgress, getDateRangeLabels: localGetDateRangeLabels,
      getQuarterInfo: localGetQuarterInfo, handleDeleteExpense, handleConfirmDeleteExpense,
      ...expenseActions,
      handleExportPnL, handleProcessPayroll, handleConfirmPayroll,
      handleGenerateFiling, handleDownloadBankFile, handleGenerateReport
   };
}
