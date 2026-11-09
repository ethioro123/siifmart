import React, { useEffect, useId, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dashboardControlClass, DashboardPanel } from './DashboardLayout';

export interface ChartDataset { id: string; label: string; unit?: string; values: Array<{ name: string; value: number }> }
export type ChartMode = 'bar' | 'horizontal' | 'line' | 'area' | 'donut' | 'radar';

const palette = [
    'var(--chart-series-1)',
    'var(--chart-series-2)',
    'var(--chart-series-3)',
    'var(--chart-series-4)',
    'var(--chart-comparison)',
    'var(--chart-target)'
];

export function ChartExplorer({ title, description, datasets, initialMode='bar' }: { title: string; description: string; datasets: ChartDataset[]; initialMode?: ChartMode }) {
    const [datasetId,setDatasetId]=useState(datasets[0]?.id || '');const [mode,setMode]=useState<ChartMode>(initialMode);
    const [reduced,setReduced]=useState(true);const id=useId().replace(/[^a-zA-Z0-9]/g,'');
    useEffect(()=>{if(!window.matchMedia)return;const query=window.matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setReduced(query.matches);update();query.addEventListener('change',update);return()=>query.removeEventListener('change',update);},[]);
    const dataset=datasets.find(item=>item.id===datasetId)||datasets[0];
    const values=(dataset?.values || []).filter(point=>Number.isFinite(point.value));
    const format=(value:number)=>new Intl.NumberFormat(undefined,{maximumFractionDigits:0,notation:'compact'}).format(value);
    const axis={axisLine:false,tickLine:false,tick:{fill:'var(--theme-text-secondary)',fontSize:12}};
    const tooltip=<Tooltip contentStyle={{backgroundColor:'var(--theme-bg-panel)',borderColor:'var(--theme-border)',borderRadius:12,padding:'10px 12px',boxShadow:'var(--theme-shadow-sm, 0 2px 8px rgba(0,0,0,0.08))',color:'var(--theme-text-primary)'}} itemStyle={{color:'var(--theme-text-primary)'}} labelStyle={{color:'var(--theme-text-secondary)',fontWeight:600,marginBottom:4}} formatter={value=>[`${Number(value).toLocaleString()}${dataset?.unit ? ` ${dataset.unit}`:''}`,dataset?.label || 'Value']} />;
    const animation={isAnimationActive:!reduced,animationDuration:200,animationEasing:'ease-out' as const};
    return <DashboardPanel aria-label={title} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2.5"><div><h2 className="text-sm sm:text-base font-semibold">{title}</h2><p className="mt-0.5 max-w-3xl text-xs text-[var(--theme-text-secondary)]">{description}</p></div>
            <div className="flex flex-wrap gap-1.5">{datasets.length>1 && <label className="sr-only" htmlFor={`metric-${id}`}>Chart metric</label>}{datasets.length>1 && <select id={`metric-${id}`} className={`${dashboardControlClass} max-w-full bg-[var(--theme-bg-card)]`} value={dataset?.id || ''} onChange={event=>setDatasetId(event.target.value)}>{datasets.map(item=><option key={item.id} value={item.id}>{item.label}{item.unit?` (${item.unit})`:''}</option>)}</select>}
                <div role="group" aria-label="Chart style" className="flex flex-wrap gap-1">{(['bar','horizontal','line','area','donut','radar'] as ChartMode[]).map(type=><button key={type} type="button" className={`${dashboardControlClass} ${mode===type?'bg-[var(--theme-bg-card)]':''}`} aria-pressed={mode===type} onClick={()=>setMode(type)}>{type==='donut'?'Donut':type[0].toUpperCase()+type.slice(1)}</button>)}</div>
            </div>
        </div>
        <p className="text-xs font-medium">{dataset?.label}{dataset?.unit?` · ${dataset.unit}`:''}</p>
        {!values.length ? <p role="status">No observed data is available for this chart.</p> : <div className="h-[160px] w-full min-w-0 sm:h-[190px]" role="img" aria-label={`${title}: ${dataset?.label}. Full values are available below.`}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width:600,height:190}}>
                {mode==='radar'? <RadarChart data={values} outerRadius="78%"><PolarGrid stroke="var(--chart-grid)"/><PolarAngleAxis dataKey="name" tick={{fill:'var(--theme-text-secondary)',fontSize:12}}/><PolarRadiusAxis tick={{fill:'var(--theme-text-secondary)',fontSize:10}}/><Radar dataKey="value" stroke={palette[0]} fill={palette[0]} fillOpacity={0.12} strokeWidth={2} {...animation}/>{tooltip}</RadarChart> : mode==='horizontal'? <BarChart data={values} layout="vertical" margin={{top:12,right:20,left:0,bottom:8}} accessibilityLayer><CartesianGrid horizontal={false} stroke="var(--chart-grid)" strokeDasharray="3 3"/><XAxis type="number" {...axis} tickFormatter={format}/><YAxis type="category" dataKey="name" width={110} {...axis}/>{tooltip}<Bar dataKey="value" fill={palette[0]} radius={[0,4,4,0]} maxBarSize={36} {...animation}/></BarChart> : mode==='donut'? <PieChart><Pie data={values} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="82%" paddingAngle={3} stroke="none" {...animation}>{values.map((point,index)=><Cell key={point.name} fill={palette[index%palette.length]} />)}</Pie>{tooltip}</PieChart> : mode==='bar'? <BarChart data={values} margin={{top:12,right:12,left:0,bottom:8}} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" /><XAxis dataKey="name" {...axis}/><YAxis {...axis} tickFormatter={format}/>{tooltip}<Bar dataKey="value" fill={palette[0]} radius={[4,4,0,0]} maxBarSize={72} {...animation}/></BarChart> : mode==='line'? <LineChart data={values} margin={{top:12,right:18,left:0,bottom:8}} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3"/><XAxis dataKey="name" {...axis}/><YAxis {...axis} tickFormatter={format}/>{tooltip}<Line type="monotone" dataKey="value" stroke={palette[0]} strokeWidth={2} dot={{r:3,fill:palette[0]}} activeDot={{r:5}} {...animation}/></LineChart> : <AreaChart data={values} margin={{top:12,right:18,left:0,bottom:8}} accessibilityLayer><CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3"/><XAxis dataKey="name" {...axis}/><YAxis {...axis} tickFormatter={format}/>{tooltip}<Area type="monotone" dataKey="value" stroke={palette[0]} strokeWidth={2} fill={palette[0]} fillOpacity={0.12} {...animation}/></AreaChart>}
            </ResponsiveContainer>
        </div>}
        {values.length>0 && values.every(point=>point.value===0) && <p className="text-sm text-[var(--theme-text-secondary)]">All recorded values are zero.</p>}
        {mode==='donut' && <ul aria-label="Chart legend" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">{values.map((point,index)=><li key={point.name} className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{background:palette[index%palette.length]}} aria-hidden="true"/>{point.name}: {point.value.toLocaleString()}</li>)}</ul>}
        <details className="text-sm"><summary className="min-h-11 cursor-pointer py-3 focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">View chart data</summary><div className="overflow-x-auto"><table className="w-full text-left"><caption className="sr-only">{title} — {dataset?.label}</caption><thead><tr><th scope="col" className="py-2 pr-4">Category</th><th scope="col" className="py-2">{dataset?.label}{dataset?.unit?` (${dataset.unit})`:''}</th></tr></thead><tbody>{values.map(point=><tr key={point.name} className="border-t border-[var(--theme-border)]"><th scope="row" className="py-2 pr-4 font-normal">{point.name}</th><td className="py-2 tabular-nums">{point.value.toLocaleString()}</td></tr>)}</tbody></table></div></details>
    </DashboardPanel>;
}
