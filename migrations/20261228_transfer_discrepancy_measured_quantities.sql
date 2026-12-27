BEGIN;

-- Weight and volume discrepancies retain the quantities from verified receipt.
ALTER TABLE public.discrepancy_resolutions DROP COLUMN variance;
ALTER TABLE public.discrepancy_resolutions
    ALTER COLUMN expected_qty TYPE numeric,
    ALTER COLUMN received_qty TYPE numeric,
    ALTER COLUMN resolve_qty TYPE numeric,
    ADD COLUMN variance numeric GENERATED ALWAYS AS (received_qty - expected_qty) STORED;

DROP FUNCTION public.submit_transfer_discrepancy(uuid, uuid, integer, text, text, integer, text, text, numeric);

CREATE FUNCTION public.submit_transfer_discrepancy(p_request_id uuid, p_job_id uuid, p_item_index integer,
    p_discrepancy text, p_action text, p_quantity numeric, p_notes text, p_reason text, p_claim_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    actor uuid := auth.uid();
    job public.wms_jobs%ROWTYPE;
    line jsonb;
    expected numeric;
    received numeric;
    qty numeric := coalesce(p_quantity, 0);
    line_product_id uuid;
    quantities jsonb;
    product public.products%ROWTYPE;
    replacement_id uuid;
    adjustment_id uuid;
    resolution_id uuid := gen_random_uuid();
    claim_id uuid;
    results jsonb;
    payload jsonb := jsonb_build_array(p_job_id, p_item_index, p_discrepancy, p_action, qty, p_notes, p_reason, p_claim_amount);
    receipt public.transfer_submission_receipts%ROWTYPE;
BEGIN
    IF actor IS NULL OR p_request_id IS NULL THEN RAISE EXCEPTION 'Authenticated request required' USING ERRCODE = '42501'; END IF;
    SELECT * INTO job FROM public.wms_jobs WHERE id = p_job_id;
    IF job.id IS NULL OR job.type <> 'TRANSFER' OR job.transfer_status IS DISTINCT FROM 'Received'
        OR job.country_code IS DISTINCT FROM public.get_my_country_code()
        OR public.is_site_in_my_authorized_scope(job.dest_site_id::text, job.country_code) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Received transfer at an authorized destination required' USING ERRCODE = '42501';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || ':' || p_request_id::text, 0));
    SELECT * INTO receipt FROM public.transfer_submission_receipts WHERE actor_id = actor AND request_id = p_request_id;
    IF FOUND THEN
        IF receipt.operation <> 'discrepancy' OR receipt.payload IS DISTINCT FROM payload THEN
            RAISE EXCEPTION 'Request ID is already used for different details' USING ERRCODE = '22023';
        END IF;
        RETURN receipt.result;
    END IF;

    IF p_item_index IS NULL OR p_item_index < 0 OR NOT (qty BETWEEN 0 AND 1000000000) OR coalesce(length(btrim(p_notes)),0) NOT BETWEEN 1 AND 2000
        OR p_action IS NULL OR p_action NOT IN ('accept','investigate','claim','adjust','reject','recount','dispose','replace')
        OR p_discrepancy IS NULL OR p_discrepancy NOT IN ('shortage','overage','damaged','wrong_item','missing')
        OR (p_action IN ('claim','adjust','reject') AND coalesce(length(btrim(p_reason)),0) = 0)
        OR (p_action = 'claim' AND (p_claim_amount IS NULL OR NOT (p_claim_amount > 0 AND p_claim_amount <= 1000000000)))
        OR (p_action = 'replace' AND qty = 0) THEN
        RAISE EXCEPTION 'Valid discrepancy details are required' USING ERRCODE = '22023';
    END IF;

    -- Serialize decisions on the same transfer, including requests from different employees.
    PERFORM pg_advisory_xact_lock(hashtextextended('discrepancy:' || p_job_id::text, 0));
    SELECT * INTO job FROM public.wms_jobs WHERE id = p_job_id AND transfer_status = 'Received';
    line := job.line_items -> p_item_index;
    quantities := private.received_transfer_line_quantities(p_job_id, p_item_index);
    expected := (quantities->>'expected')::numeric;
    received := (quantities->>'received')::numeric;
    IF line IS NULL OR line->>'status' = 'Resolved' OR expected IS NULL OR received IS NULL
        OR (expected = received AND coalesce(line->>'condition','Good') <> 'Damaged')
        OR NOT (expected BETWEEN 0 AND 1000000000) OR NOT (received BETWEEN 0 AND 1000000000) THEN
        RAISE EXCEPTION 'An unresolved received line with saved counts is required' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.discrepancy_resolutions r
        WHERE r.transfer_id = job.id::text AND r.line_item_index = p_item_index
          AND r.resolution_status IS DISTINCT FROM 'rejected'
          AND (r.resolution_type = p_action OR r.resolution_type IN ('accept','reject','adjust','dispose','replace'))
    ) THEN
        RAISE EXCEPTION 'A decision is already recorded for this transfer line' USING ERRCODE = '22023';
    END IF;
    line_product_id := coalesce(line->>'productId', line->>'product_id', line->>'id')::uuid;

    IF qty > 0 AND coalesce(line->>'condition','Good') <> 'Damaged'
        AND ((p_action = 'reject' AND p_discrepancy <> 'shortage') OR p_action = 'dispose') THEN
        SELECT * INTO product FROM public.products p
        WHERE p.site_id = job.dest_site_id AND (p.id = line_product_id OR p.sku = line->>'sku')
        ORDER BY (p.id = line_product_id) DESC, p.id LIMIT 1;
        IF product.id IS NULL THEN RAISE EXCEPTION 'Destination product not available for adjustment'; END IF;
        adjustment_id := gen_random_uuid();
        INSERT INTO public.inventory_requests (id, product_id, product_name, product_sku, site_id, country_code,
            change_type, requested_by, status, adjustment_type, adjustment_qty, adjustment_reason)
        VALUES (adjustment_id, product.id::text, product.name, product.sku, job.dest_site_id::text, job.country_code,
            'stock_adjustment', actor::text, 'pending', 'OUT', qty, 'Transfer discrepancy ' || resolution_id::text);
    END IF;

    IF p_action = 'replace' THEN
        SELECT * INTO product FROM public.products p
        WHERE p.site_id = job.source_site_id AND (p.id = line_product_id OR p.sku = line->>'sku')
        ORDER BY (p.id = line_product_id) DESC, p.id LIMIT 1;
        IF product.id IS NULL THEN RAISE EXCEPTION 'Source product not available for replacement'; END IF;
        replacement_id := gen_random_uuid();
        INSERT INTO public.wms_jobs (id, site_id, source_site_id, dest_site_id, type, status, transfer_status,
            priority, country_code, items_count, line_items, job_number, notes, delivery_method)
        VALUES (replacement_id, job.source_site_id, job.source_site_id, job.dest_site_id, 'TRANSFER', 'Pending', 'Requested',
            job.priority, job.country_code, 1, jsonb_build_array(jsonb_build_object(
                'productId', product.id, 'name', product.name, 'sku', product.sku, 'unit', product.unit, 'size', product.size,
                'expectedQty', qty, 'pickedQty', 0, 'status', 'Pending')),
            upper(left(replace(replacement_id::text, '-', ''), 12)), 'Replacement for discrepancy ' || resolution_id::text, job.delivery_method);
    END IF;

    INSERT INTO public.discrepancy_resolutions (id, transfer_id, line_item_index, product_id, expected_qty, received_qty,
        discrepancy_type, resolution_type, resolution_status, resolution_notes, reason_code, claim_amount,
        reported_by, site_id, resolve_qty, replacement_job_id)
    VALUES (resolution_id, job.id::text, p_item_index, line_product_id, expected, received, p_discrepancy, p_action,
        CASE WHEN p_action = 'accept' THEN 'closed' ELSE 'pending' END, p_notes, p_reason,
        CASE WHEN p_action = 'claim' THEN p_claim_amount END, actor::text, job.dest_site_id, qty, replacement_id::text);

    IF p_action = 'claim' THEN
        claim_id := gen_random_uuid();
        INSERT INTO public.discrepancy_claims (id, resolution_id, claim_type, claim_status, claim_amount,
            carrier_name, tracking_number, notes)
        VALUES (claim_id, resolution_id, CASE WHEN job.delivery_method = 'External' THEN 'carrier' ELSE 'internal' END,
            'submitted', p_claim_amount, job.external_carrier_name, job.tracking_number, p_notes);
    END IF;

    results := jsonb_build_object('resolutionId', resolution_id, 'claimId', claim_id,
        'replacementId', replacement_id, 'adjustmentId', adjustment_id);
    INSERT INTO public.transfer_submission_receipts (request_id, operation, payload, result)
    VALUES (p_request_id, 'discrepancy', payload, results);
    RETURN results;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_transfer_discrepancy(uuid, uuid, integer, text, text, numeric, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_transfer_discrepancy(uuid, uuid, integer, text, text, numeric, text, text, numeric) TO authenticated;
COMMIT;
