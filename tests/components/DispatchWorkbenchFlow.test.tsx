// @vitest-environment jsdom
import React,{useState} from 'react';
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {DocksOutboundView} from '../../components/fulfillment/docks/DocksOutboundView';
import {DocksOutboundHistory} from '../../components/fulfillment/docks/DocksOutboundHistory';
import {OutboundJobModal} from '../../components/OutboundJobModal';
import {PartialDeliveryModal} from '../../components/fulfillment/drivers/PartialDeliveryModal';
import type {Site,User,WMSJob} from '../../types';

const m=vi.hoisted(()=>({update:vi.fn(),notify:vi.fn(),load:vi.fn(),label:vi.fn(),print:vi.fn(),online:vi.fn(), employees:[] as User[],history:[] as WMSJob[],getById:vi.fn()}));
const t=(key:string,params:Record<string,string|number>={})=>[key,...Object.values(params)].join(' ');
vi.mock('../../contexts/LanguageContext',()=>({useLanguage:()=>({t,language:'en'})}));
vi.mock('../../contexts/DataContext',()=>({useData:()=>({addNotification:m.notify,employees:m.employees})}));
vi.mock('../../components/fulfillment/FulfillmentContext',()=>({useFulfillment:()=>({historicalJobs:m.history,loadHistoricalJobs:m.load,historyHasMore:true,setActiveTab:vi.fn()})}));
vi.mock('../../services/wms-jobs.service',()=>({wmsJobsService:{update:m.update,getHistory:m.load,getById:m.getById}}));
vi.mock('../../utils/labels/PackLabelGenerator',()=>({generatePackLabelHTML:m.label}));
vi.mock('../../utils/printHelper',()=>({printHtmlContent:m.print}));
vi.mock('../../services/online-store.service',()=>({onlineStoreService:{getDeliveryDetails:m.online}}));
vi.mock('../../components/fulfillment/transfer/TransferVariancePanel',()=>({TransferVariancePanel:()=>null}));

const source={id:'origin',name:'Origin depot',country:'ET'} as Site;
const dest={id:'dest',name:'Destination shop',country:'ET',address:'10 Market Road'} as Site;
const dispatcher={id:'dispatcher',name:'Dispatch Saba',role:'dispatcher',siteId:source.id,email:'dispatch@example.test',status:'Active'} as User & {status:string};
const worker: User & { status: string } = {...dispatcher,id:'picker',name:'Picker Abel',role:'picker',email:'pick@example.test'};
const packer: User & { status: string } = {...dispatcher,id:'packer',name:'Packing Hana',role:'packer',email:'pack@example.test'};
const driver: User & { status: string } = {...dispatcher,id:'driver',name:'Driver Sam',role:'driver',email:'drive@example.test'};
const handedOff:WMSJob={id:'dispatch-id',countryCode:'ET',siteId:source.id,sourceSiteId:source.id,destSiteId:dest.id,type:'DISPATCH',status:'Pending',
 transferStatus:'Packed',priority:'Normal',location:'Dispatch Bay',jobNumber:'DSP100',orderRef:'ORDER100',items:1,assignedBy:packer.id,
 trackingNumber:'PACK-TRACK-123',packSecuritySealSerial:'SEAL-123',updatedAt:'2026-12-28T09:00:00Z',
 lineItems:[{sku:'ET-COFFEE',name:'Coffee',productId:'coffee',expectedQty:10,pickedQty:0,packedQty:0,status:'Pending'}]};
const shipped:WMSJob={...handedOff,assignedTo:driver.id,location:'In-Transit',status:'In-Progress',transferStatus:'Shipped',shippedAt:'2026-12-28T10:00:00Z'};
const arrived:WMSJob={...shipped,status:'Completed',transferStatus:'Partially Delivered',releasedBy:dispatcher.id,completedBy:driver.id,completedAt:'2026-12-28T12:00:00Z',updatedAt:'2026-12-28T13:00:00Z'};
const refresh=async()=>{};
beforeEach(()=>{m.employees=[dispatcher,packer,driver,worker];m.history=[];m.load.mockResolvedValue([]);m.label.mockResolvedValue('<html></html>');});
afterEach(()=>{cleanup();vi.resetAllMocks();vi.restoreAllMocks();});
function wrap(content:React.ReactNode){
 return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{content}</QueryClientProvider>);
}
function outbound(job:WMSJob=handedOff,user:User=dispatcher,close: () => void=vi.fn()){
 return <OutboundJobModal isOpen job={job} user={user} onClose={close} onRefresh={refresh} sites={[source,dest]} products={[]} activeTab="docks"/>;
}
function arrival(job:WMSJob=shipped,close: () => void=vi.fn()){
 return <PartialDeliveryModal isOpen job={job} user={driver} onClose={close} addNotification={m.notify} refreshData={refresh} sites={[source,dest]} products={[]} t={t}/>;
}
const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}));
const pick=async(label:RegExp,value:string)=>{fireEvent.change(screen.getByLabelText(label),{target:{value}});await waitFor(()=>expect(screen.getByLabelText<HTMLSelectElement>(label).value).toBe(value));};

function Workbench(){
 const [job,setJob]=useState(handedOff);
 const [selected,setSelected]=useState<WMSJob|null>(null);
 const [user,setUser]=useState<User>(dispatcher);
 const [mode,setMode]=useState<'Process'|'History'>('Process');
 m.update.mockImplementation(async(id:string,updates:Partial<WMSJob>,timestamp:string)=>{
   expect(id).toBe(job.id);expect(timestamp).toBe(job.updatedAt);
   const saved={...job,...updates,updatedAt:new Date(new Date(job.updatedAt!).getTime()+1000).toISOString()};
   if (updates.transferStatus==='Shipped') Object.assign(saved,{releasedBy:user.id,shippedAt:shipped.shippedAt});
   if (updates.status==='Completed') Object.assign(saved,{completedBy:user.id,completedAt:arrived.completedAt});
   setJob(saved);return saved;
 });
 m.load.mockResolvedValue(job.status==='Completed'?[job]:[]);
 return <>
  <button onClick={()=>setUser(driver)}>Switch to driver</button>
  <button onClick={()=>setMode('History')}>Show history</button>
  <DocksOutboundView jobs={[job]} user={user} sites={[source,dest]} activeSite={source} employees={[driver,packer,worker,dispatcher]}
   setSelectedJob={setSelected} setIsDetailsOpen={()=>{}} formatJobId={j=>j.jobNumber||''} viewMode={mode} refreshData={refresh} addNotification={m.notify}/>
  {selected&&outbound(selected,user,()=>setSelected(null))}
 </>;
}

it('stages a handed-off pack, assigns driver, releases, records a partial arrival, and reopens History',async()=>{
 wrap(<Workbench/>);
 expect(screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.docks.releaseShipment'}).disabled).toBe(true);
 await pick(/warehouse.docks.loadingBayFor/,'D2');
 await pick(/warehouse.docks.driverFor/,driver.id);
 await waitFor(()=>expect(screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.docks.releaseShipment'}).disabled).toBe(false));
 click('warehouse.docks.releaseShipment');
 const shipment=await screen.findByRole('button',{name:/#DSP100/});
 click('Switch to driver');
 fireEvent.click(shipment);
 click('Record arrival');
 const quantity=screen.getByRole('spinbutton');
 fireEvent.change(quantity,{target:{value:'6'}});
 click('warehouse.driverHub.next');
 click(/warehouse.driverHub.rejectReasonDamaged/);
 fireEvent.change(screen.getByRole('textbox',{name:'warehouse.driverHub.driverNotes'}),{target:{value:'Four bags damaged'}});
 click('warehouse.driverHub.confirmPartialDelivery');
 await screen.findByText('warehouse.driverHub.arrivalRecordedTitle');
 expect(m.update).toHaveBeenLastCalledWith(handedOff.id,expect.objectContaining({status:'Completed',transferStatus:'Partially Delivered',lineItems:[expect.objectContaining({deliveredQty:6,undeliveredQty:4})]}),expect.any(String));
 expect(m.update.mock.lastCall?.[1]).not.toHaveProperty('receivedAt');
 click('warehouse.driverHub.done');
 click('Show history');
 await screen.findByRole('button',{name:'DSP100'});
 const history=screen.getByRole('table');
 expect(within(history).getByText('warehouse.docks.statusPartialArrival')).toBeTruthy();
 expect(within(history).getByText('Dispatch Saba')).toBeTruthy();
 expect(within(history).getAllByText('Driver Sam').length).toBeGreaterThan(0);
 expect([...history.querySelectorAll('time')].map(node=>node.getAttribute('datetime'))).toEqual([arrived.completedAt,shipped.shippedAt]);
 click('DSP100');
 expect(screen.getByRole('dialog',{name:'DSP100'})).toBeTruthy();
});

it('exposes shipment details and manifest as keyboard-accessible controls',()=>{
 wrap(outbound());
 expect(screen.getByRole('dialog',{name:'DSP100'})).toBeTruthy();
 const manifest=screen.getByRole('button',{name:/warehouse.docks.shipmentManifest/});
 expect(manifest.getAttribute('aria-expanded')).toBe('false');
 fireEvent.click(manifest);
 expect(manifest.getAttribute('aria-expanded')).toBe('true');
 expect(screen.getByText('Coffee')).toBeTruthy();
});

it('reprints the saved tracking label with the real manifest quantity and shows the recorded seal',async()=>{
 wrap(outbound());
 expect(screen.getByText('PACK-TRACK-123')).toBeTruthy();
 expect(screen.getByText(/SEAL-123/)).toBeTruthy();
 click('warehouse.reprintPackLabel');
 await waitFor(()=>expect(m.print).toHaveBeenCalledOnce());
 expect(m.label).toHaveBeenCalledWith(expect.objectContaining({trackingNumber:'PACK-TRACK-123',
  specialHandling:{securitySeal:true},lineItems:[expect.objectContaining({quantity:'10 pk'})]}),expect.anything());
});

it('requires the actual quantity, then blocks dismissal while the arrival write is pending',async()=>{
 let settle!:()=>void;
 const close=vi.fn();
 m.update.mockImplementation(()=>new Promise<void>(resolve=>{settle=resolve;}));
 wrap(arrival(shipped,close));
 const quantity=screen.getByRole<HTMLInputElement>('spinbutton');
 expect(quantity.value).toBe('');
 const confirm=screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.driverHub.confirmArrival'});
 expect(confirm.disabled).toBe(true);
 fireEvent.change(quantity,{target:{value:'10'}});
 fireEvent.click(confirm);
 await waitFor(()=>expect(m.update).toHaveBeenCalledOnce());
 expect(screen.getByRole('dialog',{name:'warehouse.driverHub.confirmArrival'})).toBeTruthy();
 click('warehouse.driverHub.close');
 expect(close).not.toHaveBeenCalled();
 await act(async()=>settle());
});

it('blocks over-delivery before submit and accepts explicit fractional and zero quantities',()=>{
 wrap(arrival());
 const quantity=screen.getByRole('spinbutton');
 fireEvent.change(quantity,{target:{value:'11'}});
 expect(screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.driverHub.confirmArrival'}).disabled).toBe(true);
 expect(m.update).not.toHaveBeenCalled();
 fireEvent.change(quantity,{target:{value:'0.25'}});
 click('warehouse.driverHub.next');
 const confirm=screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.driverHub.confirmPartialDelivery'});
 expect(confirm.disabled).toBe(true);
 click('warehouse.driverHub.back');
 fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'0'}});
 expect(screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.driverHub.next'}).disabled).toBe(false);
});

it('shows separate release and arrival evidence and searches by the saved tracking number',()=>{
 wrap(<DocksOutboundHistory jobs={[arrived]} sites={[source,dest]} employees={[dispatcher,driver,packer]}
  setSelectedJob={vi.fn()} setIsDetailsOpen={vi.fn()} formatJobId={j=>j.jobNumber||''}/>);
 const table=screen.getByRole('table');
 expect(within(table).getByText('warehouse.docks.releasedEvidence')).toBeTruthy();
 expect(within(table).getByText(/Dispatch Saba/)).toBeTruthy();
 expect(within(table).queryByText(/Packing Hana/)).toBeNull();
 expect(within(table).getByText('warehouse.docks.statusPartialArrival')).toBeTruthy();
 fireEvent.change(screen.getByRole('textbox'),{target:{value:'PACK-TRACK-123'}});
 expect(within(table).getByRole('button',{name:'DSP100'})).toBeTruthy();
});

it('loads scoped Dispatch history rather than using the shared all-job page',async()=>{
 m.history=Array.from({length:25},(_,i)=>({...arrived,type:'PUTAWAY',id:String(i)}));
 m.load.mockResolvedValue([arrived]);
 wrap(<DocksOutboundView jobs={[]} user={dispatcher} sites={[source,dest]} activeSite={source} employees={[driver]}
   setSelectedJob={vi.fn()} setIsDetailsOpen={vi.fn()} formatJobId={j=>j.jobNumber||''} viewMode="History" refreshData={refresh} addNotification={m.notify}/>);
 await screen.findByRole('button',{name:'DSP100'});
 expect(m.load).toHaveBeenCalledExactlyOnceWith(source.id,25,undefined,'ET','DISPATCH',0);
});

it('opens directions using the recorded destination address',()=>{
 const open=vi.spyOn(window,'open').mockReturnValue(null);
 wrap(outbound(shipped,driver));
 click('Open Maps');
 expect(open).toHaveBeenCalledWith(expect.stringContaining('10%20Market%20Road'),'_blank','noopener,noreferrer');
});

it('uses a saved external carrier without assigning an internal driver',async()=>{
 const external:WMSJob={...handedOff,deliveryMethod:'External',location:'Dock D2'};
 function External(){
  const [value,setValue]=useState(external);
  m.update.mockImplementation(async(_,updates)=>{setValue({...value,...updates});return {...value,...updates};});
  return <DocksOutboundView jobs={[value]} user={dispatcher} sites={[source,dest]} activeSite={source} employees={[driver]}
    setSelectedJob={vi.fn()} setIsDetailsOpen={vi.fn()} formatJobId={j=>j.jobNumber||''} viewMode="Process" refreshData={refresh} addNotification={m.notify}/>;
 }
 wrap(<External/>);
 expect(screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.docks.releaseShipment'}).disabled).toBe(true);
 fireEvent.change(screen.getByLabelText(/warehouse.docks.carrierFor/),{target:{value:'Regional Parcel'}});
 click('warehouse.docks.save');
 await waitFor(()=>expect(screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.docks.releaseShipment'}).disabled).toBe(false));
 click('warehouse.docks.releaseShipment');
 await waitFor(()=>expect(m.update).toHaveBeenCalledTimes(2));
 expect(m.update.mock.calls[0][1]).toEqual({externalCarrierName:'Regional Parcel'});
 expect(m.update.mock.calls[1][1]).toMatchObject({transferStatus:'Shipped'});
 expect(m.update.mock.calls[1][1]).not.toHaveProperty('assignedTo');
});

it('totals shipment quantities across manifest lines',()=>{
 const job={...handedOff,items:2,lineItems:[handedOff.lineItems[0],{...handedOff.lineItems[0],sku:'ET-BEANS'}]};
 wrap(outbound(job));
 expect(screen.getAllByText('20 warehouse.driverHub.units').length).toBeGreaterThan(0);
});

it('exposes no dispatcher-specific route to departure for the assigned driver before release',()=>{
 wrap(outbound({...handedOff,assignedTo:driver.id,location:'Dock D2'},driver));
 expect(screen.queryByRole('button',{name:'Release shipment'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Record arrival'})).toBeNull();
 expect(screen.getByText('Awaiting dispatch release from the outbound dock.')).toBeTruthy();
});

it('keeps release details open while the shipment is still saving',async()=>{
 let settle!:()=>void; const close=vi.fn();
 m.update.mockImplementation(()=>new Promise<void>(resolve=>{settle=resolve;}));
 wrap(outbound({...handedOff,assignedTo:driver.id,location:'Dock D2'},dispatcher,close));
 click('Release shipment');
 await waitFor(()=>expect(m.update).toHaveBeenCalledOnce());
 fireEvent.click(screen.getAllByRole('button',{name:'warehouse.dismiss'})[0]);
 expect(close).not.toHaveBeenCalled();
 await act(async()=>settle());
});

it('returns to shipment details when the driver backs out of arrival',()=>{
 const close=vi.fn();
 wrap(outbound(shipped,driver,close));
 click('Record arrival');
 click('warehouse.driverHub.cancel');
 expect(close).not.toHaveBeenCalled();
 expect(screen.getByRole('dialog',{name:'DSP100'})).toBeTruthy();
});
