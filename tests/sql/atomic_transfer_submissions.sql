-- The fixtures and all RPC effects are rolled back, including successful cases.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '20s';
SET LOCAL plpgsql.check_asserts = on;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

DO $qa$
DECLARE
    source uuid;
    first_store uuid;
    second_store uuid;
    actor uuid;
    source_product uuid := gen_random_uuid();
    dest_product uuid := gen_random_uuid();
    good_job uuid := gen_random_uuid();
    no_product_job uuid := gen_random_uuid();
    sku text := 'ET-QA-' || left(gen_random_uuid()::text, 8);
    line jsonb;
BEGIN
    SELECT id INTO STRICT source FROM public.sites WHERE code='ADA-DC-01' AND country='ET';
    SELECT id INTO STRICT first_store FROM public.sites WHERE code='ADA-STR-01' AND country='ET';
    SELECT id INTO STRICT second_store FROM public.sites WHERE code='ADA-STR-02' AND country='ET';
    SELECT e.id INTO STRICT actor FROM public.employees e JOIN public.sites s ON s.id=e.site_id
        WHERE e.role='regional_operations_manager' AND e.status='Active' AND s.code='ADA';

    INSERT INTO public.products (id, site_id, sku, name, category, price, stock, status) VALUES
        (source_product, source, sku, 'Rollback QA Coffee', 'Grocery', 100, 20, 'active'),
        (dest_product, first_store, sku, 'Rollback QA Coffee', 'Grocery', 100, 20, 'active');

    line := jsonb_build_object('productId',source_product,'sku',sku,'name','Rollback QA Coffee',
        'receivedQty',2,'condition','Good','status','Discrepancy');
    INSERT INTO public.wms_jobs (id,site_id,source_site_id,dest_site_id,country_code,type,status,transfer_status,priority,items_count,line_items,order_ref)
    VALUES (good_job,source,source,first_store,'ET','TRANSFER','Completed','Received','Normal',4,
        jsonb_build_array(line,line,line,line || '{"receivedQty":1.25}'),'QA-ATOMIC-'||good_job),
        (no_product_job,source,source,first_store,'ET','TRANSFER','Completed','Received','Normal',1,
        jsonb_build_array(line || jsonb_build_object('productId',gen_random_uuid())),'QA-ATOMIC-'||no_product_job);
    INSERT INTO private.transfer_receipt_manifests(job_id,items,site_id,country_code) VALUES
        (good_job,jsonb_build_array(line || '{"deliveredQty":3}',line || '{"deliveredQty":3}',line || '{"deliveredQty":1}',line || '{"deliveredQty":1.5}'),first_store,'ET'),
        (no_product_job,jsonb_build_array(line || '{"deliveredQty":3}'),first_store,'ET');

    PERFORM set_config('qa.source',source::text,true);
    PERFORM set_config('qa.first_store',first_store::text,true);
    PERFORM set_config('qa.second_store',second_store::text,true);
    PERFORM set_config('qa.source_product',source_product::text,true);
    PERFORM set_config('qa.dest_product',dest_product::text,true);
    PERFORM set_config('qa.good_job',good_job::text,true);
    PERFORM set_config('qa.no_product_job',no_product_job::text,true);
    PERFORM set_config('request.jwt.claim.sub',actor::text,true);
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
END;
$qa$;
SET LOCAL ROLE authenticated;

DO $qa$
DECLARE
    request_id uuid := gen_random_uuid();
    failed_id uuid := gen_random_uuid();
    claim_request uuid := gen_random_uuid();
    good_job uuid := current_setting('qa.good_job')::uuid;
    no_product_job uuid := current_setting('qa.no_product_job')::uuid;
    source uuid := current_setting('qa.source')::uuid;
    first_store jsonb := jsonb_build_object('destination_id',current_setting('qa.first_store'),
        'product_id',current_setting('qa.source_product'),'quantity',2);
    second_store jsonb := first_store || jsonb_build_object('destination_id',current_setting('qa.second_store'));
    payload jsonb := jsonb_build_array(first_store, second_store);
    result jsonb;
    blocked boolean;
    replacements_before integer;
BEGIN
    result := public.submit_bulk_distribution(request_id, source, payload);
    ASSERT jsonb_array_length(result) = 2;
    ASSERT result = public.submit_bulk_distribution(request_id, source, payload);
    ASSERT (SELECT count(*) FROM public.wms_jobs WHERE order_ref=request_id::text) = 2, 'Retry created extra transfer jobs';

    blocked := false;
    BEGIN
        PERFORM public.submit_bulk_distribution(failed_id,source,jsonb_build_array(first_store,
            first_store || '{"destination_id":"ffffffff-ffff-ffff-ffff-ffffffffffff"}'));
    EXCEPTION WHEN insufficient_privilege THEN blocked := true;
    END;
    ASSERT blocked, 'Invalid second destination accepted';
    ASSERT NOT EXISTS(SELECT 1 FROM public.wms_jobs WHERE order_ref=failed_id::text);
    ASSERT NOT EXISTS(SELECT 1 FROM public.transfer_submission_receipts AS r WHERE r.request_id=failed_id);
    ASSERT jsonb_array_length(public.submit_bulk_distribution(failed_id,source,payload)) = 2;

    ASSERT (public.get_received_transfer_line_quantities(good_job,0)->>'expected')::numeric = 3;
    result := public.submit_transfer_discrepancy(claim_request,good_job,0,'shortage','claim',1,'Rollback claim','COUNT_ERROR',100);
    ASSERT result = public.submit_transfer_discrepancy(claim_request,good_job,0,'shortage','claim',1,'Rollback claim','COUNT_ERROR',100);
    ASSERT (SELECT count(*) FROM public.discrepancy_claims WHERE resolution_id=(result->>'resolutionId')::uuid) = 1;

    result := public.submit_transfer_discrepancy(gen_random_uuid(),good_job,1,'shortage','replace',1,'Rollback replacement',NULL,NULL);
    ASSERT EXISTS(SELECT 1 FROM public.discrepancy_resolutions WHERE id=(result->>'resolutionId')::uuid AND replacement_job_id=result->>'replacementId');
    ASSERT EXISTS(SELECT 1 FROM public.wms_jobs WHERE id=(result->>'replacementId')::uuid AND transfer_status='Requested');
    ASSERT (SELECT line_items->1->>'status' FROM public.wms_jobs WHERE id=good_job) = 'Discrepancy', 'Completed receipt was rewritten';

    result := public.submit_transfer_discrepancy(gen_random_uuid(),good_job,2,'overage','reject',1,'Rollback adjustment','COUNT_ERROR',NULL);
    ASSERT EXISTS(SELECT 1 FROM public.inventory_requests WHERE id=(result->>'adjustmentId')::uuid AND status='pending');
    ASSERT (SELECT stock FROM public.products WHERE id=current_setting('qa.dest_product')::uuid) = 20;
    result := public.submit_transfer_discrepancy(gen_random_uuid(),good_job,3,'shortage','accept',0.25,'Rollback measured shortage',NULL,NULL);
    ASSERT EXISTS(SELECT 1 FROM public.discrepancy_resolutions WHERE id=(result->>'resolutionId')::uuid
        AND expected_qty=1.5 AND received_qty=1.25 AND variance=-0.25 AND resolve_qty=0.25);

    SELECT count(*) INTO replacements_before FROM public.wms_jobs WHERE source_site_id=source AND notes LIKE 'Replacement for discrepancy %';
    blocked := false;
    BEGIN
        PERFORM public.submit_transfer_discrepancy(gen_random_uuid(),no_product_job,0,'shortage','replace',1,'Rollback on foreign key',NULL,NULL);
    EXCEPTION WHEN foreign_key_violation THEN blocked := true;
    END;
    ASSERT blocked, 'Missing product reference must reject the resolution';
    ASSERT (SELECT count(*) FROM public.wms_jobs WHERE source_site_id=source AND notes LIKE 'Replacement for discrepancy %') = replacements_before, 'Failed resolution left a replacement job';
    ASSERT NOT EXISTS(SELECT 1 FROM public.discrepancy_resolutions WHERE transfer_id=no_product_job::text);
    ASSERT (SELECT line_items->0->>'status' FROM public.wms_jobs WHERE id=no_product_job) = 'Discrepancy';
END;
$qa$;
RESET ROLE;
ROLLBACK;
SELECT 'Bulk replay, partial failure rollback, discrepancy claim, replacement and pending adjustment passed. Fixtures rolled back.' AS result;
