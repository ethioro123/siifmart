import React, { lazy, Suspense } from 'react';
import { useData } from '../../../contexts/DataContext';
import type { useDashboardData } from '../../../hooks/useDashboardData';
import { canAccessModule, hasPermission } from '../../../utils/permissions';
import { ModuleErrorBoundary } from '../../shared';
const Executive=lazy(()=>import('../../../pages/CentralOperations'));
const Regional=lazy(()=>import('../../../pages/RegionalOperations').then(module=>({default:module.RegionalOperationsInline})));
const Store=lazy(()=>import('../../../pages/POSCommand'));
const Warehouse=lazy(()=>import('../../../pages/WMSDashboard'));
export function ExistingDashboardContent({data}:{data:ReturnType<typeof useDashboardData>}) {
    const {activeSite}=useData();const role=data.user?.role;
    let content:React.ReactNode=null;
    if(data.countryWide&&canAccessModule(role,'admin'))content=<Executive embedded/>;
    else if(data.territorial&&canAccessModule(role,'regional-ops'))content=<Regional/>;
    else if(activeSite&&data.workplace.allowed&&data.workplace.site?.id===activeSite.id){
        if(activeSite?.type==='Store'&&hasPermission(role,'VIEW_POS_DASHBOARD'))content=<Store embedded/>;
        else if(activeSite?.type&&['Warehouse','Distribution Center'].includes(activeSite.type)&&canAccessModule(role,'warehouse')&&hasPermission(role,'VIEW_WMS_DASHBOARD'))content=<Warehouse embedded/>;
    }
    if(!content)return null;
    return <ModuleErrorBoundary moduleName="Performance and operations"><Suspense fallback={<p role="status">Loading performance and operations…</p>}>{content}</Suspense></ModuleErrorBoundary>;
}
