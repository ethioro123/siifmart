import React from 'react';
import { ChartExplorer } from './dashboard/shared/ChartExplorer';
import { DashboardMetrics, DashboardPanel } from './dashboard/shared/DashboardLayout';
import type { WorkerPoints, StorePoints } from '../types';
interface PointsPerformanceDashboardProps { workerPoints:WorkerPoints[];storePoints:StorePoints[];currencySymbol?:string }
export default function PointsPerformanceDashboard({workerPoints,storePoints}:PointsPerformanceDashboardProps) {
    const individuals=workerPoints.reduce((sum,worker)=>sum+worker.totalPoints,0);
    const teams=storePoints.reduce((sum,store)=>sum+store.totalPoints,0);
    const rated=workerPoints.filter(worker=>Number.isFinite(worker.averageAccuracy)&&worker.averageAccuracy!=null);
    const accuracy=rated.length?rated.reduce((sum,worker)=>sum+(worker.averageAccuracy||0),0)/rated.length:null;
    const topWorkers=[...workerPoints].sort((a,b)=>b.totalPoints-a.totalPoints).slice(0,25);
    const topTeams=[...storePoints].sort((a,b)=>b.totalPoints-a.totalPoints).slice(0,25);
    return <section aria-label="Team performance" className="space-y-5"><h2 className="text-lg font-semibold">Team performance</h2>
        <DashboardMetrics items={[{label:'Individual points',value:individuals.toLocaleString()},{label:'Team points',value:teams.toLocaleString()},{label:'Average measured accuracy',value:accuracy==null?'Not available':`${accuracy.toFixed(1)}%`},{label:'Active participants',value:workerPoints.filter(worker=>worker.todayPoints>0).length+storePoints.filter(store=>store.todayPoints>0).length}]}/>
        <ChartExplorer title="Measured performance" description="Compare recorded worker and team points. No synthetic scorecard dimensions or invented historical changes are used." datasets={[
            {id:'workers',label:'Worker points',values:topWorkers.map(worker=>({name:worker.employeeName,value:worker.totalPoints}))},
            {id:'teams',label:'Team points',values:topTeams.map(store=>({name:store.siteName,value:store.totalPoints}))},
            {id:'accuracy',label:'Worker accuracy',unit:'%',values:rated.slice(0,25).map(worker=>({name:worker.employeeName,value:worker.averageAccuracy||0}))}
        ]}/>
        <div className="grid gap-5 lg:grid-cols-2"><DashboardPanel className="space-y-3"><h3 className="font-semibold">Top performing workers</h3>{!topWorkers.length?<p>No worker scores are available.</p>:<ol className="divide-y divide-[var(--theme-border)]">{topWorkers.map(worker=><li key={worker.employeeId} className="flex justify-between gap-3 py-3 text-sm"><span>{worker.employeeName}</span><span className="tabular-nums">{worker.totalPoints.toLocaleString()} points</span></li>)}</ol>}</DashboardPanel>
            <DashboardPanel className="space-y-3"><h3 className="font-semibold">Top performing teams</h3>{!topTeams.length?<p>No team scores are available.</p>:<ol className="divide-y divide-[var(--theme-border)]">{topTeams.map(store=><li key={store.id} className="flex justify-between gap-3 py-3 text-sm"><span>{store.siteName}</span><span className="tabular-nums">{store.totalPoints.toLocaleString()} points</span></li>)}</ol>}</DashboardPanel></div>
        <DashboardPanel className="space-y-3"><h3 className="font-semibold">Bonus pool and engagement</h3><p className="text-sm text-[var(--theme-text-secondary)]">Verified bonus-pool and engagement measurements are unavailable. Payroll and measured engagement evidence are required.</p></DashboardPanel>
    </section>;
}
