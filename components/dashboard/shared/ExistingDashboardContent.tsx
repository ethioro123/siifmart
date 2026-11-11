import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useOperationalDataDemand } from '../../../hooks/useOperationalDataDemand';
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
    const container = useRef<HTMLDivElement>(null);
    const [nearViewport, setNearViewport] = useState(false);
    const hasContent = Boolean(content);
    const mountContent = !data.territorial || (data.complete && nearViewport);
    useOperationalDataDemand(hasContent && mountContent);
    useEffect(() => {
        if (!hasContent || mountContent || !container.current || (data.territorial && !data.complete)) return;
        if (typeof IntersectionObserver === 'undefined') {
            setNearViewport(true);
            return;
        }
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                setNearViewport(true);
                observer.disconnect();
            }
        }, { rootMargin: '200px' });
        observer.observe(container.current);
        return () => observer.disconnect();
    }, [hasContent, mountContent, data.territorial, data.complete]);
    if(!content)return null;
    if(!mountContent)return <div ref={container} className="min-h-40" />;
    return <ModuleErrorBoundary moduleName="Performance and operations"><Suspense fallback={<p role="status">Loading performance and operations…</p>}>{content}</Suspense></ModuleErrorBoundary>;
}
