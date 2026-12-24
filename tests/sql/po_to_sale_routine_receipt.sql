-- Runs against the isolated procurement fixture with the checkout functions and the current migrations loaded.
BEGIN;
DO $$
DECLARE
 s uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); po uuid:=gen_random_uuid();
 si uuid:=gen_random_uuid(); ses uuid:=gen_random_uuid(); rec uuid:=gen_random_uuid(); sale uuid:=gen_random_uuid();
 item uuid; e uuid; j uuid; x jsonb; ch jsonb; draft jsonb; sale_header jsonb; sale_lines jsonb;
BEGIN
 IF current_database()<>'procurement_test' THEN RAISE EXCEPTION 'Isolated fixture required'; END IF;
 INSERT INTO public.sites(id,name,type,code,site_number,country,currency,status,custody_latitude,custody_longitude)
 VALUES(s,'Audit store','Store','ET-AUD-PO-SALE',945,'ET','ETB','active',9,38);
 INSERT INTO public.employees(id,name,role,email,join_date,job_title,site_id,status)
 VALUES (b,'Audit buyer','buyer','buy-audit@example.test',current_date,'Buyer',s,'active'),
 (a,'Audit approver','group_ceo','approve-audit@example.test',current_date,'Approver',s,'active'),
 (m,'Audit receiver','receiver','receive-audit@example.test',current_date,'Manager',s,'active'),
 (c,'Audit cashier','cashier','sell-audit@example.test',current_date,'Cashier',s,'active');
 INSERT INTO public.suppliers(id,name,type,contact,country_code,verification_status,settlement_channel)
 VALUES(v,'Audit supplier','Local','Audit contact','ET','verified','Bank_Transfer');
 INSERT INTO public.products(id,site_id,name,sku,category,stock,price,status,approval_status,location)
 VALUES(p,s,'Audit cooking oil','ET-AUD-OIL','Grocery',0,15,'out_of_stock','approved','On Order');
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','session_id',ses)::text,true);
 x:=public.save_purchase_order_document(po,jsonb_build_object('site_id',s,'supplier_id',v,'supplier_name','Audit supplier',
  'po_number','ET-AUD-PO-SALE','country_code','ET','currency','ETB','status','Pending','total_amount',60,'items_count',1),
  jsonb_build_array(jsonb_build_object('product_id',p,'product_name','Audit cooking oil','sku','ET-AUD-OIL','quantity',6,'unit_cost',10,'total_cost',60,'retail_price',15)),true);
 SELECT id INTO STRICT item FROM public.po_items WHERE po_id=po;
 ASSERT x->>'id'=po::text;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','session_id',ses)::text,true);
 x:=public.approve_purchase_order(po,a::text,'Audit approver','group_ceo','audit fixture');
 ASSERT x->>'status'='Approved';
 SELECT id INTO STRICT j FROM public.wms_jobs WHERE order_ref=po::text AND type='RECEIVE' AND assigned_to IS NULL;
 UPDATE public.purchase_orders SET status='Ordered' WHERE id=po;

 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',m,'role','authenticated','session_id',ses)::text,true);
 ch:=public.begin_custody_capture('warehouse_receiving',po);
 INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('custody-evidence',ch->>'objectPath',m::text);
 e:=(public.complete_custody_capture((ch->>'challengeId')::uuid,ch->>'objectPath',9,38,10,'accepted')->>'evidenceId')::uuid;
 draft:=jsonb_build_array(jsonb_build_object('lineItems',jsonb_build_array(jsonb_build_object(
  'productId',p,'sku','ET-AUD-OIL','expectedQty',6,'condition','Good'))));
 x:=public.save_receiving_split_with_custody(rec,po,item,draft,0,e);
 ASSERT x->>'stockedQty'='6' AND x->'jobIds'='[]'::jsonb;
 ASSERT x=public.save_receiving_split_with_custody(rec,po,item,draft,0,e);
 x:=private.finalize_receiving_session(po);
 ASSERT x->>'status'='Received';
 ASSERT (SELECT completed_by=m::text AND completed_at IS NOT NULL FROM public.wms_jobs WHERE id=j);
 ASSERT x=private.finalize_receiving_session(po), 'Finalization retry changed the completion';
 INSERT INTO public.shifts(id,site_id,cashier_id,cashier_name,start_time,opening_float,cash_sales,expected_cash,actual_cash,variance,status,country_code)
 VALUES(si,s,c,'Audit cashier',now(),100,0,100,0,0,'Open','ET');
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated','session_id',ses)::text,true);
 sale_header:=jsonb_build_object('id',sale,'site_id',s,'shift_id',si,'type','In-Store','payment_method','Cash','amount_tendered',45);
 sale_lines:=jsonb_build_array(jsonb_build_object('product_id',p,'quantity',3));
 x:=public.create_pos_sale_atomic(sale_header,sale_lines);
 ASSERT (x->>'total')::numeric=45 AND x->>'currency'='ETB';
 ASSERT (x->>'shift_id')::uuid=si;
 PERFORM public.create_pos_sale_atomic(sale_header,sale_lines);
 ASSERT (SELECT stock FROM public.products WHERE id=p)=3;
 ASSERT (SELECT count(*) FROM public.stock_movements WHERE product_id=p AND type='IN')=1;
 ASSERT (SELECT count(*) FROM public.stock_movements WHERE product_id=p AND type='OUT')=1;
 ASSERT (SELECT count(*) FROM public.sale_items WHERE sale_id=sale)=1;
 RAISE NOTICE 'Direct-store PO to cashier sale passed: 6 received, 3 sold for ETB 45, 3 remaining, one IN and one OUT';
END $$;
ROLLBACK;
