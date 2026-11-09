import React from 'react';
import { ChartExplorer, type ChartDataset } from './ChartExplorer';
import type { useDashboardData } from '../../../hooks/useDashboardData';
import { hasPermission } from '../../../utils/permissions';
export function DashboardCharts({ data, currency }: {data:ReturnType<typeof useDashboardData>;currency:string}) {
    const {rows,territory,territorial,countryWide,user}=data;
    const categories=territorial?(countryWide?territory.regionalSummaries.map(item=>({name:item.region.name,rows:item.rows})):territory.sites.map(site=>({name:site.name,rows:rows.filter(row=>row.site_id===site.id)}))):[];
    const compare=(id:string,label:string,key:'today_sales_total'|'staff_count'|'pending_receives'|'low_stock_count',unit?:string):ChartDataset=>({id,label,unit,values:categories.map(item=>({name:item.name,value:item.rows.reduce((sum,row)=>sum+row[key],0)}))});
    const sum=(key:'optimal_stock_count'|'low_stock_count'|'out_of_stock_count'|'pending_picks'|'in_progress_packs'|'pending_receives')=>rows.reduce((total,row)=>total+row[key],0);
    const datasets:ChartDataset[]=[
        {id:'inventory',label:'Inventory health',values:[{name:'Optimal stock',value:sum('optimal_stock_count')},{name:'Low stock',value:sum('low_stock_count')},{name:'Out of stock',value:sum('out_of_stock_count')}]},
        {id:'work',label:'Active work queues',values:[{name:'Picking',value:sum('pending_picks')},{name:'Packing',value:sum('in_progress_packs')},{name:'Receiving',value:sum('pending_receives')}]},
    ];
    if(territorial)datasets.unshift(compare('staff','People by location','staff_count'),compare('receiving','Receiving by location','pending_receives'),compare('stock','Low stock by location','low_stock_count'));
    if(territorial&&hasPermission(user?.role,'VIEW_REVENUE'))datasets.unshift(compare('sales','Today sales by location','today_sales_total',currency));
    return <ChartExplorer title="Operating picture" description="Explore observed values for your authorised scope. Region, facility and queue comparisons are categories, not a historical timeline." datasets={datasets} />;
}
