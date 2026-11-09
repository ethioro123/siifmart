import React from 'react';
import { ChartExplorer, type ChartDataset } from './ChartExplorer';
import type { useTerritoryOverview } from '../../../hooks/useTerritoryOverview';
export function TerritoryCharts({ data, currency }: { data: ReturnType<typeof useTerritoryOverview>; currency: string }) {
    const categories=data.countryRole && !data.requestedRegion ? data.regionalSummaries.map(item=>({name:item.region.name,rows:item.rows})) : data.sites.map(site=>({name:site.name,rows:data.rows.filter(row=>row.site_id===site.id)}));
    const metric=(id:string,label:string,key:'today_sales_total'|'monthly_sales_total'|'staff_count'|'pending_receives'|'low_stock_count',unit?:string):ChartDataset=>({id,label,unit,values:categories.map(item=>({name:item.name,value:item.rows.reduce((sum,row)=>sum+row[key],0)}))});
    return <ChartExplorer title={data.countryRole && !data.requestedRegion?'Regional comparison':'Facility comparison'} description="Compare observed operating values in this territory. These categories are regions or facilities, not a historical timeline." datasets={[metric('sales','Today sales','today_sales_total',currency),metric('month','Month sales','monthly_sales_total',currency),metric('staff','Active facility staff','staff_count'),metric('receiving','Pending receiving jobs','pending_receives'),metric('stock','Low-stock items','low_stock_count')]} />;
}
