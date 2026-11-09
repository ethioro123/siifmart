import { ChevronRight } from 'lucide-react';
import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Modal from '../../Modal';
import { DashboardPanel, dashboardControlClass } from './DashboardLayout';
import type { useDashboardData } from '../../../hooks/useDashboardData';
export function DashboardLocations({data}:{data:ReturnType<typeof useDashboardData>}) {
    const [params,setParams]=useSearchParams();const [page,setPage]=useState(0);const [search,setSearch]=useState('');
    const sites=data.territorial?data.territory.sites:data.workplace.site?[data.workplace.site]:[];
    const matching=sites.filter(site=>`${site.name} ${site.code}`.toLowerCase().includes(search.toLowerCase()));
    const site=params.get('inspectSite')?sites.find(site=>site.id===params.get('inspectSite')):undefined;
    const region=params.get('inspectRegion')?data.territory.regions.find(region=>region.code===params.get('inspectRegion')):undefined;
    const requested=Boolean(params.get('inspectSite')||params.get('inspectRegion'));
    const open=(key:'inspectSite'|'inspectRegion',value:string)=>{const next=new URLSearchParams();next.set(key,value);setParams(next);};
    const close=()=>setParams(new URLSearchParams(),{replace:true});
    const row=site?data.rows.find(row=>row.site_id===site.id):undefined;
    const currentPage=Math.min(page,Math.max(0,Math.ceil(matching.length/25)-1));
    return <>
        <details><summary className="min-h-11 cursor-pointer py-3 text-lg font-semibold focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">Locations ({sites.length})</summary><DashboardPanel className="mt-3 space-y-4">
            {data.territorial&&<div className="flex flex-wrap gap-2">{data.territory.regions.map(region=><button key={region.code} className={dashboardControlClass} onClick={()=>open('inspectRegion',region.code)}>{region.name}</button>)}</div>}
            <label className="block text-sm">Find a facility<input type="search" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} className="mt-2 block min-h-11 w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] px-3 focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"/></label>
            <div className="grid gap-3 sm:grid-cols-2">{matching.slice(currentPage*25,currentPage*25+25).map(site=><button key={site.id} className={`${dashboardControlClass} justify-between text-left`} onClick={()=>open('inspectSite',site.id)}><span>{site.name}<span className="block text-xs text-[var(--theme-text-secondary)]">{site.code} · {site.type}</span></span><ChevronRight size={16} aria-hidden="true"/></button>)}</div>
            {!matching.length&&<p>No matching facilities.</p>}
            {matching.length>25&&<nav aria-label="Location pages" className="flex items-center gap-3"><button className={dashboardControlClass} disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage+1}</span><button className={dashboardControlClass} disabled={(currentPage+1)*25>=matching.length} onClick={()=>setPage(currentPage+1)}>Next</button></nav>}
        </DashboardPanel></details>
        <Modal isOpen={requested} onClose={close} title={site?.name||region?.name||'Location unavailable'} size="lg">
            {!site&&!region?<p role="alert">This location is unavailable within your authorised scope.</p>:site?<div className="space-y-3"><p>{site.code} · {site.type} · {site.status}</p><p className="text-sm text-[var(--theme-text-secondary)]">Read-only location detail. Your workplace assignment has not changed.</p>{row?<dl className="grid grid-cols-2 gap-4"><div><dt>Active staff</dt><dd>{row.staff_count}</dd></div><div><dt>Pending receiving</dt><dd>{row.pending_receives}</dd></div><div><dt>Low stock</dt><dd>{row.low_stock_count}</dd></div><div><dt>Open registers</dt><dd>{row.open_register_count}</dd></div></dl>:<p>Operating evidence is unavailable for this facility.</p>}</div>:<div className="space-y-3"><p>{region?.code} · {region?.country} · {region?.status}</p><p>Facilities: {sites.filter(site=>site.region_code===region?.code).length}</p><p>Regional PO limit: {region?.default_currency} {region?.autonomous_po_limit?.toLocaleString()??'Not configured'}</p></div>}
        </Modal>
    </>;
}
