import { useQuery } from '@tanstack/react-query';
import { useLanguage } from '../../contexts/LanguageContext';
import { supabase } from '../../lib/supabase';
import type { Site } from '../../types';

interface Performance {
    enabled: boolean;
    points: number;
    scannedItems?: number;
    manualLookupItems?: number;
    scanRatePct?: number;
    managerEstimate: number;
    teamEstimate: number;
    counterReviews: number;
    stockCountOpen: boolean;
    rows: Array<{
        source_type: 'sale' | 'return';
        reference: string;
        eligible_profit: number;
        profit_per_point: number;
        points: number;
        scanned_items?: number;
        manual_lookup_items?: number;
        recorded_at: string;
    }>;
}

export function StorePerformancePanel({ site, userId, onReview }: { site: Site; userId: string; onReview: () => void }) {
    const { t } = useLanguage();
    const query = useQuery({
        queryKey: ['storePerformance', site.id, site.country, userId],
        queryFn: async () => {
            const { data, error } = await supabase.rpc('read_store_performance', { p_site: site.id, p_country: site.country });
            if (error) throw error;
            return data as Performance;
        },
    });
    const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: site.country === 'KE' ? 'KES' : 'ETB', maximumFractionDigits: 2 });
    const performance = query.data;
    if (!performance) return <p role={query.isError ? 'alert' : 'status'}>{t(query.isError ? 'posCommand.performanceError' : 'posCommand.performanceLoading')}</p>;

    return (
        <section className="space-y-5 text-[var(--theme-text-primary)]">
            <div>
                <h2 className="text-lg font-semibold">{t('posCommand.performanceTitle')}</h2>
                <p className="text-sm text-[var(--theme-text-secondary)]">{t('posCommand.performanceThisMonth')}</p>
            </div>
            {performance.enabled ? <>
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                        [t('posCommand.storePoints'), performance.points.toLocaleString()],
                        [t('posCommand.performanceScanRate'), `${performance.scanRatePct ?? 100}%`],
                        [t('posCommand.performanceManager'), money.format(performance.managerEstimate)],
                        [t('posCommand.performanceTeam'), money.format(performance.teamEstimate)],
                    ].map(([label, value]) => <div className="ui-card p-4" key={label}>
                        <dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd>
                    </div>)}
                </dl>
                <div className="ui-card space-y-2 p-4">
                    <h3 className="font-semibold">{t('posCommand.performanceNext')}</h3>
                    {performance.counterReviews > 0 && <button type="button" onClick={onReview}
                        className="min-h-11 rounded-lg border border-[var(--theme-border)] px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">
                        {t('posCommand.performanceReview', { count: performance.counterReviews })}
                    </button>}
                    {performance.stockCountOpen && <p className="text-sm">{t('posCommand.performanceCount')}</p>}
                    <p className="text-sm text-[var(--theme-text-secondary)]">{t('posCommand.performanceCheck')}</p>
                    <p className="text-xs text-[var(--theme-text-secondary)]">
                        {t('posCommand.performanceScanTip')}
                        {(performance.scannedItems !== undefined || performance.manualLookupItems !== undefined)
                            ? ` (${t('posCommand.performanceScanBreakdown', { scanned: performance.scannedItems ?? 0, manual: performance.manualLookupItems ?? 0 })})`
                            : ''}
                    </p>
                </div>
            </> : <p role="status">{t('posCommand.performanceOff')}</p>}
            <div className="ui-card space-y-2 p-4">
                <h3 className="font-semibold">{t('posCommand.performanceWhy')}</h3>
                {performance.rows.length === 0 && <p className="text-sm text-[var(--theme-text-secondary)]">{t('posCommand.performanceEmpty')}</p>}
                {performance.rows.map((row, index) => <details key={row.recorded_at + row.reference + index}
                    className="rounded-lg border border-[var(--theme-border)] px-3">
                    <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">
                        {t(row.source_type === 'sale' ? 'posCommand.performanceSale' : 'posCommand.performanceReturn', { reference: row.reference })}
                        <span className="float-end tabular-nums">{row.points > 0 ? '+' : ''}{row.points.toLocaleString()}</span>
                    </summary>
                    <p className="pb-3 text-sm text-[var(--theme-text-secondary)]">
                        {t('posCommand.performanceProfitRule', { profit: money.format(row.eligible_profit), threshold: money.format(row.profit_per_point) })}
                        {row.source_type === 'sale' && (row.scanned_items !== undefined || row.manual_lookup_items !== undefined)
                            ? ` · ${t('posCommand.performanceScanBreakdown', { scanned: row.scanned_items ?? 0, manual: row.manual_lookup_items ?? 0 })}`
                            : ''}
                        {' · '}<time dateTime={row.recorded_at}>{new Date(row.recorded_at).toLocaleString()}</time>
                    </p>
                </details>)}
            </div>
        </section>
    );
}
