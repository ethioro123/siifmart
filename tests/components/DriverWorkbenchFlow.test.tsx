// @vitest-environment jsdom
import React,{useState} from 'react';
import {MemoryRouter} from 'react-router-dom';
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {DriverTab} from '../../components/fulfillment/DriverTab';
import {DriverScanner} from '../../components/fulfillment/drivers/DriverScanner';
import {IncidentReportModal} from '../../components/fulfillment/drivers/IncidentReportModal';
import {DriversHistory} from '../../components/fulfillment/drivers/DriversHistory';
import type {Site,User,WMSJob} from '../../types';

const m=vi.hoisted(()=>({update:vi.fn(),notify:vi.fn(),create:vi.fn(),load:vi.fn(),request:vi.fn(),getDelivery:vi.fn(),signOut:vi.fn(),rpc:vi.fn(),getDetails:vi.fn()}));
const t=(key:string)=>key;
const source={id:'origin',name:'Origin depot',country:'ET'} as Site;
const dest={id:'dest',name:'Destination shop',country:'ET',address:'10 Market Road'} as Site;
const driver={id:'driver-user',employeeId:'driver-emp',name:'Driver Sam',role:'driver',siteId:source.id,email:'drive@example.test',avatar:'',title:'Driver',status:'Active'} as User & {status:string};
const emp={...driver,id:'driver-emp'};
const manager:User={...driver,id:'manager',name:'Manager Asa',role:'warehouse_manager'};
const other:User={...driver,id:'other-driver',name:'Driver Other'};
const released:WMSJob={id:'direction-1',countryCode:'ET',siteId:source.id,sourceSiteId:source.id,destSiteId:dest.id,type:'DISPATCH',status:'In-Progress',
 transferStatus:'Shipped',priority:'Normal',location:'In-Transit',jobNumber:'DRV101',orderRef:'ORDER101',items:1,assignedTo:emp.id,releasedBy:manager.id,
 trackingNumber:'TRACK-101',packSecuritySealSerial:'SEAL-123',shippedAt:'2026-12-28T09:00:00Z',updatedAt:'2026-12-28T09:05:00Z',
 lineItems:[{sku:'ET-COFFEE',name:'Coffee',productId:'coffee',expectedQty:10,pickedQty:0,packedQty:0,status:'Pending'}]};
const arrived:WMSJob={...released,status:'Completed',transferStatus:'Partially Delivered',completedBy:emp.id,completedAt:'2026-12-28T10:00:00Z',
 updatedAt:'2026-12-28T15:00:00Z',lineItems:[{...released.lineItems[0],deliveredQty:6,undeliveredQty:4}]};
vi.mock('../../contexts/LanguageContext',()=>({useLanguage:()=>({t,language:'en'})}));
vi.mock('../../contexts/DataContext',()=>({useData:()=>({addNotification:m.notify,employees:[emp,manager]})}));
vi.mock('../../services/wms-jobs.service',()=>({wmsJobsService:{update:m.update,getHistory:m.load,getById:m.getDetails}}));
vi.mock('../../services/supabase.service',()=>({inventoryRequestsService:{}}));
vi.mock('../../lib/supabase',()=>({supabase:{rpc:m.rpc}}));
vi.mock('../../services/auth.service',()=>({authService:{signOut:m.signOut}}));
vi.mock('../../services/online-store.service',()=>({onlineStoreService:{getDeliveryDetails:m.getDelivery}}));
vi.mock('../../hooks/useInventoryRequestMutations',()=>({
 useCreateInventoryRequestMutation:()=>({mutateAsync:m.request}),
 useCreateReceivingReturnBatchMutation:()=>({mutateAsync:vi.fn()})
}));
vi.mock('../../components/fulfillment/transfer/TransferVariancePanel',()=>({TransferVariancePanel:()=>null}));
const refresh=async()=>{};
beforeEach(()=>{
 m.request.mockResolvedValue({});
 m.load.mockResolvedValue([]);
 m.getDetails.mockResolvedValue(arrived);
});
afterEach(()=>{cleanup();vi.resetAllMocks();vi.restoreAllMocks();vi.useRealTimers();});
const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}));
function wrap(child:React.ReactNode){
 return render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{child}</QueryClientProvider></MemoryRouter>);
}
function Workbench({initial=[released],employees=[emp,manager]}:{initial?:WMSJob[];employees?:User[]}){
 const [jobs,setJobs]=useState(initial),[selected,setSelected]=useState<WMSJob|null>(null),[open,setOpen]=useState(false);
 m.update.mockImplementation(async(id:string,patch:Partial<WMSJob>)=>{
  const previous=jobs.find(job=>job.id===id)!;
  const saved={...previous,...patch,completedBy:emp.id,completedAt:arrived.completedAt};
  setJobs(old=>old.map(job=>job.id===id?saved:job));return saved;
 });
 m.load.mockResolvedValue(jobs.filter(job=>job.status==='Completed' && job.type==='DISPATCH'));
 return <DriverTab filteredJobs={jobs.filter(job=>job.status!=='Completed')} historicalJobs={jobs.filter(job=>job.status==='Completed')}
  jobs={jobs} user={driver} activeSite={source} employees={employees} sites={[source,dest]} products={[]}
  isSubmitting={false} setIsSubmitting={()=>{}} refreshData={refresh} setSelectedJob={setSelected} selectedJob={selected}
  setIsDetailsOpen={setOpen} isDetailsOpen={open} resolveOrderRef={ref=>ref||''} addNotification={m.notify}
  wmsJobsService={{update:m.update}} addProduct={vi.fn()} t={t} loadHistoricalJobs={m.load}/>;
}
function history(job:WMSJob=arrived){
 return <DriversHistory t={t} historicalJobs={[job]} sites={[source,dest]} employees={[emp,manager]} resolveOrderRef={ref=>ref||''}
   setSelectedJob={vi.fn()} setIsDetailsOpen={vi.fn()} products={[]} user={driver} addNotification={m.notify}
  />;
}
it('opens an assigned released shipment by tracking number, records actual delivered quantities and reopens the history record',async()=>{
 wrap(<Workbench initial={[released,{...released,id:'other',jobNumber:'OTHER1',trackingNumber:'TRACK-OTH',assignedTo:other.id}]}/>);
 click('warehouse.driverHub.scan');
 const scan=screen.getByLabelText('warehouse.driverHub.shipmentOrTrackingCode');
 fireEvent.change(scan,{target:{value:'TRACK-OTH'}});
 click('warehouse.driverHub.openManifest');
 expect(screen.getByRole('alert')).toBeTruthy();
 fireEvent.change(scan,{target:{value:'TRACK-101'}});
 click('warehouse.driverHub.openManifest');
 const details=within(screen.getByRole('dialog',{name:'DRV101'}));
 expect(details.getByText(/SEAL-123/)).toBeTruthy();
 expect(m.update).not.toHaveBeenCalled();
 fireEvent.click(details.getByRole('button',{name:'Record arrival'}));
 const quantity=screen.getByRole<HTMLInputElement>('spinbutton');
 expect(quantity.value).toBe('');
 fireEvent.change(quantity,{target:{value:'6'}});
 click('warehouse.driverHub.next');
 click(/warehouse.driverHub.rejectReasonDamaged/);
 click('warehouse.driverHub.confirmPartialDelivery');
 await screen.findByText('warehouse.driverHub.arrivalRecordedTitle');
 expect(m.update).toHaveBeenCalledExactlyOnceWith(released.id,expect.objectContaining({
  transferStatus:'Partially Delivered',lineItems:[expect.objectContaining({deliveredQty:6,undeliveredQty:4})]
 }),released.updatedAt);
 expect(m.update.mock.lastCall?.[1]).not.toHaveProperty('receivedAt');
 click('warehouse.driverHub.done');
 click(/warehouse\.(driverHub\.)?history/i);
 fireEvent.click(await screen.findByRole('button',{name:'#DRV101'}));
 expect(screen.getByRole('dialog',{name:'DRV101'})).toBeTruthy();
});

it('asks which shipment to open when tracking is shared',()=>{
 const choose=vi.fn();
 wrap(<DriverScanner jobs={[released,{...released,id:'second',jobNumber:'DRV102'}]} onClose={vi.fn()} onSelect={choose}/>);
 fireEvent.change(screen.getByLabelText('warehouse.driverHub.shipmentOrTrackingCode'),{target:{value:'TRACK-101'}});
 click('warehouse.driverHub.openManifest');
 expect(choose).not.toHaveBeenCalled();
 click(/DRV102/);
 expect(choose).toHaveBeenCalledWith(expect.objectContaining({id:'second'}));
});

it('dismisses the scanner on Escape',()=>{
 const close=vi.fn();
 wrap(<DriverScanner jobs={[released]} onClose={close} onSelect={vi.fn()}/>);
 const input=screen.getByLabelText('warehouse.driverHub.shipmentOrTrackingCode');
 input.focus();
 fireEvent.keyDown(input,{key:'Escape'});
 expect(close).toHaveBeenCalledOnce();
});

it('allows pre-release manifest review and keeps arrival unavailable',()=>{
 wrap(<Workbench initial={[{...released,status:'Pending',transferStatus:'Packed',location:'Dispatch Bay'}]}/>);
 expect(screen.queryByRole('button',{name:'warehouse.driverHub.recordArrival'})).toBeNull();
 click('warehouse.driverHub.docs');
 const detail=within(screen.getByRole('dialog',{name:'DRV101'}));
 expect(detail.getByText('Awaiting dispatch release from the outbound dock.')).toBeTruthy();
 expect(detail.queryByRole('button',{name:'Record arrival'})).toBeNull();
 expect(m.update).not.toHaveBeenCalled();
});

it('labels a partial arrival accurately and uses only recorded time and identity',()=>{
 wrap(history());
 expect(screen.getByText(/Driver Sam/)).toBeTruthy();
 expect(screen.getByText((_,node)=>node?.tagName==='TIME'&&node.getAttribute('datetime')===arrived.completedAt)).toBeTruthy();
 expect(screen.getByText('warehouse.docks.statusPartialArrival')).toBeTruthy();
 expect(screen.getByRole('button',{name:'#DRV101'})).toBeTruthy();
 fireEvent.change(screen.getByLabelText('warehouse.driverHub.searchHistory'),{target:{value:'TRACK-101'}});
 expect(screen.getByRole('button',{name:'#DRV101'})).toBeTruthy();
});

it('offers only the undelivered stock and uses the pending return RPC',async()=>{
 m.rpc.mockResolvedValue({data:{saved:true,requestIds:['70000000-0000-4000-8000-000000000010']},error:null});
 wrap(history({...arrived,id:'70000000-0000-4000-8000-000000000011'}));
 click('warehouse.driverHub.return');
 fireEvent.click(await screen.findByRole('checkbox',{name:'warehouse.selectItem: Coffee'}));
 const quantity=screen.getByRole<HTMLInputElement>('spinbutton');
 expect(quantity.value).toBe('4');
 fireEvent.change(quantity,{target:{value:'4.25'}});
 expect(screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.reviewCountButton'}).disabled).toBe(true);
 fireEvent.change(quantity,{target:{value:'3.75'}});
 click('warehouse.reviewCountButton');
 click('warehouse.submitForApprovalButton');
 await waitFor(()=>expect(m.rpc).toHaveBeenCalledExactlyOnceWith('submit_pick_adjustment_requests',expect.objectContaining({
  p_job:'70000000-0000-4000-8000-000000000011',p_kind:'return',p_lines:[expect.objectContaining({index:0,quantity:3.75})]
 })));
 expect(m.update).not.toHaveBeenCalled();
 expect(m.request).not.toHaveBeenCalled();
});

it('hides return against full arrivals and leaves missing completion evidence unrecorded',()=>{
 wrap(history({...arrived,transferStatus:'Delivered',completedBy:undefined,completedAt:undefined}));
 expect(screen.getByText('warehouse.completionTimeUnrecorded')).toBeTruthy();
 expect(screen.queryByText(/Driver Sam/)).toBeNull();
 expect(screen.queryByRole('button',{name:'warehouse.driverHub.return'})).toBeNull();
});

it('keeps the incident dialog open while saving',async()=>{
 let settle!:()=>void;
 const report=vi.fn(()=>new Promise<void>(resolve=>{settle=resolve;}));
 const close=vi.fn();
 wrap(<IncidentReportModal isOpen t={t} onClose={close} activeJob={released} user={driver} onReport={report}/>);
 expect(screen.getByRole('dialog',{name:'warehouse.driverHub.report'})).toBeTruthy();
 fireEvent.change(screen.getByLabelText('warehouse.driverHub.incidentIntel'),{target:{value:'Road blocked'}});
 click('warehouse.driverHub.transmitReport');
 expect(report).toHaveBeenCalledWith(expect.objectContaining({jobId:released.id,description:'Road blocked'}));
 click('warehouse.driverHub.close');
 expect(close).not.toHaveBeenCalled();
 await act(async()=>settle());
 click('warehouse.driverHub.done');
 expect(close).toHaveBeenCalledOnce();
});

it('saves a driver incident even if the local roster lacks a manager',async()=>{
 m.rpc.mockImplementation(async(_name,args)=>({data:{id:args.p_request,routed:false},error:null}));
 wrap(<Workbench employees={[emp]}/>);
 click('warehouse.driverHub.report');
 fireEvent.change(screen.getByLabelText('warehouse.driverHub.incidentIntel'),{target:{value:'Road blocked'}});
 click('warehouse.driverHub.transmitReport');
 await screen.findByText('warehouse.driverHub.reportLogged');
 expect(m.rpc).toHaveBeenCalledExactlyOnceWith('submit_driver_incident',expect.objectContaining({
  p_job:released.id,p_type:'Traffic / Delay',p_description:'Road blocked'
 }));
 expect(m.notify).toHaveBeenCalledWith('success','warehouse.driverHub.incidentQueued');
});

it('preserves the incident draft and request ID after an unconfirmed save',async()=>{
 m.rpc.mockResolvedValueOnce({data:null,error:new Error('Timed out')});
 m.rpc.mockImplementationOnce(async(_name,args)=>({data:{id:args.p_request,routed:true},error:null}));
 wrap(<Workbench/>);
 click('warehouse.driverHub.report');
 const note=screen.getByLabelText<HTMLTextAreaElement>('warehouse.driverHub.incidentIntel');
 fireEvent.change(note,{target:{value:'Road blocked'}});
 click('warehouse.driverHub.transmitReport');
 expect(await screen.findByRole('alert')).toHaveTextContent('warehouse.driverHub.incidentUnconfirmed');
 expect(note.value).toBe('Road blocked');
 click('warehouse.driverHub.transmitReport');
 await screen.findByText('warehouse.driverHub.reportLogged');
 expect(m.rpc.mock.calls[0][1].p_request).toBe(m.rpc.mock.calls[1][1].p_request);
 expect(m.notify).toHaveBeenCalledWith('success','warehouse.driverHub.incidentAssigned');
});

it('allows the driver to cancel the inline end-shift confirmation without signing out',()=>{
 wrap(<Workbench/>);
 click('warehouse.driverHub.finish');
 expect(screen.getByRole('alertdialog',{name:'warehouse.driverHub.confirmSignOut'})).toBeTruthy();
 click('warehouse.driverHub.cancel');
 expect(screen.queryByRole('alertdialog',{name:'warehouse.driverHub.confirmSignOut'})).toBeNull();
 expect(m.signOut).not.toHaveBeenCalled();
});

it('lets the driver select the shipment from Docs when several are assigned',()=>{
 wrap(<Workbench initial={[released,{...released,id:'second',jobNumber:'DRV102',trackingNumber:'TRACK-102'}]}/>);
 click('warehouse.driverHub.docs');
 expect(screen.queryByRole('dialog',{name:'DRV101'})).toBeNull();
 click(/DRV102/);
 expect(screen.getByRole('dialog',{name:'DRV102'})).toBeTruthy();
});

it('uses the employee ID on the driver session when the roster is unavailable',()=>{
 wrap(<Workbench employees={[manager]}/>);
 expect(screen.getByRole('button',{name:'warehouse.driverHub.recordArrival'})).toBeTruthy();
 click('warehouse.driverHub.scan');
 fireEvent.change(screen.getByLabelText('warehouse.driverHub.shipmentOrTrackingCode'),{target:{value:'TRACK-101'}});
 click('warehouse.driverHub.openManifest');
 expect(screen.getByRole('dialog',{name:'DRV101'})).toBeTruthy();
});

it('requests Driver history by site, country and employee',async()=>{
 const other=Array.from({length:25},(_,index)=>({...arrived,id:String(index),type:'PACK' as const}));
 wrap(<Workbench initial={other}/>);
 click('warehouse.driverHub.history');
 await waitFor(()=>expect(m.load).toHaveBeenCalledExactlyOnceWith(source.id,25,emp.id,'ET','DRIVER',0));
 expect(await screen.findByText('warehouse.driverHub.logEmpty')).toBeTruthy();
 expect(screen.queryByRole('button',{name:/historyMore|Next Page/})).toBeNull();
});
