import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLanguage } from '../../contexts/LanguageContext';
import { supabase } from '../../lib/supabase';

interface OperatingResults {
    month: string;
    sales: number;
    rent: number;
    employee: number | null;
    other: number;
    profit?: number | null;
    pending: number;
}

const metrics = [
    ['sales', 'storeNetSales'],
    ['rent', 'storeRent'],
    ['employee', 'storeEmployeeCost'],
    ['other', 'storeOtherExpenses'],
    ['profit', 'storeOperatingProfit'],
] as const;

interface Props {
    siteId: string;
    country: string;
    userId: string;
    role: string;
}

export function StoreOperatingResults({ siteId, country, userId, role }: Props) {
    const { t } = useLanguage();
    const [monthOffset, setMonthOffset] = useState(0);
    const report = useQuery({
        queryKey: ['storeOperatingResults', country, siteId, userId, role, monthOffset],
        queryFn: async () => {
            const { data, error } = await supabase.rpc('store_operating_results', {
                p_country: country, p_site: siteId, p_month_offset: monthOffset,
            });
            if (error) throw error;
            return data as OperatingResults;
        },
        retry: false,
    });

    const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: country === 'KE' ? 'KES' : 'ETB' });
    const month = report.data && new Intl.DateTimeFormat(undefined, {
        month: 'long', year: 'numeric', timeZone: 'UTC',
    }).format(new Date(report.data.month));

    return (
        <section className="ui-card space-y-4 p-4 text-[var(--theme-text-primary)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold">{t('posCommand.storeFinancialResults')}</h2>
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="ui-action ui-action--secondary min-h-11" disabled={monthOffset >= 12}
                        onClick={() => setMonthOffset(value => value + 1)}>{t('posCommand.storePreviousMonth')}</button>
                    <span aria-live="polite" className="text-sm">{month}</span>
                    <button type="button" className="ui-action ui-action--secondary min-h-11" disabled={monthOffset === 0}
                        onClick={() => setMonthOffset(value => value - 1)}>{t('posCommand.storeNextMonth')}</button>
                </div>
            </div>
            {report.isError && <p role="alert">{t('posCommand.storeFinancialError')}</p>}
            {report.isPending && <p role="status">{t('posCommand.performanceLoading')}</p>}
            {report.data && <>
                <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {metrics.map(([key, label]) => {
                        const value = report.data[key];
                        if (value === undefined) return null;
                        return <div key={key} className="min-w-0 rounded-lg bg-[var(--theme-bg-subtle)] p-3">
                            <dt className="text-sm text-[var(--theme-text-secondary)]">{t(`posCommand.${label}`)}</dt>
                            <dd className="break-words text-lg font-semibold tabular-nums">
                                {value === null
                                    ? t(key === 'employee' ? 'posCommand.storePayrollUnavailable' : 'posCommand.storeProfitUnavailable')
                                    : money.format(value)}
                            </dd>
                        </div>;
                    })}
                </dl>
                <p className="text-sm text-[var(--theme-text-secondary)]">
                    {t('posCommand.storePendingExpenses', { count: report.data.pending })}
                </p>
                <p className="text-sm text-[var(--theme-text-secondary)]">{t('posCommand.storeFinancialBasis')}</p>
                {report.data.profit !== undefined && (
                    <p className="text-sm text-[var(--theme-text-secondary)]">{t('posCommand.storeProfitBasis')}</p>
                )}
            </>}
        </section>
    );
}
