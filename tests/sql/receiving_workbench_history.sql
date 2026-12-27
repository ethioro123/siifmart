-- Run against the isolated Receiving fixture database after applying the workbench migration.
BEGIN;
CREATE TRIGGER receiving_snapshot_fixture AFTER INSERT ON private.fulfillment_receipts
  FOR EACH ROW EXECUTE FUNCTION private.capture_blind_receipt();

DO $$
DECLARE
  store uuid := gen_random_uuid();
  warehouse uuid := gen_random_uuid();
  kenya uuid := gen_random_uuid();
  first_worker uuid := gen_random_uuid();
  second_worker uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  receiver uuid := gen_random_uuid();
  po uuid := gen_random_uuid();
  warehouse_po uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  warehouse_item uuid := gen_random_uuid();
  first_receipt uuid := gen_random_uuid();
  second_receipt uuid := gen_random_uuid();
  warehouse_receipt uuid := gen_random_uuid();
  putaway uuid := gen_random_uuid();
  saved_at timestamptz := '2026-12-28 10:15:00+00';
  rows jsonb;
  denied boolean;
BEGIN
  INSERT INTO public.sites(id,country,type) VALUES (store,'ET','Store'), (warehouse,'ET','Warehouse'), (kenya,'KE','Store');
  INSERT INTO public.employees(id,site_id,name,role,status) VALUES
    (first_worker,store,'First receiver','receiver','active'),
    (second_worker,store,'Second receiver','receiver','active'),
    (manager,store,'Store manager','store_manager','active'),
    (receiver,warehouse,'Warehouse receiver','receiver','active');
  INSERT INTO public.purchase_orders(id,site_id,country_code,po_number,supplier_name,status) VALUES
    (po,store,'ET','AAAA0001','Store Supplier','Ordered'),
    (warehouse_po,warehouse,'ET','AAAA0001','Warehouse Supplier','Ordered');
  INSERT INTO public.po_items(id,po_id,product_name,sku,received_qty,quantity) VALUES
    (item,po,'Coffee','ET-COFFEE',5,5), (warehouse_item,warehouse_po,'Coffee','ET-COFFEE',3,3);
  INSERT INTO public.system_config(country_configs) VALUES ('{"ET":{"receivingLogic":"blind"}}');
  PERFORM set_config('request.jwt.claim.sub',first_worker::text,true);

  rows := public.receiving_workbench_po(store,'ET',' aaaa0001 ');
  ASSERT jsonb_array_length(rows)=1 AND rows->0->>'id'=po::text, 'Exact search must stay in the active facility';
  INSERT INTO private.fulfillment_receipts(id,po_id,item_id,employee_id,job_ids,inspection_lines,created_at)
    VALUES (first_receipt,po,item,first_worker,'{}','[{"quantity":2,"condition":"Good","batchNumber":"LOT-1"}]',saved_at);
  ASSERT (SELECT physical_qty=2 AND jsonb_typeof(lines->0->'jobId')='null'
    FROM private.blind_receipt_counts WHERE id=first_receipt), 'Blind direct-store intake must not require putaway';

  UPDATE public.system_config SET country_configs='{"ET":{"receivingLogic":"verified"}}';
  INSERT INTO private.fulfillment_receipts(id,po_id,item_id,employee_id,job_ids,inspection_lines,created_at)
    VALUES (second_receipt,po,item,second_worker,'{}','[{"quantity":3,"condition":"Good"}]',saved_at + interval '1 minute');
  ASSERT NOT EXISTS (SELECT 1 FROM private.blind_receipt_counts WHERE id=second_receipt), 'Verified receipt requires no blind review';
  UPDATE public.purchase_orders SET status='Received' WHERE id=po;

  rows := public.receiving_workbench_history(store,'ET');
  ASSERT jsonb_array_length(rows)=1 AND rows->0->>'employee_name'='First receiver'
    AND (rows->0->>'created_at')::timestamptz=saved_at, 'Worker sees their original saved receipt after the PO closes';
  PERFORM set_config('request.jwt.claim.sub',manager::text,true);
  rows := public.receiving_workbench_history(store,'ET');
  ASSERT jsonb_array_length(rows)=2 AND rows->0->>'employee_name'='Second receiver'
    AND rows->1->>'employee_name'='First receiver', 'History includes both receipts and their distinct workers';
  rows := public.receiving_workbench_history(store,'ET',saved_at + interval '1 minute',second_receipt);
  ASSERT jsonb_array_length(rows)=1 AND rows->0->>'id'=first_receipt::text, 'Cursor must not repeat the preceding receipt';

  denied := false;
  BEGIN PERFORM public.receiving_workbench_history(kenya,'KE'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  ASSERT denied, 'History must reject cross-country reads';
  denied := false;
  BEGIN PERFORM public.receiving_workbench_po(warehouse,'ET','AAAA0001'); EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  ASSERT denied, 'Exact lookup must reject unauthorized facilities';
  ASSERT NOT has_function_privilege('anon','public.receiving_workbench_history(uuid,text,timestamptz,uuid)','EXECUTE');
  ASSERT NOT has_function_privilege('anon','public.receiving_workbench_po(uuid,text,text)','EXECUTE');

  UPDATE public.system_config SET country_configs='{"ET":{"receivingLogic":"blind"}}';
  INSERT INTO public.wms_jobs VALUES (putaway,'[{"expectedQty":3,"condition":"Good"}]');
  INSERT INTO private.fulfillment_receipts(id,po_id,item_id,employee_id,job_ids,inspection_lines,created_at)
    VALUES (warehouse_receipt,warehouse_po,warehouse_item,receiver,ARRAY[putaway],'[]',saved_at);
  ASSERT (SELECT physical_qty=3 AND lines->0->>'jobId'=putaway::text
    FROM private.blind_receipt_counts WHERE id=warehouse_receipt), 'Warehouse snapshots must retain their putaway link';
END;
$$;
ROLLBACK;
