BEGIN;

CREATE TABLE public.transfer_submission_receipts (
    actor_id uuid NOT NULL DEFAULT auth.uid(),
    request_id uuid NOT NULL,
    operation text NOT NULL CHECK (operation IN ('bulk', 'discrepancy')),
    payload jsonb NOT NULL,
    result jsonb NOT NULL,
    PRIMARY KEY (actor_id, request_id)
);
ALTER TABLE public.transfer_submission_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transfer_submission_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.transfer_submission_receipts TO authenticated;
CREATE POLICY transfer_submission_receipts_read ON public.transfer_submission_receipts
    FOR SELECT TO authenticated USING (actor_id = (SELECT auth.uid()));
CREATE POLICY transfer_submission_receipts_insert ON public.transfer_submission_receipts
    FOR INSERT TO authenticated WITH CHECK (actor_id = (SELECT auth.uid()));

CREATE FUNCTION public.submit_bulk_distribution(p_request_id uuid, p_source uuid, p_allocations jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    actor uuid := auth.uid();
    source public.sites%ROWTYPE;
    destination public.sites%ROWTYPE;
    item record;
    allocation record;
    product public.products%ROWTYPE;
    payload jsonb := jsonb_build_object('source', p_source, 'allocations', p_allocations);
    receipt public.transfer_submission_receipts%ROWTYPE;
    manifest jsonb;
    job_id uuid;
    results jsonb := '[]';
BEGIN
    IF actor IS NULL OR p_request_id IS NULL THEN RAISE EXCEPTION 'Authenticated request required' USING ERRCODE = '42501'; END IF;
    SELECT * INTO source FROM public.sites WHERE id = p_source AND status = 'Active';
    IF source.id IS NULL OR source.country IS DISTINCT FROM public.get_my_country_code()
        OR public.is_site_in_my_authorized_scope(p_source::text, source.country) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Authorized source facility required' USING ERRCODE = '42501';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || ':' || p_request_id::text, 0));
    SELECT * INTO receipt FROM public.transfer_submission_receipts WHERE actor_id = actor AND request_id = p_request_id;
    IF FOUND THEN
        IF receipt.operation <> 'bulk' OR receipt.payload IS DISTINCT FROM payload THEN
            RAISE EXCEPTION 'Request ID is already used for different details' USING ERRCODE = '22023';
        END IF;
        RETURN receipt.result;
    END IF;

    IF jsonb_typeof(p_allocations) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Allocations must be an array'; END IF;
    IF jsonb_array_length(p_allocations) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid allocation count'; END IF;
    FOR item IN
        SELECT product_id, sum(quantity) AS quantity, bool_and(coalesce(quantity > 0 AND quantity <= 1000000000, false)) AS valid
        FROM jsonb_to_recordset(p_allocations) AS x(product_id uuid, quantity numeric)
        GROUP BY product_id ORDER BY product_id
    LOOP
        SELECT * INTO product FROM public.products WHERE id = item.product_id AND site_id = source.id;
        IF product.id IS NULL OR NOT item.valid OR item.quantity > product.stock THEN
            RAISE EXCEPTION 'Allocation exceeds available source stock or is invalid' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    FOR allocation IN
        SELECT destination_id, jsonb_agg(to_jsonb(x) ORDER BY product_id) AS items
        FROM jsonb_to_recordset(p_allocations) AS x(destination_id uuid, product_id uuid, quantity numeric, measure boolean)
        GROUP BY destination_id ORDER BY destination_id
    LOOP
        SELECT * INTO destination FROM public.sites WHERE id = allocation.destination_id AND status = 'Active' AND type = 'Store';
        IF destination.id IS NULL OR destination.id = source.id OR destination.country IS DISTINCT FROM source.country THEN
            RAISE EXCEPTION 'Active destination store in the source country required' USING ERRCODE = '42501';
        END IF;
        SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'productId', p.id, 'sku', p.sku, 'name', p.name, 'image', '',
            'unit', p.unit, 'size', p.size, 'packQuantity', p.pack_quantity, 'customAttributes', p.custom_attributes,
            'price', p.price, 'retailPrice', p.price, 'costPrice', p.cost_price, 'brand', p.brand, 'category', p.category,
            'barcode', p.barcode, 'packageType', p.custom_attributes->'packaging'->>'packageType',
            'expectedQty', x.quantity, 'requestedMeasureQty', CASE WHEN x.measure THEN x.quantity END,
            'pickedQty', 0, 'status', 'Pending')) ORDER BY p.id)
        INTO manifest
        FROM (
            SELECT product_id, sum(quantity) AS quantity, bool_or(measure) AS measure
            FROM jsonb_to_recordset(allocation.items) AS a(product_id uuid, quantity numeric, measure boolean)
            GROUP BY product_id
        ) x JOIN public.products p ON p.id = x.product_id AND p.site_id = source.id;
        IF manifest IS NULL THEN RAISE EXCEPTION 'Source products unavailable'; END IF;

        job_id := gen_random_uuid();
        INSERT INTO public.wms_jobs (id, site_id, source_site_id, dest_site_id, type, status, transfer_status,
            priority, country_code, items_count, line_items, job_number, order_ref, location)
        VALUES (job_id, source.id, source.id, destination.id, 'TRANSFER', 'Pending', 'Requested',
            'Normal', source.country, jsonb_array_length(manifest), manifest,
            upper(left(replace(job_id::text, '-', ''), 12)), p_request_id::text, 'Bulk Distribution');
        results := results || jsonb_build_array(job_id);
    END LOOP;

    INSERT INTO public.transfer_submission_receipts (request_id, operation, payload, result)
    VALUES (p_request_id, 'bulk', payload, results);
    RETURN results;
END;
$$;

-- Private arrival quantities become available to authorized destination reviewers only after receipt.
CREATE FUNCTION private.received_transfer_line_quantities(p_job_id uuid, p_item_index integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    job public.wms_jobs%ROWTYPE;
    line jsonb;
    original jsonb;
BEGIN
    SELECT * INTO job FROM public.wms_jobs WHERE id = p_job_id AND type = 'TRANSFER' AND transfer_status = 'Received';
    IF job.id IS NULL OR public.get_my_employee_id() IS NULL OR p_item_index IS NULL OR p_item_index < 0
        OR job.country_code IS DISTINCT FROM public.get_my_country_code()
        OR public.is_site_in_my_authorized_scope(job.dest_site_id::text, job.country_code) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Received transfer at an authorized destination required' USING ERRCODE = '42501';
    END IF;
    line := job.line_items -> p_item_index;
    SELECT items -> p_item_index INTO original FROM private.transfer_receipt_manifests WHERE job_id = p_job_id;
    original := coalesce(original, line);
    IF line IS NULL THEN RAISE EXCEPTION 'Received transfer line is unavailable'; END IF;
    RETURN jsonb_build_object(
        'expected', coalesce(original->>'deliveredQty', original->>'requestedMeasureQty', original->>'dispatchedQty',
            original->>'shippedQty', original->>'packedQty', original->>'pickedQty', original->>'expectedQty', original->>'quantity')::numeric,
        'received', coalesce(line->>'receivedQty', line->>'received_qty')::numeric
    );
END;
$$;
REVOKE ALL ON FUNCTION private.received_transfer_line_quantities(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.received_transfer_line_quantities(uuid, integer) TO authenticated;

CREATE FUNCTION public.get_received_transfer_line_quantities(p_job_id uuid, p_item_index integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
    SELECT private.received_transfer_line_quantities(p_job_id, p_item_index);
$$;
REVOKE ALL ON FUNCTION public.get_received_transfer_line_quantities(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_received_transfer_line_quantities(uuid, integer) TO authenticated;

CREATE FUNCTION public.submit_transfer_discrepancy(p_request_id uuid, p_job_id uuid, p_item_index integer,
    p_discrepancy text, p_action text, p_quantity integer, p_notes text, p_reason text, p_claim_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    actor uuid := auth.uid();
    job public.wms_jobs%ROWTYPE;
    line jsonb;
    manifest jsonb;
    expected numeric;
    received numeric;
    qty integer := coalesce(p_quantity, 0);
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

    IF p_item_index IS NULL OR p_item_index < 0 OR qty < 0 OR coalesce(length(btrim(p_notes)),0) NOT BETWEEN 1 AND 2000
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
        OR expected <> trunc(expected) OR received <> trunc(received) THEN
        RAISE EXCEPTION 'An unresolved received line with whole-number counts is required' USING ERRCODE = '22023';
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

    IF p_action IN ('accept','reject','adjust','dispose','replace') THEN
        manifest := jsonb_set(job.line_items, ARRAY[p_item_index::text,'status'], '"Resolved"');
        UPDATE public.wms_jobs SET line_items = manifest,
            status = CASE WHEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(manifest) x WHERE x->>'status' NOT IN ('Completed','Resolved'))
                THEN 'Completed' ELSE 'In-Progress' END
        WHERE id = job.id AND transfer_status = 'Received' AND line_items = job.line_items;
        IF NOT FOUND THEN RAISE EXCEPTION 'Transfer line update could not be confirmed' USING ERRCODE = '42501'; END IF;
    END IF;

    results := jsonb_build_object('resolutionId', resolution_id, 'claimId', claim_id,
        'replacementId', replacement_id, 'adjustmentId', adjustment_id);
    INSERT INTO public.transfer_submission_receipts (request_id, operation, payload, result)
    VALUES (p_request_id, 'discrepancy', payload, results);
    RETURN results;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_bulk_distribution(uuid, uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_transfer_discrepancy(uuid, uuid, integer, text, text, integer, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_bulk_distribution(uuid, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_transfer_discrepancy(uuid, uuid, integer, text, text, integer, text, text, numeric) TO authenticated;

COMMIT;
