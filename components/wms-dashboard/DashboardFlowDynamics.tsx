import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { dashboardPanelClass } from '../dashboard/shared/DashboardLayout';
import { MeasuredChart } from '../dashboard/shared/MeasuredChart';
import { useLanguage } from '../../contexts/LanguageContext';
import type { WarehouseAnalytics } from '../../hooks/useWarehouseDashboardMetrics';

interface Props {
  data: WarehouseAnalytics['flow_data'];
  dateRange?: string;
}

export function DashboardFlowDynamics({ data }: Props) {
  const { t } = useLanguage();
  const shortDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return <section className={`${dashboardPanelClass} xl:col-span-2 min-w-0`} aria-labelledby="wms-flow-title">
    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h2 id="wms-flow-title" className="text-base sm:text-lg font-semibold text-[var(--theme-text-primary)]">{t('warehouse.dashboard.flowTitle')}</h2>
        <p className="mt-1 text-xs sm:text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.flowDescription')}</p>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--theme-text-secondary)]" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--chart-series-1)]" />{t('warehouse.dashboard.inbound')}</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--chart-series-2)]" />{t('warehouse.dashboard.outbound')}</span>
      </div>
    </div>
    {data.length === 0 ? <p className="flex min-h-60 items-center justify-center text-sm text-[var(--theme-text-secondary)]">{t('warehouse.dashboard.noFlowData')}</p> : <>
      <MeasuredChart height={280}>
        <BarChart data={data} barGap={6} margin={{ top: 8, right: 8, bottom: 8, left: -12 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} stroke="var(--theme-text-secondary)" fontSize={12} minTickGap={24} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} stroke="var(--theme-text-secondary)" fontSize={12} />
          <Tooltip cursor={{ fill: 'var(--theme-bg-subtle)' }} content={({ active, payload }) => active && payload?.length ? <div className="ui-panel p-3 text-xs shadow-sm">
            <p className="font-semibold mb-2">{shortDate(String(payload[0].payload.date))}</p>
            {payload.map(entry => <p key={String(entry.dataKey)} className="flex justify-between gap-5"><span>{entry.dataKey === 'inbound' ? t('warehouse.dashboard.inbound') : t('warehouse.dashboard.outbound')}</span><strong className="tabular-nums">{entry.value}</strong></p>)}
          </div> : null} />
          <Bar dataKey="inbound" name={t('warehouse.dashboard.inbound')} fill="var(--chart-series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="outbound" name={t('warehouse.dashboard.outbound')} fill="var(--chart-series-2)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </MeasuredChart>
      <details className="mt-3 text-xs text-[var(--theme-text-secondary)]">
        <summary className="min-h-11 inline-flex items-center cursor-pointer font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] rounded-lg">{t('warehouse.dashboard.viewFlowValues')}</summary>
        <div className="max-h-64 overflow-auto mt-2 rounded-xl border border-[var(--theme-border)]">
          <table className="w-full min-w-[280px] text-left tabular-nums">
            <thead className="sticky top-0 bg-[var(--theme-bg-panel)]"><tr><th className="p-2">{t('warehouse.dashboard.date')}</th><th className="p-2">{t('warehouse.dashboard.inbound')}</th><th className="p-2">{t('warehouse.dashboard.outbound')}</th></tr></thead>
            <tbody>{data.map(row => <tr key={row.date} className="border-t border-[var(--theme-border)]"><td className="p-2">{row.date}</td><td className="p-2">{row.inbound}</td><td className="p-2">{row.outbound}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </>}
  </section>;
}

export default DashboardFlowDynamics;
