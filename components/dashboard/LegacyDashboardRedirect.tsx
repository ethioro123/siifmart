import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
export function LegacyDashboardRedirect() {
    const { search }=useLocation();const old=new URLSearchParams(search);const params=new URLSearchParams();
    if(old.get('siteId'))params.set('inspectSite',old.get('siteId')!);
    if(old.get('regionCode'))params.set('inspectRegion',old.get('regionCode')!);
    return <Navigate to={`/dashboard${params.size?`?${params}`:''}`} replace />;
}
