import React from 'react';
import type { useGroupCommand } from '../../../hooks/useGroupCommand';
import { ChartExplorer } from './ChartExplorer';
import { DashboardMetrics, DashboardPanel } from './DashboardLayout';
export function GroupSummary({ group }: {group:ReturnType<typeof useGroupCommand>}) {
    if(!group.enabled)return null;
    const active=group.countries.filter(item=>item.query.isSuccess&&item.query.data.regions.length);
    return <section aria-label="Country operating figures" className="space-y-5">
        {group.countries.every(item=>item.query.isSuccess)&&<ChartExplorer title="Operating comparison" description="Country operating counts are compared separately. Financial figures retain each country’s own currency below." datasets={[
            {id:'receiving',label:'Pending receiving jobs',values:active.map(item=>({name:item.country.name,value:item.query.data!.rows.reduce((sum,row)=>sum+row.pending_receives,0)}))},
            {id:'stock',label:'Low-stock items',values:active.map(item=>({name:item.country.name,value:item.query.data!.rows.reduce((sum,row)=>sum+row.low_stock_count,0)}))},
            {id:'reviews',label:'POs requiring country review',values:active.map(item=>({name:item.country.name,value:item.query.data!.rows.reduce((sum,row)=>sum+row.escalated_po_count,0)}))}
        ]} />}
        <h2 className="text-lg font-semibold">Across countries</h2>
        <div className="grid gap-5 xl:grid-cols-2">{group.countries.map(({country,query})=><DashboardPanel key={country.code} aria-label={`${country.name} figures`} className="space-y-4"><h3 className="font-semibold">{country.name} · {country.currencyCode}</h3>
            {query.isError?<p role="alert">Country figures are unavailable. Refresh to retry.</p>:!query.isSuccess?<p role="status">Loading country figures…</p>:!query.data.regions.length?<p>No regions are configured.</p>:<DashboardMetrics surface={false} items={[
                {label:`Today sales (${country.currencyCode})`,value:query.data.rows.reduce((sum,row)=>sum+row.today_sales_total,0).toLocaleString()},
                {label:`Month sales (${country.currencyCode})`,value:query.data.rows.reduce((sum,row)=>sum+row.monthly_sales_total,0).toLocaleString()},
                {label:'Regions',value:query.data.regions.length},
                {label:'Pending receiving',value:query.data.rows.reduce((sum,row)=>sum+row.pending_receives,0)}
            ]}/>}
        </DashboardPanel>)}</div>
    </section>;
}
