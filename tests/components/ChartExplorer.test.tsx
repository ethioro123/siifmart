// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ChartExplorer } from '../../components/dashboard/shared/ChartExplorer';
vi.mock('recharts',()=>{
 const passthrough=({children}:{children?:React.ReactNode})=><div>{children}</div>;
 const empty=()=>null;return{ResponsiveContainer:passthrough,BarChart:passthrough,LineChart:passthrough,AreaChart:({children}:{children?:React.ReactNode})=><svg>{children}</svg>,PieChart:passthrough,RadarChart:passthrough,Bar:empty,Line:empty,Area:empty,Pie:passthrough,Cell:empty,CartesianGrid:empty,XAxis:empty,YAxis:empty,Tooltip:empty,Radar:empty,PolarGrid:empty,PolarAngleAxis:empty,PolarRadiusAxis:empty};
});
afterEach(cleanup);
it('offers six chart styles and an accessible data table without dashboard tabs',()=>{
 render(<ChartExplorer title="Operating picture" description="Observed categories" datasets={[{id:'jobs',label:'Jobs',values:[{name:'Receiving',value:3},{name:'Picking',value:5}]}]}/>);
 for(const label of ['Bar','Horizontal','Line','Area','Donut','Radar']){fireEvent.click(screen.getByRole('button',{name:label}));expect(screen.getByRole('button',{name:label}).getAttribute('aria-pressed')).toBe('true');}
 fireEvent.click(screen.getByText('View chart data'));expect(screen.getByRole('table')).toBeTruthy();expect(screen.getByText('Receiving')).toBeTruthy();expect(screen.queryByRole('tablist')).toBeNull();
});
it('changes metric data without fabricating missing values',()=>{
 render(<ChartExplorer title="Comparison" description="Observed data" datasets={[{id:'sales',label:'Sales',unit:'ETB',values:[{name:'Today',value:100}]},{id:'missing',label:'Unknown',values:[{name:'No evidence',value:NaN}]}]}/>);
 fireEvent.change(screen.getByRole('combobox',{name:'Chart metric'}),{target:{value:'missing'}});expect(screen.getByRole('status').textContent).toContain('No observed data');
});

it('preserves measured zeros instead of displaying an unexplained empty chart',()=>{
 render(<ChartExplorer title="Queues" description="Current queues" initialMode="donut" datasets={[{id:'work',label:'Work',values:[{name:'Receiving',value:0}]}]}/>);
 expect(screen.getByText('All recorded values are zero.')).toBeTruthy();
});
