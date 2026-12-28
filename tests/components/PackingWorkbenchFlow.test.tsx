// @vitest-environment jsdom
import React, {useState} from 'react';
import {cleanup, fireEvent, render, screen, waitFor, within, act, renderHook} from '@testing-library/react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {PackTab} from '../../components/fulfillment/PackTab';
import {PackJobModal} from '../../components/fulfillment/pack/PackJobModal';
import {PackScanner} from '../../components/fulfillment/pack/PackScanner';
import {PackDiscrepancyModal} from '../../components/fulfillment/pack/PackDiscrepancyModal';
import {PackHistory} from '../../components/fulfillment/pack/PackHistory';
import {PackDetailsModal} from '../../components/fulfillment/pack/PackDetailsModal';
import {PackRecoveryLookup} from '../../components/fulfillment/pack/components/PackRecoveryLookup';
import {ReturnToWarehouseModal} from '../../components/fulfillment/returns/ReturnToWarehouseModal';
import {useCompletePackJob} from '../../hooks/useCompletePackJob';
import {usePackLabelPrint} from '../../components/fulfillment/pack/hooks/usePackLabelPrint';
import type {Employee,JobItem,PackParcelEvidence,Product,Site,User,WMSJob} from '../../types';

const m = vi.hoisted(() => ({
 context: {} as Record<string,unknown>, settings: {} as Record<string,unknown>, update: vi.fn(), notify: vi.fn(),
 loadHistory: vi.fn(), rpc: vi.fn(), resolve: vi.fn(), report: vi.fn(), request: vi.fn(), print: vi.fn(), label: vi.fn(),
 findCompleted: vi.fn(), getDetails: vi.fn(), store: {} as Record<string,unknown>
}));
const t = (key:string,params:Record<string,string|number>={}) => [key,...Object.values(params)].join(' ');
vi.mock('../../contexts/LanguageContext',()=>({useLanguage:()=>({t})}));
vi.mock('../../contexts/DataContext',()=>({useData:()=>({settings:m.settings,effectiveCountry:'ET'})}));
vi.mock('../../contexts/CentralStore',()=>({useStore:()=>m.store}));
vi.mock('../../components/fulfillment/FulfillmentContext',()=>({useFulfillment:()=>m.context}));
vi.mock('../../components/fulfillment/ItemAttributeBadges',()=>({ItemAttributeBadges:()=>null}));
vi.mock('../../services/supabase.service',()=>({wmsJobsService:{update:m.update},inventoryRequestsService:{}}));
vi.mock('../../services/wms-jobs.service',()=>({wmsJobsService:{getHistory:m.loadHistory,getById:m.getDetails}}));
vi.mock('../../lib/supabase',()=>({supabase:{rpc:m.rpc,from:()=>m.findCompleted()}}));
vi.mock('../../hooks/useInventoryRequestMutations',()=>({
 useCreateInventoryRequestMutation:()=>({mutateAsync:m.request}),
 useCreateReceivingReturnBatchMutation:()=>({mutateAsync:vi.fn()})
}));
vi.mock('../../hooks/useFloorDiscrepancies',()=>({useFloorDiscrepancies:()=>({
 history:{data:[],isSuccess:true},report:{mutateAsync:m.report},resolve:{mutateAsync:m.resolve}
})}));
vi.mock('../../utils/audioUtils',()=>({playBeep:()=>undefined}));
vi.mock('../../utils/printHelper',()=>({printHtmlContent:m.print}));
vi.mock('../../utils/labels/PackLabelGenerator',()=>({generatePackLabelHTML:m.label}));
vi.mock('../../services/online-store.service',()=>({onlineStoreService:{getDeliveryDetails:vi.fn()}}));

const id='70000000-0000-4000-8000-000000000010';
const dispatchId='70000000-0000-4000-8000-000000000011';
const site={id:'70000000-0000-4000-8000-000000000001',name:'Warehouse',country:'ET'} as Site;
const worker={id:'70000000-0000-4000-8000-000000000002',role:'packer',name:'Packer Hana',siteId:site.id} as User;
const handoff:JobItem={productId:'coffee',name:'Coffee',sku:'ET-COFFEE',expectedQty:2,pickedQty:2,packedQty:0,packed:false,status:'Pending'};
const product={id:handoff.productId,name:handoff.name,sku:handoff.sku,barcode:'1234567890123',siteId:site.id,unit:'PACK',category:'Pantry'} as Product;
const job:WMSJob={id,siteId:site.id,countryCode:'ET',jobNumber:'PK3001',orderRef:'ORDER-1',type:'PACK',priority:'Normal',assignedTo:worker.id,status:'Pending',location:'Packing Station 1',items:1,lineItems:[handoff],trackingNumber:'TRACK-1'};
const time='2026-12-27T10:15:00Z';
const finished:WMSJob={...job,status:'Completed',completedAt:time,completedBy:worker.id,lineItems:[{...handoff,packedQty:2,packed:true,status:'Completed'}]};
const employee={id:worker.id,name:worker.name} as Employee;
const wrap=(children:React.ReactNode,client=new QueryClient({defaultOptions:{queries:{retry:false}}}))=>render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
const pickButton=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const row=(j:WMSJob)=>({...j,site_id:j.siteId,country_code:j.countryCode,line_items:j.lineItems,job_number:j.jobNumber,assigned_to:j.assignedTo,completed_by:j.completedBy,completed_at:j.completedAt,order_ref:j.orderRef,tracking_number:j.trackingNumber});

beforeEach(()=>{
 let n=100000; vi.spyOn(Date,'now').mockImplementation(()=>n+=1000);
 vi.stubGlobal('matchMedia',vi.fn(()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
 m.settings={};
 m.store={user:worker};
 m.update.mockResolvedValue(undefined);
 m.request.mockResolvedValue({});
 m.label.mockResolvedValue('<html></html>');
 m.report.mockResolvedValue({});
 m.loadHistory.mockResolvedValue([]);
 m.getDetails.mockResolvedValue(finished);
 m.context={
  activeSite:site,filteredJobs:[job],jobs:[job],historicalJobs:[finished],sites:[site],
  products:[product],filteredProducts:[product],employees:[employee],user:worker,wmsJobsService:{update:m.update},
  formatJobId:(j:WMSJob)=>j.jobNumber,resolveOrderRef:(s:string)=>s,addNotification:m.notify,t,generateTrackingNumber:()=> 'NEW-TRACK',
  loadHistoricalJobs:m.loadHistory,refreshData:vi.fn().mockResolvedValue(undefined),setEarnedPoints:vi.fn(),setShowPointsPopup:vi.fn()
 };
});
afterEach(()=>{cleanup(); vi.restoreAllMocks();vi.unstubAllGlobals();vi.resetAllMocks();});

const scan=async(label:string,value:string)=>{
 const input=screen.getByLabelText(label);
 fireEvent.change(input,{target:{value}});
 await act(async()=>{ if (label==='warehouse.scanPrompt') fireEvent.keyDown(input,{key:'Enter'}); else fireEvent.submit(input.closest('form')!); });
};

function Workbench({client}:{client:QueryClient}){
 const [jobs,setJobs]=useState([job]);
 const completeJob=useCompletePackJob({setJobs,queryClient:client,addNotification:m.notify});
 Object.assign(m.context,{jobs,filteredJobs:jobs,historicalJobs:jobs.filter(j=>j.type==='PACK'&&j.status==='Completed'),
  completeJob:(jobId:string,_employee:string,_skip:boolean,_items:JobItem[],_timestamp:string|undefined,parcel:PackParcelEvidence)=>completeJob(jobId,parcel),
  updateJobItem:async(jobId:string,index:number,status:JobItem['status'],quantity:number,unused:undefined,extra:Partial<JobItem>)=>{
   expect(jobId).toBe(id);expect(index).toBe(0);expect(quantity).toBe(2);
   setJobs(old=>old.map(j=>({...j,lineItems:[{...j.lineItems[0],status,...extra}]})));
  }
 });
 return <PackTab/>;
}
it('runs the Packing queue through scan, carton, weigh, label, dispatch, success and recorded History',async()=>{
 m.settings={requirePackCartonWeight:true,requirePackSecuritySeal:true};
 m.context.resolveOrderRef=(ref:string)=>ref && `DISPLAY-${ref}`;
 m.rpc.mockImplementation(async name => ({
  error:null, data:name==='start_pack_job' ? row({...job,status:'In-Progress'}) :
   {job:row(finished),dispatch:row({...job,id:dispatchId,type:'DISPATCH',jobNumber:'DSP001'})}
 }));
 m.loadHistory.mockResolvedValue([{...finished,lineItems:[],packSummary:{productNames:['Coffee'],productSearch:'ET-COFFEE',hasReturns:false}}]);
 const client=new QueryClient();
 wrap(<Workbench client={client}/>,client);
 await scan('warehouse.scanPrompt','DISPLAY-ORDER-1');
 expect(m.rpc).not.toHaveBeenCalled();
 expect(m.update).not.toHaveBeenCalled();
 pickButton('warehouse.packing.startScanningAndPack');
 await screen.findByRole('dialog',{name:'warehouse.packing.packScannerTitle'});
 await scan('warehouse.frontlineItemBarcode',product.barcode!);
 await scan('warehouse.frontlinePackedQuantity','2');
 await waitFor(()=>expect(screen.queryByLabelText('warehouse.frontlinePackedQuantity')).toBeNull());
 const review=await screen.findByRole<HTMLButtonElement>('button',{name:'warehouse.packing.reviewCartonAndSeal'});
 await waitFor(()=>expect(review.disabled).toBe(false),{timeout:2500});
 fireEvent.click(review);
 pickButton('warehouse.packing.cartonAndPrep');
 pickButton('warehouse.packing.weighAndSeal');
 fireEvent.change(screen.getByLabelText('warehouse.packing.scaleGrossWeight'),{target:{value:'1.2'}});
 fireEvent.change(screen.getByLabelText('warehouse.packing.sealSerialNumber'),{target:{value:'SEAL-123'}});
 pickButton('warehouse.packing.labelAndFinish');
 fireEvent.click(screen.getByRole('button',{name:/warehouse.printLabel/}));
 await waitFor(()=>expect(m.print).toHaveBeenCalledOnce());
 pickButton('warehouse.packing.completeAndSeal');
 const success=within(await screen.findByRole('dialog',{name:'warehouse.packing.packCompletedTitle'}));
 expect(m.rpc.mock.calls).toEqual([
  ['start_pack_job',{p_job:id}],
  ['finish_pack_job',{p_job:id,p_parcel:{carton:'Small',grossKg:1.2,seal:'SEAL-123'}}]
 ]);
 expect(m.update).not.toHaveBeenCalled();
 fireEvent.click(success.getByRole('button',{name:'warehouse.history'}));
 const record=await screen.findByRole('button',{name:'PK3001'});
 expect(m.loadHistory).toHaveBeenCalledExactlyOnceWith(site.id,25,worker.id,'ET','PACK',0);
 fireEvent.click(record);
 const details=within(screen.getByRole('dialog',{name:'PK3001'}));
 expect(details.getAllByText(/Packer Hana/).length).toBeGreaterThan(0);
 expect(details.getByText((_,node)=>node?.tagName==='TIME'&&node.getAttribute('datetime')===time)).toBeTruthy();
 await waitFor(()=>expect(m.getDetails).toHaveBeenCalledWith(id,{siteId:site.id,country:'ET',type:'PACK'}));
});

it('asks which pack to open when a SKU matches two orders and never starts a job from the scan',async()=>{
 const other={...job,id:dispatchId,jobNumber:'PK3002',orderRef:'ORDER-2'};
 m.context.filteredJobs=[job,other];
 wrap(<PackTab/>);
 await scan('warehouse.scanPrompt','ET-COFFEE');
 expect(m.update).not.toHaveBeenCalled();
 expect(m.rpc).not.toHaveBeenCalled();
 expect(screen.queryByRole('dialog',{name:'warehouse.tabs.pack'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/PK3002.*ORDER-2/}));
 expect(within(screen.getByRole('dialog',{name:'warehouse.tabs.pack'})).getAllByText(/PK3002/).length).toBeGreaterThan(0);
});

it('requires confirmation for a product scan even when only one scoped job appears',async()=>{
 m.context.filteredJobs=[job,{...job,id:dispatchId,siteId:'other-site',jobNumber:'PK3002',orderRef:'ORDER-2'}];
 wrap(<PackTab/>);
 await scan('warehouse.scanPrompt','ET-COFFEE');
 expect(screen.queryByRole('dialog',{name:'warehouse.tabs.pack'})).toBeNull();
 expect(screen.queryByRole('button',{name:/PK3002/})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/PK3001.*ORDER-1/}));
 expect(screen.getByRole('dialog',{name:'warehouse.tabs.pack'})).toBeTruthy();
 expect(m.rpc).not.toHaveBeenCalled();
});

it('keeps the job open while an operation is pending',()=>{
 const close=vi.fn();
 render(<PackJobModal isOpen onClose={close} job={job} user={worker} products={[product]} sites={[]}
  onStartPack={vi.fn()} onCompleteJob={vi.fn()} onPrintLabel={vi.fn()} isSubmitting resolveOrderRef={s=>s||''}/>);
 fireEvent.click(screen.getAllByRole('button',{name:'warehouse.dismiss'})[0]);
 expect(close).not.toHaveBeenCalled();
});

it('opens the scanner as a named dialog and prevents dismissal during a pending save',async()=>{
 let confirmSave!:()=>void; const close=vi.fn();
 const save=vi.fn(()=>new Promise<void>(resolve=>{confirmSave=resolve;}));
 render(<PackScanner job={job} products={[product]} onClose={close} onConfirmPack={save} onCompleteJob={vi.fn()} isProcessing={false}/>);
 await scan('warehouse.frontlineItemBarcode',product.barcode!);
 await scan('warehouse.frontlinePackedQuantity','2');
 expect(save).toHaveBeenCalledExactlyOnceWith(0,2);
 expect(screen.getByRole('dialog',{name:'warehouse.packing.packScannerTitle'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'warehouse.dismiss'}));
 expect(close).not.toHaveBeenCalled();
 await act(async()=>confirmSave());
});

it('routes the selected discrepancy through recount and a reason',async()=>{
 render(<PackDiscrepancyModal isOpen job={job} initialLine={0} initialCount={1} currentUser={worker} onClose={vi.fn()} addNotification={m.notify} refreshData={vi.fn()}/>);
 pickButton('Recount independently');
 fireEvent.change(screen.getByLabelText('Second physical count'),{target:{value:'1'}});
 fireEvent.change(screen.getByLabelText('Observed issue'),{target:{value:'One item in carton'}});
 pickButton('Report difference and hold job');
 await waitFor(()=> expect(m.report).toHaveBeenCalledExactlyOnceWith({jobId:id,itemIndex:0,firstCount:1,recount:1,reason:'One item in carton'}));
});

it('shows missing completion evidence explicitly and opens History from a keyboard-accessible button',()=>{
 const historic={...finished,completedAt:undefined,completedBy:undefined,updatedAt:time};
 const selected=vi.fn();
 render(<PackHistory historicalJobs={[historic]} sites={[]} employees={[employee]} onJobSelect={selected} t={t}/>);
 expect(screen.queryByText(/Packer Hana/)).toBeNull();
 expect(screen.getByText('warehouse.completionTimeUnrecorded')).toBeTruthy();
 const entry=screen.getByRole('button',{name:'PK3001'});
 fireEvent.click(entry);
 expect(selected).toHaveBeenCalledOnce();
});

it('reprints the requested size and does not attribute completion to the assignee',()=>{
 const reprint=vi.fn();
 wrap(<PackDetailsModal selectedItem={{...finished,completedAt:undefined,completedBy:undefined,updatedAt:time}} onClose={vi.fn()}
  resolveOrderRef={v=>v||''} employees={[employee]} products={[product]} sites={[]} onReprintLabel={reprint}/>);
 expect(screen.getByText('warehouse.completionTimeUnrecorded')).toBeTruthy();
 expect(screen.queryByText(/Packer Hana/)).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/warehouse.reprintPackLabel/}));
 fireEvent.click(screen.getByRole('button',{name:/XL/}));
 expect(reprint).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({id}),'XL');
});

it('does not offer returns from fully returned lines',()=>{
 const historical={...finished,lineItems:[{...finished.lineItems[0],returnedQty:2}]};
 wrap(<ReturnToWarehouseModal job={historical} products={[product]} user={worker} onClose={vi.fn()} addNotification={m.notify}
  wmsJobsService={{update:m.update}} jobs={[job]} />);
 expect(screen.getByText('warehouse.packing.noPackedStockToReturn')).toBeTruthy();
 expect(screen.queryByRole('checkbox')).toBeNull();
 expect(m.rpc).not.toHaveBeenCalled();
 expect(m.update).not.toHaveBeenCalled();
});

it('recovery by job number displays the confirmed dispatch after resolving the scoped job',async()=>{
 const builder={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),limit:vi.fn().mockResolvedValue({data:[{id}],error:null})};
 m.findCompleted.mockReturnValue(builder);
 m.rpc.mockResolvedValue({error:null,data:{job:row(finished),dispatch:row({...job,id:dispatchId,jobNumber:'DSP001',type:'DISPATCH'})}});
 wrap(<PackRecoveryLookup siteId={site.id} country="ET"/>);
 fireEvent.click(screen.getByText('Recover a completed Pack handoff'));
 fireEvent.change(screen.getByLabelText('Completed Pack job number'),{target:{value:'pk3001'}});
 pickButton('Recover dispatch handoff');
 await screen.findByText('Dispatch handoff confirmed: DSP001.');
 expect(builder.eq.mock.calls).toContainEqual(['site_id',site.id]);
 expect(builder.eq.mock.calls).toContainEqual(['country_code','ET']);
 expect(m.rpc).toHaveBeenCalledExactlyOnceWith('complete_pack_job',{p_job_id:id});
});

it('blocks printing until required weight and seal are recorded',()=>{
 const print=vi.fn();
 m.settings={requirePackCartonWeight:true,requirePackSecuritySeal:true};
 render(<PackJobModal isOpen onClose={vi.fn()} job={{...finished,status:'In-Progress'}} user={worker} products={[product]} sites={[]}
  onStartPack={vi.fn()} onCompleteJob={vi.fn()} onPrintLabel={print} isSubmitting={false} resolveOrderRef={s=>s||''}/>);
 fireEvent.click(screen.getByRole('button',{name:/Box.*Selected|Box.*warehouse.packing.selected/}));
 pickButton('warehouse.packing.weighAndSeal');
 const finish=screen.getByRole<HTMLButtonElement>('button',{name:'warehouse.packing.labelAndFinish'});
 expect(finish.disabled).toBe(true);
 expect(screen.queryByRole('button',{name:/warehouse.printLabel/})).toBeNull();
 expect(print).not.toHaveBeenCalled();
});

it('never prints an unsaved tracking number and reprints using the recorded completion',async()=>{
 const {result}=renderHook(()=>usePackLabelPrint({products:[product],sites:[site],employees:[employee],
  resolveOrderRef:s=>s||'',addNotification:m.notify}));
 await act(async()=>result.current.handlePrintLabel({...job,trackingNumber:undefined},{boxSize:'Small',expectedWeightKg:1.2,requirePackSecuritySeal:false,hasIcePack:false,packingMaterials:{bubbleWrap:false,fragileStickers:false,thisSideUp:false,securitySeal:false}}));
 expect(m.label).not.toHaveBeenCalled();
 expect(m.print).not.toHaveBeenCalled();
 await act(async()=>result.current.handleReprintLabel({...finished,updatedAt:'2026-12-28T15:00:00Z'},'XL'));
 expect(m.label).toHaveBeenLastCalledWith(expect.objectContaining({packDate:time,packerName:worker.name,trackingNumber:'TRACK-1'}),expect.anything());
});

it('requests a decimal return through the scoped RPC and leaves dispatch and pack records untouched',async()=>{
 const dispatch={...job,id:dispatchId,type:'DISPATCH' as const};
 m.rpc.mockResolvedValue({error:null,data:{saved:true,requestIds:[id]}});
 wrap(<ReturnToWarehouseModal job={finished} products={[product]} user={worker} onClose={vi.fn()} addNotification={m.notify}
  wmsJobsService={{update:m.update}} jobs={[finished,dispatch]} />);
 fireEvent.click(screen.getByRole('checkbox',{name:'warehouse.selectItem: Coffee'}));
 fireEvent.change(screen.getByRole('spinbutton',{name:'warehouse.returnQtyLabel'}),{target:{value:'0.25'}});
 pickButton('warehouse.reviewCountButton 1');
 pickButton('warehouse.submitForApprovalButton');
 await waitFor(()=>expect(m.rpc).toHaveBeenCalledExactlyOnceWith('submit_pick_adjustment_requests',expect.objectContaining({
  p_job:id,p_kind:'return',p_lines:[{index:0,quantity:0.25,reason:'Wrong Item Picked',condition:'Good'}]
 })));
 expect(m.request).not.toHaveBeenCalled();
 expect(m.update).not.toHaveBeenCalled();
});

it('does not offer deletion of a completed pack to a supervisor',()=>{
 m.store={user:{...worker,role:'warehouse_manager'}};
 wrap(<PackDetailsModal selectedItem={finished} onClose={vi.fn()} resolveOrderRef={v=>v||''}
  employees={[employee]} products={[product]} sites={[]}/>);
 expect(screen.queryByRole('button',{name:'common.delete'})).toBeNull();
});

it('recovers from Details for the recorded packer and displays an observed failure before retry',async()=>{
 m.rpc.mockResolvedValueOnce({error:new Error('Handoff unavailable'),data:null});
 m.rpc.mockResolvedValueOnce({error:null,data:{job:row(finished),dispatch:row({...job,id:dispatchId,type:'DISPATCH'})}});
 wrap(<PackDetailsModal selectedItem={finished} onClose={vi.fn()} resolveOrderRef={v=>v||''}
  employees={[employee]} products={[product]} sites={[]}/>);
 pickButton('Confirm / recover dispatch handoff');
 await screen.findByRole('alert');
 pickButton('Confirm / recover dispatch handoff');
 await screen.findByText('Dispatch handoff confirmed. Repeated confirmation returns the same dispatch job.');
 expect(m.rpc.mock.calls).toEqual([
  ['complete_pack_job',{p_job_id:id}],['complete_pack_job',{p_job_id:id}]
 ]);
});
