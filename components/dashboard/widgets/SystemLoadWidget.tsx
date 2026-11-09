import React from 'react';
import { DashboardPanel } from '../shared/DashboardLayout';
export const SystemLoadWidget=()=> <DashboardPanel className="h-full space-y-4"><h3 className="font-semibold">System load</h3><p className="text-sm text-[var(--theme-text-secondary)]">Live infrastructure telemetry is not connected.</p><dl className="space-y-3">{['CPU','Memory','Network throughput'].map(label=><div key={label} className="flex justify-between gap-4 text-sm"><dt>{label}</dt><dd className="text-[var(--theme-text-secondary)]">Not measured</dd></div>)}</dl></DashboardPanel>;
