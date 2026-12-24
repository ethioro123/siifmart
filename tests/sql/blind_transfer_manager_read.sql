-- Synthetic inbound transfer. All fixture rows roll back.
BEGIN;
SET LOCAL statement_timeout = '12s';

DO $$
DECLARE actor public.employees; store public.sites; origin uuid;
  job uuid := gen_random_uuid(); registry uuid := gen_random_uuid();
  manifest jsonb := '[{"sku":"BLIND-FIXTURE","expectedQty":5,"expected_qty":5,"deliveredQty":5,
    "delivered_quantity":5,"quantity":5,"pickedQty":5,"metadata":{"expectedQty":5}}]';
BEGIN
  SELECT e.* INTO STRICT actor FROM public.employees e JOIN public.sites s ON s.id=e.site_id
    WHERE e.role='store_manager' AND e.status='Active' AND s.type='Store' AND s.status='Active' LIMIT 1;
  SELECT * INTO STRICT store FROM public.sites WHERE id=actor.site_id;
  SELECT id INTO STRICT origin FROM public.sites WHERE country=store.country AND type='Warehouse' AND status='Active' LIMIT 1;
  ASSERT private.strip_transfer_quantities(manifest)='[{"sku":"BLIND-FIXTURE"}]'::jsonb;
  INSERT INTO public.transfers(id,source_site_id,dest_site_id,country_code,status,transfer_status,items,notes)
    VALUES(registry,origin,store.id,store.country,'In-Transit','Delivered',manifest,'Delivered 5 units');
  INSERT INTO public.wms_jobs(id,site_id,source_site_id,dest_site_id,country_code,type,status,priority,
    transfer_status,order_ref,line_items,items_count,notes)
    VALUES(job,origin,origin,store.id,store.country,'TRANSFER','Pending','Normal','Delivered',registry::text,manifest,5,'Delivered 5 units');
  PERFORM set_config('test.blind.job',job::text,true);
  PERFORM set_config('test.blind.registry',registry::text,true);
  PERFORM set_config('request.jwt.claim.sub',actor.id::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor.id)::text,true);
END $$;

SET LOCAL ROLE authenticated;
DO $$
DECLARE job uuid := current_setting('test.blind.job')::uuid;
  registry uuid := current_setting('test.blind.registry')::uuid;
  masked_job public.blind_receiving_wms;
  masked_transfer public.blind_receiving_transfers;
BEGIN
  ASSERT NOT EXISTS(SELECT FROM public.wms_jobs WHERE id=job), 'Store Manager can read the uncounted WMS row';
  ASSERT NOT EXISTS(SELECT FROM public.transfers WHERE id=registry), 'Store Manager can read the uncounted registry row';
  SELECT * INTO STRICT masked_job FROM public.blind_receiving_wms WHERE id=job;
  SELECT * INTO STRICT masked_transfer FROM public.blind_receiving_transfers WHERE id=registry;
  ASSERT masked_job.line_items='[{"sku":"BLIND-FIXTURE"}]'::jsonb;
  ASSERT masked_job.items_count=0 AND masked_job.notes IS NULL;
  ASSERT masked_transfer.items='[{"sku":"BLIND-FIXTURE"}]'::jsonb AND masked_transfer.notes IS NULL;
  ASSERT NOT has_table_privilege('authenticated','private.transfer_receipt_manifests','SELECT');
END $$;
ROLLBACK;
SELECT 'PASS: authenticated destination Store Manager sees only redacted arrival records' AS result;
