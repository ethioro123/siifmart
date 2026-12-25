import { exportSovereignBankFile, exportSovereignTaxFiling, CountryTaxConfig } from './financialsHelpers';
import { generateQuarterlyReport } from '../utils/reportGenerator';
import { Employee } from '../types';
import { Country } from '../utils/localization';

export function exportPnLReportJson(params: {
    activeCountry: Country;
    currencySymbol: string;
    totalRevenue: number;
    totalRefunds: number;
    totalCOGS?: number;
    grossProfit?: number;
    totalOpEx: number;
    totalSalaries: number;
    totalBonuses?: number;
    currentTaxConfig: CountryTaxConfig;
    netTaxPayable: number;
    netProfit: number;
    profitMargin: number;
}) {
    const netRevenue = Math.max(0, params.totalRevenue - params.totalRefunds);
    const totalCOGS = params.totalCOGS ?? 0;
    const grossProfit = params.grossProfit ?? (netRevenue - totalCOGS);
    const totalBonuses = params.totalBonuses ?? 0;
    const data = {
        country: params.activeCountry,
        currency: params.currencySymbol,
        reportDate: new Date().toISOString(),
        metrics: {
            totalRevenue: params.totalRevenue,
            totalRefunds: params.totalRefunds,
            netRevenue,
            totalCOGS,
            grossProfit,
            totalExpenses: {
                operating: params.totalOpEx,
                payroll: params.totalSalaries,
                bonuses: totalBonuses
            },
            tax: {
                authority: params.currentTaxConfig.authority,
                taxName: params.currentTaxConfig.taxName,
                rate: params.currentTaxConfig.rate,
                estimatedLiability: params.netTaxPayable
            },
            netProfit: params.netProfit,
            profitMargin: `${params.profitMargin.toFixed(1)}%`
        }
    };

    const jsonString = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `siifmart_${params.activeCountry.toLowerCase()}_pnl_report_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTaxDeclarationFile(params: {
    activeCountry: Country;
    currencySymbol: string;
    currentTaxConfig: CountryTaxConfig;
    totalRevenue: number;
    totalRefunds: number;
    totalOpEx: number;
    estimatedTaxLiability: number;
    inputTaxCredit: number;
    netTaxPayable: number;
}): string {
    return exportSovereignTaxFiling(params.activeCountry, params.currencySymbol, params.currentTaxConfig, {
        totalRevenue: params.totalRevenue,
        totalRefunds: params.totalRefunds,
        totalOpEx: params.totalOpEx,
        estimatedTaxLiability: params.estimatedTaxLiability,
        inputTaxCredit: params.inputTaxCredit,
        netTaxPayable: params.netTaxPayable
    });
}

export function exportBankDisbursementFile(params: {
    activeCountry: Country;
    currencySymbol: string;
    employees: Employee[];
    calculateEmployeeBonus: (emp: Employee) => number;
}): string {
    return exportSovereignBankFile(params.activeCountry, params.currencySymbol, params.employees, params.calculateEmployeeBonus);
}

export function generateQuarterlyPdf(params: {
    totalRevenue: number;
    totalExpenses: number;
    totalRefunds: number;
    totalCOGS?: number;
    grossProfit?: number;
    totalBonuses?: number;
    netProfit: number;
    profitMargin: number;
    totalSalaries: number;
    totalOpEx: number;
    dateRangeLabel: string;
    currencySymbol?: string;
}) {
    const reportMetrics = {
        totalRevenue: params.totalRevenue,
        totalExpenses: params.totalExpenses,
        totalRefunds: params.totalRefunds,
        totalCOGS: params.totalCOGS ?? 0,
        grossProfit: params.grossProfit ?? Math.max(0, params.totalRevenue - params.totalRefunds) - (params.totalCOGS ?? 0),
        totalBonuses: params.totalBonuses ?? 0,
        netProfit: params.netProfit,
        profitMargin: params.profitMargin.toFixed(1) + '%',
        totalSalaries: params.totalSalaries,
        totalOpEx: params.totalOpEx
    };
    generateQuarterlyReport(reportMetrics, params.dateRangeLabel, 'Financials', params.currencySymbol || '');
}
