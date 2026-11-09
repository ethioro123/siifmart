import React from 'react';
import { Link } from 'react-router-dom';
import { canAccessModule, hasPermission } from '../../../utils/permissions';
import type { UserRole } from '../../../types';
import { dashboardControlClass, DashboardPanel } from './DashboardLayout';
const links=[['/wms-ops','Fulfilment','warehouse'],['/inventory','Inventory','inventory'],['/sales','Sales history','sales'],['/procurement','Procurement','procurement'],['/purchase-requests','Purchase requests','profile'],['/employees','People','employees'],['/finance','Finance','finance'],['/pricing','Merchandising','pricing'],['/settings','Settings','settings']];
export function DashboardWork({ role }: {role?:UserRole}) {
    return <DashboardPanel aria-label="Your work" className="space-y-3"><h2 className="text-lg font-semibold">Your work</h2><nav aria-label="Work modules" className="flex flex-wrap gap-3">
        {hasPermission(role,'PROCESS_SALE')&&<Link className={dashboardControlClass} to="/pos">POS terminal</Link>}
        {links.filter(([, , module])=>canAccessModule(role,module)).map(([to,label])=><Link key={to} className={dashboardControlClass} to={to}>{label}</Link>)}
    </nav></DashboardPanel>;
}
