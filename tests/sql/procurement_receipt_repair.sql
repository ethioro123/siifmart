-- Run only against the isolated schema-only procurement_test database.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'procurement_test' THEN
  RAISE EXCEPTION 'This test requires the isolated procurement_test database';
 END IF;
END $$;

CREATE FUNCTION pg_temp.rmp_actor(p_actor uuid,p_session uuid) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object(
  'sub',p_actor,'session_id',p_session,'role','authenticated'
 )::text,true);
$$;

CREATE FUNCTION pg_temp.rmp_evidence(p_po uuid,p_actor uuid,p_outcome text DEFAULT 'accepted')
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE challenge jsonb;
BEGIN
 challenge:=public.begin_custody_capture('warehouse_receiving',p_po);
 INSERT INTO storage.objects(bucket_id,name,owner_id)
 VALUES ('custody-evidence',challenge->>'objectPath',p_actor::text);
 RETURN (public.complete_custody_capture(
  (challenge->>'challengeId')::uuid,challenge->>'objectPath',9,38,10,p_outcome,
  CASE WHEN p_outcome='rejected' THEN 'near_expiry' END
 )->>'evidenceId')::uuid;
END $$;

DO $$
DECLARE
 store uuid:=gen_random_uuid(); warehouse uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
 kenya uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid(); receiver uuid:=gen_random_uuid(); putaway_worker uuid:=gen_random_uuid();
 wrong_site uuid:=gen_random_uuid(); wrong_country uuid:=gen_random_uuid(); finance uuid:=gen_random_uuid();
 reviewer uuid:=gen_random_uuid(); operations uuid:=gen_random_uuid(); creator_session uuid:=gen_random_uuid(); supplier uuid:=gen_random_uuid();
 store_po uuid:=gen_random_uuid(); warehouse_po uuid:=gen_random_uuid(); store_line uuid:=gen_random_uuid();
 warehouse_line uuid:=gen_random_uuid(); store_product uuid:=gen_random_uuid(); warehouse_product uuid:=gen_random_uuid();
 event uuid:=gen_random_uuid(); receipt_id uuid:=gen_random_uuid(); evidence uuid; warehouse_evidence uuid;
 expiry_evidence uuid; job_id uuid; inv uuid; over_inv uuid; run_id uuid;
 header jsonb; lines jsonb; payload jsonb; result jsonb; retry jsonb; denied boolean;
BEGIN
 INSERT INTO public.sites(id,name,type,code,site_number,country,status,custody_latitude,custody_longitude,custody_geofence_tolerance_m)
 VALUES (store,'Fixture store','Store','ET-T001',901,'ET','active',9,38,100),
  (warehouse,'Fixture warehouse','Warehouse','ET-T002',902,'ET','active',9,38,100),
  (other,'Other store','Store','ET-T003',903,'ET','active',NULL,NULL,100),
  (kenya,'Kenya store','Store','KE-T001',904,'KE','active',9,38,100);
 INSERT INTO public.employees(id,name,role,email,join_date,job_title,site_id,status)
 VALUES (manager,'Store manager','store_manager','store@example.test',current_date,'Manager',store,'active'),
  (receiver,'Warehouse receiver','receiver','warehouse@example.test',current_date,'Receiver',warehouse,'Active'),
  (putaway_worker,'Warehouse putaway worker','putaway_operator','putaway@example.test',current_date,'Putaway',warehouse,'Active'),
  (wrong_site,'Other manager','store_manager','other@example.test',current_date,'Manager',other,'active'),
  (wrong_country,'Kenya manager','store_manager','kenya@example.test',current_date,'Manager',kenya,'active'),
  (finance,'Finance maker','country_finance_director','finance@example.test',current_date,'Finance',store,'active'),
  (reviewer,'Finance checker','country_finance_director','checker@example.test',current_date,'Finance',store,'active'),
  (operations,'Operations director','country_operations_director','operations@example.test',current_date,'Operations',other,'active');
 INSERT INTO public.suppliers(id,name,type,contact,country_code,verification_status,settlement_channel)
 VALUES(supplier,'Fixture supplier','Local','Fixture contact','ET','verified','Bank_Transfer');
 INSERT INTO public.purchase_orders(id,site_id,country_code,currency,status,sourcing_release_status,supplier_id,supplier_name,po_number,total_amount,items_count)
 VALUES(store_po,store,'ET','ETB','Approved','released',supplier,'Fixture supplier','ET-FIX-STORE',60,1),
  (warehouse_po,warehouse,'ET','ETB','Ordered','released',supplier,'Fixture supplier','ET-FIX-WH',60,1);
 INSERT INTO public.products(id,site_id,name,sku,category,status,stock,price,location)
 VALUES(store_product,store,'Cooking oil','ET-OIL','Grocery','active',0,15,'On Order'),
  (warehouse_product,warehouse,'Cooking oil','ET-OIL','Grocery','active',0,15,'On Order');
 INSERT INTO public.po_items(id,po_id,product_id,sku,product_name,quantity,unit_cost,total_cost,received_qty)
 VALUES(store_line,store_po,store_product,'ET-OIL','Cooking oil',6,10,60,0),
  (warehouse_line,warehouse_po,warehouse_product,'ET-OIL','Cooking oil',6,10,60,0);
 INSERT INTO public.wms_jobs(site_id,country_code,type,priority,status,items_count,order_ref)
 VALUES(store,'ET','RECEIVE','Normal','Pending',1,store_po::text),
  (warehouse,'ET','RECEIVE','Normal','Pending',1,'ET-FIX-WH');

 PERFORM pg_temp.rmp_actor(manager,creator_session);
 denied:=false;
 BEGIN PERFORM public.configure_site_custody_geofence(store,9,38,100);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Store manager changed the custody geofence'; END IF;
 denied:=false;
 BEGIN UPDATE public.sites SET custody_latitude=0 WHERE id=store;
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Direct facility edit bypassed geofence authority'; END IF;
 PERFORM pg_temp.rmp_actor(operations,creator_session);
 denied:=false;
 BEGIN PERFORM public.configure_site_custody_geofence(kenya,9,38,100);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Operations director changed another country geofence'; END IF;
 PERFORM public.configure_site_custody_geofence(other,0,38.75,150);
 IF NOT EXISTS(SELECT 1 FROM public.sites WHERE id=other AND custody_latitude=0
  AND custody_longitude=38.75 AND custody_geofence_tolerance_m=150)
 OR NOT EXISTS(SELECT 1 FROM public.system_logs WHERE site_id=other::text AND action='CUSTODY_GEOFENCE_CONFIGURED') THEN
  RAISE EXCEPTION 'Facility commissioning or audit was not confirmed';
 END IF;

 FOREACH event IN ARRAY ARRAY[wrong_site,wrong_country] LOOP
  PERFORM pg_temp.rmp_actor(event,creator_session);
  denied:=false;
  BEGIN PERFORM public.begin_custody_capture('warehouse_receiving',store_po);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Out-of-scope store captured a PO receipt'; END IF;
  IF public.store_procurement_receiving_headers(store,'ET',store_po)<>'[]'::jsonb
   OR public.purchase_order_items_safe(ARRAY[store_po])<>'[]'::jsonb THEN
   RAISE EXCEPTION 'Out-of-scope store read a receiving manifest';
  END IF;
 END LOOP;
 IF has_function_privilege('authenticated','public.save_receiving_split(uuid,uuid,uuid,jsonb,numeric)','EXECUTE')
  OR has_function_privilege('authenticated','private.save_receiving_split(uuid,uuid,uuid,jsonb,numeric)','EXECUTE') THEN
  RAISE EXCEPTION 'The legacy receipt RPC is still available to authenticated clients';
 END IF;

 PERFORM pg_temp.rmp_actor(manager,creator_session);
 result:=public.store_procurement_receiving_headers(store,'ET');
 IF jsonb_array_length(result)<>1 OR result->0 ? 'total_amount' THEN
  RAISE EXCEPTION 'Store header missing or exposed financial fields';
 END IF;
 result:=public.purchase_order_items_safe(ARRAY[store_po]);
 IF jsonb_array_length(result)<>1 OR result #>> '{0,quantity_hidden}' IS DISTINCT FROM 'true'
  OR result->0 ?| ARRAY['quantity','unit_cost','total_cost','retail_price'] THEN
  RAISE EXCEPTION 'Store receiving is not blind';
 END IF;
 evidence:=pg_temp.rmp_evidence(store_po,manager);
 payload:=jsonb_build_array(jsonb_build_object('lineItems',jsonb_build_array(jsonb_build_object(
  'productId',store_product,'sku','ET-OIL','expectedQty',3,'condition','Good','batchNumber','STORE-LOT'
 ))));
 result:=public.save_receiving_split_with_custody(receipt_id,store_po,store_line,payload,0,evidence);
 retry:=public.save_receiving_split_with_custody(receipt_id,store_po,store_line,payload,0,evidence);
 IF result IS DISTINCT FROM retry OR result->>'directStore' IS DISTINCT FROM 'true'
  OR result->'jobIds' IS DISTINCT FROM '[]'::jsonb OR result->>'stockedQty' IS DISTINCT FROM '3'
  OR (SELECT stock FROM public.products WHERE id=store_product)<>3
  OR (SELECT count(*) FROM public.stock_movements WHERE site_id=store AND type='IN')<>1
  OR NOT EXISTS(SELECT 1 FROM private.fulfillment_receipts WHERE id=receipt_id AND evidence_id=evidence)
  OR EXISTS(SELECT 1 FROM public.wms_jobs WHERE site_id=store AND type IN ('PUTAWAY','TRANSFER')) THEN
  RAISE EXCEPTION 'Direct receipt or exact retry did not reconcile';
 END IF;
 PERFORM pg_temp.rmp_actor(manager,gen_random_uuid());
 denied:=false;
 BEGIN PERFORM public.save_receiving_split_with_custody(receipt_id,store_po,store_line,payload,0,evidence);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'A different session replayed the receipt'; END IF;

 PERFORM pg_temp.rmp_actor(manager,creator_session);
 expiry_evidence:=pg_temp.rmp_evidence(store_po,manager);
 denied:=false;
 BEGIN
  PERFORM public.save_receiving_split_with_custody(gen_random_uuid(),store_po,store_line,
   jsonb_set(payload,'{0,lineItems,0,expiryDate}',to_jsonb(current_date-1)),3,expiry_evidence);
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Expired or unavailable goods cannot be accepted' THEN RAISE; END IF;
  denied:=true;
 END;
 IF NOT denied OR EXISTS(SELECT 1 FROM public.custody_evidence WHERE id=expiry_evidence AND consumed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Failed intake consumed evidence or accepted expired goods';
 END IF;
 result:=private.finalize_receiving_session(store_po);
 IF result->>'status' IS DISTINCT FROM 'Partially Received' THEN RAISE EXCEPTION 'Partial store receipt was closed'; END IF;

 PERFORM pg_temp.rmp_actor(finance,creator_session);
 header:=jsonb_build_object('invoice_number','PART-1','vendor_id',supplier,'vendor_name','Fixture supplier',
  'po_id',store_po,'po_number','ET-FIX-STORE','site_id',store,'country_code','ET','currency','ETB','due_date',current_date);
 lines:=jsonb_build_array(jsonb_build_object('product_id',store_product,'sku','ET-OIL','item_name','Cooking oil',
  'invoiced_quantity',2,'invoiced_unit_price',10,'tax_rate',0));
 result:=public.create_vendor_invoice_atomic(header,lines);
 inv:=(result #>> '{invoice,id}')::uuid;
 IF result #>> '{invoice,match_status}' IS DISTINCT FROM 'Matched' THEN RAISE EXCEPTION 'Partial invoice failed a valid match'; END IF;
 denied:=false;
 BEGIN PERFORM public.create_vendor_invoice_atomic(jsonb_set(header,'{invoice_number}','" part-1 "'),lines);
 EXCEPTION WHEN unique_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Duplicate supplier invoice reference accepted'; END IF;
 PERFORM pg_temp.rmp_actor(reviewer,creator_session);
 UPDATE public.vendor_invoices SET status='Approved' WHERE id=inv;
 PERFORM pg_temp.rmp_actor(finance,creator_session);
 result:=public.create_vendor_invoice_atomic(jsonb_set(header,'{invoice_number}','"PART-2"'),lines);
 over_inv:=(result #>> '{invoice,id}')::uuid;
 IF result #>> '{invoice,match_status}' IS DISTINCT FROM 'Discrepancy_Quantity' THEN
  RAISE EXCEPTION 'Aggregate partial invoices exceeded accepted units';
 END IF;
 run_id:=(private.create_payment_run_atomic(ARRAY[inv],'ET','ETB','Bank_Transfer')->>'id')::uuid;
 PERFORM pg_temp.rmp_actor(reviewer,creator_session);
 PERFORM private.settle_payment_run_atomic(run_id,'TEST-REF',NULL);
 IF NOT EXISTS(SELECT 1 FROM public.vendor_invoices WHERE id=inv AND status='Paid' AND amount_paid=20) THEN
  RAISE EXCEPTION 'Matched partial invoice did not settle';
 END IF;

 PERFORM pg_temp.rmp_actor(manager,creator_session);
 result:=public.save_receiving_split_with_custody(gen_random_uuid(),store_po,store_line,
  jsonb_set(payload,'{0,lineItems,0,condition}','"Damaged"'),3,expiry_evidence);
 IF result->>'stockedQty' IS DISTINCT FROM '0' OR (SELECT stock FROM public.products WHERE id=store_product)<>3
  OR (SELECT sourcing_release_status FROM public.purchase_orders WHERE id=store_po)<>'held' THEN
  RAISE EXCEPTION 'Damaged stock became sellable or missed the financial hold';
 END IF;

 PERFORM pg_temp.rmp_actor(receiver,creator_session);
 warehouse_evidence:=pg_temp.rmp_evidence(warehouse_po,receiver);
 payload:=jsonb_set(payload,'{0,lineItems,0,productId}',to_jsonb(warehouse_product));
 result:=public.save_receiving_split_with_custody(gen_random_uuid(),warehouse_po,warehouse_line,payload,0,warehouse_evidence);
 job_id:=(result #>> '{jobIds,0}')::uuid;
 IF job_id IS NULL OR (SELECT stock FROM public.products WHERE id=warehouse_product)<>0 THEN
  RAISE EXCEPTION 'Warehouse receipt posted sellable stock before putaway';
 END IF;
 PERFORM private.finalize_receiving_session(warehouse_po);
 IF private.procurement_accepted_units(warehouse_po,warehouse_line)<>0 THEN
  RAISE EXCEPTION 'Finance accepted warehouse receipt before audited putaway';
 END IF;
 denied:=false;
 BEGIN PERFORM private.place_putaway_stock(job_id,0,3,'A-01-01');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'The receiving worker also performed putaway'; END IF;
 PERFORM pg_temp.rmp_actor(putaway_worker,creator_session);
 PERFORM private.place_putaway_stock(job_id,0,3,'A-01-01');
 UPDATE public.wms_jobs SET status='Completed' WHERE id=job_id;
 IF NOT EXISTS(SELECT 1 FROM public.wms_jobs WHERE id=job_id AND completed_by=putaway_worker::text AND completed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Putaway completion did not record the actual worker and time';
 END IF;
 result:=public.finalize_po_from_putaway(job_id);
 IF result->>'state' IS DISTINCT FROM 'synced'
  OR private.procurement_accepted_units(warehouse_po,warehouse_line)<>3
  OR (SELECT sum(stock) FROM public.products WHERE site_id=warehouse AND sku='ET-OIL')<>3 THEN
  RAISE EXCEPTION 'Warehouse stock, PO and AP quantities did not reconcile';
 END IF;

 -- Rejected capture must hold its own purchase order and leave unrelated lanes untouched.
 INSERT INTO private.sourcing_lane_decisions(po_id,po_item_id,country_code,final_offer_id,final_landed_cost,lane,release_status)
 VALUES(store_po,store_line,'ET',gen_random_uuid(),60,'green','released'),
  (warehouse_po,warehouse_line,'ET',gen_random_uuid(),60,'green','released');
 PERFORM pg_temp.rmp_actor(manager,creator_session);
 evidence:=pg_temp.rmp_evidence(store_po,manager,'rejected');
 IF NOT EXISTS(SELECT 1 FROM public.custody_evidence WHERE id=evidence AND outcome='rejected')
  OR NOT EXISTS(SELECT 1 FROM private.sourcing_lane_decisions WHERE po_id=store_po AND lane='red' AND release_status='held')
  OR NOT EXISTS(SELECT 1 FROM private.sourcing_lane_decisions WHERE po_id=warehouse_po AND lane='green' AND release_status='released') THEN
  RAISE EXCEPTION 'Rejected custody evidence did not isolate its PO hold';
 END IF;
END $$;
ROLLBACK;
