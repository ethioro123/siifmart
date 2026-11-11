import { ExistingDashboardContent } from '../components/dashboard/shared/ExistingDashboardContent';
import React from 'react';
import { Link } from 'react-router-dom';
import { useDashboardData } from '../hooks/useDashboardData';
import { useApprovalInbox } from '../hooks/useApprovalInbox';
import { getCountryProfile } from '../utils/localization';
import { hasPermission } from '../utils/permissions';
import { approvalSummaryLabel } from '../utils/unifiedApprovalInbox';
import { DashboardLayout, DashboardHeader, DashboardMetrics, DashboardPanel, dashboardControlClass } from '../components/dashboard/shared/DashboardLayout';
import { DashboardCharts } from '../components/dashboard/shared/DashboardCharts';
import { DashboardWork } from '../components/dashboard/shared/DashboardWork';
import { DashboardLocations } from '../components/dashboard/shared/DashboardLocations';
import { GroupSummary } from '../components/dashboard/shared/GroupSummary';
import { CountryBudgetReviews } from '../components/regional-ops/CountryBudgetReviews';
import { CountryPayrollReviewQueue } from '../components/employees/CountryPayrollReviewQueue';
export default function Dashboard() {
    const data=useDashboardData();const approvals=useApprovalInbox(true);const profile=getCountryProfile(data.country);
    const storeDashboard=data.workplace.allowed&&data.workplace.site?.type==='Store'&&hasPermission(data.user?.role,'VIEW_POS_DASHBOARD');
    const sum=(key:'today_sales_total'|'monthly_sales_total'|'staff_count'|'pending_receives'|'low_stock_count'|'pending_po_count'|'escalated_po_count'|'variance_shift_count')=>data.rows.reduce((total,row)=>total+row[key],0);
    const money=hasPermission(data.user?.role,'VIEW_REVENUE');
    const metrics=[...(money?[{label:`Today sales (${profile.currencyCode})`,value:sum('today_sales_total').toLocaleString()},{label:`Month sales (${profile.currencyCode})`,value:sum('monthly_sales_total').toLocaleString()}]:[]),{label:'Active facility staff',value:sum('staff_count')},{label:'Pending receiving',value:sum('pending_receives')}];
    const refresh=()=>{data.refresh();if(approvals.enabled)void approvals.refetch();};
    return <DashboardLayout>
        <DashboardHeader title="Dashboard" description={`${profile.name} · ${data.scopeLabel}`} actions={<button className={dashboardControlClass} onClick={refresh}>Refresh</button>}/>
        {approvals.enabled&&<DashboardPanel aria-label="Your approvals" className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-semibold">Your approvals</h2><p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{approvals.isError?'Approval totals are unavailable.':approvals.data?approvalSummaryLabel(approvals.data.total,approvals.data.unavailable):'Checking approvals…'}</p></div><Link className={dashboardControlClass} to="/approvals">Review approvals</Link></DashboardPanel>}
        {!storeDashboard&& (data.error?<p role="alert">Operating figures are unavailable. Refresh to retry.</p>:data.complete?<>
            <DashboardMetrics items={metrics}/>
            <p className="text-xs text-[var(--theme-text-secondary)]">Operating figures cover facilities assigned to regions. Unassigned headquarters figures are excluded.</p>
            <DashboardCharts data={data} currency={profile.currencyCode}/>
            <DashboardMetrics items={[{label:'Low-stock items',value:sum('low_stock_count')},{label:'Pending PO reviews',value:sum('pending_po_count')+sum('escalated_po_count')},{label:'POs above regional limits',value:sum('escalated_po_count')},{label:'Shifts with variance',value:sum('variance_shift_count')}]}/>
        </>:<p role="status">{data.territorial&&data.territory.empty?'No regional operating figures are configured for this scope.':data.workplace.assigned&&!data.workplace.region&&!data.territorial?'Operating figures require an assigned facility with a configured region.':data.territorial||data.workplace.assigned?'Loading authorised operating figures…':'A workplace assignment is required for operating figures.'}</p>)}
        <GroupSummary group={data.group}/>
        {data.countryWide&&data.complete&&<CountryBudgetReviews regions={data.territory.regions} country={data.country}/>}
        {data.countryWide&&<CountryPayrollReviewQueue country={data.country} sites={data.territory.sites}/>}
        <ExistingDashboardContent data={data}/>
        <DashboardWork role={data.user?.role}/>
        {data.complete&&<DashboardLocations data={data}/>}
    </DashboardLayout>;
}
