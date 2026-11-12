-- 20261113_pos_returns_weighted_and_settlement.sql
-- Fixes POS/Fulfillment returns:
-- 1. Allows weighted/decimal item quantities (up to 3 decimal places) in returns & restock requests.
-- 2. Captures refund tender method, customer phone, and dual-control verification metadata.
-- 3. Adds settled status & atomic settle_fulfillment_return RPC that updates sales.status ('Partially Refunded' / 'Refunded')
--    and prevents double-returning quantities from settled return requests.

DROP POLICY IF EXISTS inv_requests_merchandising_prepare ON public.inventory_requests;

ALTER TABLE public.inventory_requests
  ALTER COLUMN adjustment_qty TYPE numeric USING adjustment_qty::numeric;

CREATE POLICY inv_requests_merchandising_prepare
  ON public.inventory_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (lower(public.get_my_role()) = 'merchandising_specialist'::text)
    AND private.merchandising_site_scope(site_id, (country_code)::text)
    AND (change_type = 'edit'::text)
    AND (status = 'pending'::text)
    AND (approved_by IS NULL)
    AND (approved_at IS NULL)
    AND (rejected_by IS NULL)
    AND (rejected_at IS NULL)
    AND (adjustment_qty IS NULL)
    AND (adjustment_type IS NULL)
    AND ((adjustment_reason LIKE 'PRICE_CHANGE%'::text) OR (adjustment_reason LIKE 'MERCHANDISING:%'::text))
    AND (product_id IS NOT NULL)
    AND (EXISTS (
      SELECT 1
      FROM public.products product
      WHERE ((product.id)::text = inventory_requests.product_id)
        AND ((product.site_id)::text = inventory_requests.site_id)
    ))
  );

ALTER TABLE public.fulfillment_return_requests
  ADD COLUMN IF NOT EXISTS refund_method text,
  ADD COLUMN IF NOT EXISTS customer_phone text,
  ADD COLUMN IF NOT EXISTS supervisor_pin_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS hq_otp_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS settlement_reference text,
  ADD COLUMN IF NOT EXISTS settlement_notes text,
  ADD COLUMN IF NOT EXISTS settled_by uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS settled_at timestamptz;

ALTER TABLE public.fulfillment_return_requests
  DROP CONSTRAINT IF EXISTS fulfillment_return_requests_status_check;

ALTER TABLE public.fulfillment_return_requests
  ADD CONSTRAINT fulfillment_return_requests_status_check
  CHECK (status IN ('pending', 'approved', 'settled', 'rejected'));

ALTER TABLE public.fulfillment_return_requests
  DROP CONSTRAINT IF EXISTS fulfillment_return_requests_refund_method_check;

ALTER TABLE public.fulfillment_return_requests
  ADD CONSTRAINT fulfillment_return_requests_refund_method_check
  CHECK (
    refund_method IS NULL
    OR refund_method IN ('STORE_CREDIT', 'TELEBIRR', 'CBE_BIRR', 'M_PESA', 'CASH')
  );

CREATE OR REPLACE FUNCTION private.return_sale_lookup(
  p_ref text,
  p_site uuid,
  p_country text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  sale public.sales%ROWTYPE;
  count_matches integer;
  actor public.employees%ROWTYPE;
  items jsonb;
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(status) = 'active';

  IF actor.id IS NULL
     OR nullif(trim(p_ref), '') IS NULL
     OR NOT public.is_site_in_my_authorized_scope(p_site::text, p_country)
     OR (actor.role <> 'group_ceo' AND actor.site_id IS DISTINCT FROM p_site)
     OR NOT public.is_country_in_my_authorized_scope(p_country) THEN
    RAISE EXCEPTION 'Exact receipt and authorized facility required' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO count_matches
  FROM public.sales
  WHERE site_id = p_site
    AND country_code = p_country
    AND (id::text = trim(p_ref) OR receipt_number = trim(p_ref));

  IF count_matches <> 1 THEN
    RAISE EXCEPTION 'One exact receipt could not be found at this facility';
  END IF;

  SELECT * INTO sale
  FROM public.sales
  WHERE site_id = p_site
    AND country_code = p_country
    AND (id::text = trim(p_ref) OR receipt_number = trim(p_ref));

  IF sale.status NOT IN ('Completed', 'Partially Refunded') THEN
    RAISE EXCEPTION 'This receipt is not eligible for return intake';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', si.id,
      'productId', si.product_id,
      'name', si.product_name,
      'quantity', greatest(
        0,
        si.quantity - coalesce((
          SELECT sum((l->>'quantity')::numeric)
          FROM public.fulfillment_return_requests r
          CROSS JOIN LATERAL jsonb_array_elements(r.lines) l
          WHERE r.sale_id = sale.id
            AND r.status IN ('pending', 'approved', 'settled')
            AND l->>'saleItemId' = si.id::text
        ), 0)
      ),
      'price', CASE WHEN total.extended > 0 THEN round(si.price * sale.total / total.extended, 2) ELSE 0 END
    ) ORDER BY si.id
  ) INTO items
  FROM public.sale_items si
  CROSS JOIN LATERAL (
    SELECT sum(quantity * price) AS extended
    FROM public.sale_items
    WHERE sale_id = sale.id
  ) total
  WHERE si.sale_id = sale.id;

  RETURN jsonb_build_object(
    'id', sale.id,
    'receiptNumber', sale.receipt_number,
    'siteId', sale.site_id,
    'countryCode', sale.country_code,
    'currency', sale.currency,
    'items', coalesce(items, '[]'),
    'total', sale.total
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.return_sale_lookup(
  p_ref text,
  p_site uuid,
  p_country text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.return_sale_lookup(p_ref, p_site, p_country);
$function$;

DROP FUNCTION IF EXISTS private.submit_fulfillment_return(uuid, uuid, uuid, text, jsonb);
DROP FUNCTION IF EXISTS private.submit_fulfillment_return(uuid, uuid, uuid, text, jsonb, text, text, jsonb);

CREATE OR REPLACE FUNCTION private.submit_fulfillment_return(
  p_request uuid,
  p_sale uuid,
  p_site uuid,
  p_country text,
  p_lines jsonb,
  p_refund_method text DEFAULT NULL,
  p_customer_phone text DEFAULT NULL,
  p_dual_control_meta jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.sales%ROWTYPE;
  si public.sale_items%ROWTYPE;
  actor public.employees%ROWTYPE;
  existing public.fulfillment_return_requests%ROWTYPE;
  line jsonb;
  normalized jsonb := '[]';
  qty numeric;
  already numeric;
  total numeric := 0;
  extended numeric;
  refund numeric;
  duplicate_ids text[] := '{}';
  v_method text := NULLIF(upper(btrim(coalesce(p_refund_method, ''))), '');
  v_phone text := NULLIF(btrim(coalesce(p_customer_phone, '')), '');
  v_sup_verified boolean := coalesce((p_dual_control_meta->>'supervisorVerified')::boolean, false);
  v_hq_verified boolean := coalesce((p_dual_control_meta->>'hqOtpVerified')::boolean, false);
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(status) = 'active';

  SELECT * INTO s
  FROM public.sales
  WHERE id = p_sale
  FOR UPDATE;

  IF actor.id IS NULL
     OR s.id IS NULL
     OR p_site IS DISTINCT FROM s.site_id
     OR p_country IS DISTINCT FROM s.country_code
     OR NOT public.is_site_in_my_authorized_scope(s.site_id::text, s.country_code)
     OR NOT public.is_country_in_my_authorized_scope(s.country_code)
     OR (actor.role <> 'group_ceo' AND actor.site_id IS DISTINCT FROM s.site_id) THEN
    RAISE EXCEPTION 'Return intake is outside the authorized facility' USING ERRCODE = '42501';
  END IF;

  IF v_method IS NOT NULL THEN
    IF v_method NOT IN ('STORE_CREDIT', 'TELEBIRR', 'CBE_BIRR', 'M_PESA', 'CASH') THEN
      RAISE EXCEPTION 'Unsupported refund tender method %', v_method;
    END IF;
    IF s.country_code = 'KE' AND v_method IN ('TELEBIRR', 'CBE_BIRR') THEN
      RAISE EXCEPTION 'Tender method % is not available in Kenya', v_method;
    END IF;
    IF s.country_code = 'ET' AND v_method = 'M_PESA' THEN
      RAISE EXCEPTION 'Tender method % is not available in Ethiopia', v_method;
    END IF;
    IF v_method <> 'CASH' AND v_phone IS NOT NULL AND length(v_phone) < 7 THEN
      RAISE EXCEPTION 'Customer mobile number must be at least 7 characters';
    END IF;
  END IF;

  SELECT * INTO existing
  FROM public.fulfillment_return_requests
  WHERE id = p_request;

  IF existing.id IS NOT NULL THEN
    IF existing.sale_id <> s.id
       OR existing.requested_by <> actor.id
       OR existing.request_fingerprint IS DISTINCT FROM md5(p_lines::text) THEN
      RAISE EXCEPTION 'Return retry does not match original request';
    END IF;
    RETURN jsonb_build_object(
      'id', existing.id,
      'status', existing.status,
      'refundAmount', existing.refund_amount
    );
  END IF;

  IF p_request IS NULL
     OR s.status NOT IN ('Completed', 'Partially Refunded')
     OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'An eligible receipt and return lines are required';
  END IF;

  SELECT sum(quantity * price) INTO extended
  FROM public.sale_items
  WHERE sale_id = s.id;

  IF extended IS NULL OR extended <= 0 OR s.total < 0 THEN
    RAISE EXCEPTION 'Original paid amounts require supervisor review';
  END IF;

  FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    SELECT * INTO si
    FROM public.sale_items
    WHERE id = (line->>'saleItemId')::uuid
      AND sale_id = s.id;

    qty := round((line->>'quantity')::numeric, 3);
    IF si.id IS NULL
       OR si.product_id IS NULL
       OR si.id::text = ANY(duplicate_ids)
       OR qty IS NULL
       OR qty::text IN ('NaN', 'Infinity', '-Infinity')
       OR qty <= 0
       OR qty IS DISTINCT FROM (line->>'quantity')::numeric
       OR length(trim(coalesce(line->>'reason', ''))) < 3
       OR coalesce(line->>'action', '') NOT IN ('Restock', 'Discard', 'Repair')
       OR coalesce(line->>'condition', '') NOT IN ('New / Sealed', 'Open Box', 'Damaged') THEN
      RAISE EXCEPTION 'Return lines require valid quantities (up to 3 decimals), reason, condition and disposition';
    END IF;

    IF line->>'action' = 'Restock' AND line->>'condition' <> 'New / Sealed' THEN
      RAISE EXCEPTION 'Only sealed goods can be proposed for restock; hold other returns for review';
    END IF;

    SELECT coalesce(sum((l->>'quantity')::numeric), 0) INTO already
    FROM public.fulfillment_return_requests r
    CROSS JOIN LATERAL jsonb_array_elements(r.lines) l
    WHERE r.sale_id = s.id
      AND r.status IN ('pending', 'approved', 'settled')
      AND l->>'saleItemId' = si.id::text;

    IF qty + already > si.quantity THEN
      RAISE EXCEPTION 'Returned quantity exceeds the unreturned original sale line';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.products
      WHERE id = si.product_id AND site_id = s.site_id
    ) THEN
      RAISE EXCEPTION 'Original product requires site-specific stock review';
    END IF;

    refund := round(si.price * qty * s.total / extended, 2);
    total := total + refund;
    normalized := normalized || jsonb_build_array(
      jsonb_build_object(
        'saleItemId', si.id,
        'productId', si.product_id,
        'name', si.product_name,
        'quantity', qty,
        'reason', line->>'reason',
        'condition', line->>'condition',
        'action', line->>'action',
        'refundAmount', refund
      )
    );
    duplicate_ids := array_append(duplicate_ids, si.id::text);
  END LOOP;

  SELECT least(total, greatest(0, s.total - coalesce(sum(refund_amount), 0))) INTO total
  FROM public.fulfillment_return_requests
  WHERE sale_id = s.id
    AND status IN ('pending', 'approved', 'settled');

  PERFORM private.claim_fulfillment_stage(s.country_code, s.id::text, 'RETURNS');

  INSERT INTO public.fulfillment_return_requests (
    id,
    sale_id,
    site_id,
    country_code,
    currency,
    lines,
    refund_amount,
    requested_by,
    request_fingerprint,
    refund_method,
    customer_phone,
    supervisor_pin_verified,
    hq_otp_verified
  ) VALUES (
    p_request,
    s.id,
    s.site_id,
    s.country_code,
    s.currency,
    normalized,
    total,
    actor.id,
    md5(p_lines::text),
    v_method,
    v_phone,
    v_sup_verified,
    v_hq_verified
  );

  RETURN jsonb_build_object(
    'id', p_request,
    'status', 'pending',
    'refundAmount', total
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_fulfillment_return(
  p_request uuid,
  p_sale uuid,
  p_site uuid,
  p_country text,
  p_lines jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.submit_fulfillment_return(p_request, p_sale, p_site, p_country, p_lines, NULL, NULL, NULL);
$function$;

CREATE OR REPLACE FUNCTION public.submit_fulfillment_return(
  p_request uuid,
  p_sale uuid,
  p_site uuid,
  p_country text,
  p_lines jsonb,
  p_refund_method text,
  p_customer_phone text,
  p_dual_control_meta jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.submit_fulfillment_return(
    p_request,
    p_sale,
    p_site,
    p_country,
    p_lines,
    p_refund_method,
    p_customer_phone,
    p_dual_control_meta
  );
$function$;

CREATE OR REPLACE FUNCTION private.decide_fulfillment_return(
  p_request uuid,
  p_approve boolean,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r public.fulfillment_return_requests%ROWTYPE;
  actor public.employees%ROWTYPE;
  line jsonb;
  s public.sales%ROWTYPE;
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(status) = 'active';

  SELECT * INTO r
  FROM public.fulfillment_return_requests
  WHERE id = p_request;

  SELECT * INTO s
  FROM public.sales
  WHERE id = r.sale_id
  FOR UPDATE;

  SELECT * INTO r
  FROM public.fulfillment_return_requests
  WHERE id = p_request
  FOR UPDATE;

  IF actor.id IS NULL
     OR r.id IS NULL
     OR actor.role NOT IN ('group_ceo', 'country_managing_director', 'country_finance_director', 'regional_finance_manager', 'store_manager')
     OR actor.id = r.requested_by
     OR NOT public.is_site_in_my_authorized_scope(r.site_id::text, r.country_code)
     OR NOT public.is_country_in_my_authorized_scope(r.country_code)
     OR length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Independent authorized supervisor and decision reason required' USING ERRCODE = '42501';
  END IF;

  IF r.status <> 'pending' THEN
    RETURN jsonb_build_object('id', r.id, 'status', r.status);
  END IF;

  IF p_approve IS NULL THEN
    RAISE EXCEPTION 'Choose approve or reject';
  END IF;

  IF p_approve THEN
    FOR line IN SELECT value FROM jsonb_array_elements(r.lines) LOOP
      IF line->>'action' = 'Restock' THEN
        INSERT INTO public.inventory_requests (
          product_id,
          product_name,
          product_sku,
          site_id,
          country_code,
          change_type,
          requested_by,
          requested_by_employee_id,
          status,
          adjustment_type,
          adjustment_qty,
          adjustment_reason
        )
        SELECT
          p.id::text,
          p.name,
          p.sku,
          r.site_id::text,
          r.country_code,
          'stock_adjustment',
          e.name,
          r.requested_by,
          'pending',
          'IN',
          round((line->>'quantity')::numeric, 3),
          'RMA restock request ' || r.id::text
        FROM public.products p
        JOIN public.employees e ON e.id = r.requested_by
        WHERE p.id = (line->>'productId')::uuid
          AND p.site_id = r.site_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Returned product is no longer available at this facility';
        END IF;
      END IF;
    END LOOP;

    UPDATE public.fulfillment_return_requests
    SET status = 'approved',
        decided_by = actor.id,
        decided_at = now(),
        decision_reason = trim(p_reason)
    WHERE id = r.id;
  ELSE
    UPDATE public.fulfillment_return_requests
    SET status = 'rejected',
        decided_by = actor.id,
        decided_at = now(),
        decision_reason = trim(p_reason)
    WHERE id = r.id;
  END IF;

  INSERT INTO public.system_logs (
    action,
    module,
    user_name,
    employee_id,
    site_id,
    country_code,
    entity_type,
    entity_id,
    details
  ) VALUES (
    'RETURN_DECIDED',
    'Fulfillment',
    actor.name,
    actor.id,
    r.site_id,
    r.country_code,
    'return',
    r.id::text,
    jsonb_build_object(
      'approved', p_approve,
      'creditAmount', r.refund_amount,
      'currency', r.currency,
      'refundMethod', r.refund_method,
      'reason', trim(p_reason),
      'settlement', 'separate'
    )
  );

  RETURN jsonb_build_object(
    'id', r.id,
    'status', CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.decide_fulfillment_return(
  p_request uuid,
  p_approve boolean,
  p_reason text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.decide_fulfillment_return(p_request, p_approve, p_reason);
$function$;

CREATE OR REPLACE FUNCTION private.settle_fulfillment_return(
  p_request uuid,
  p_refund_method text DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_customer_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r public.fulfillment_return_requests%ROWTYPE;
  s public.sales%ROWTYPE;
  actor public.employees%ROWTYPE;
  v_method text;
  v_ref text;
  v_phone text;
  v_notes text;
  v_role text;
  total_settled numeric := 0;
  new_sale_status text;
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(status) = 'active';

  SELECT * INTO r
  FROM public.fulfillment_return_requests
  WHERE id = p_request;

  IF actor.id IS NULL OR r.id IS NULL THEN
    RAISE EXCEPTION 'Return request and active authorized actor required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO s
  FROM public.sales
  WHERE id = r.sale_id
  FOR UPDATE;

  SELECT * INTO r
  FROM public.fulfillment_return_requests
  WHERE id = p_request
  FOR UPDATE;

  v_role := public.normalize_role(actor.role);
  IF NOT public.is_site_in_my_authorized_scope(r.site_id::text, r.country_code)
     OR NOT public.is_country_in_my_authorized_scope(r.country_code)
     OR actor.id = r.requested_by THEN
    RAISE EXCEPTION 'Independent authorized settlement approver required' USING ERRCODE = '42501';
  END IF;

  IF r.status = 'settled' THEN
    RETURN jsonb_build_object(
      'id', r.id,
      'status', r.status,
      'refundMethod', r.refund_method,
      'settlementReference', r.settlement_reference,
      'saleStatus', s.status
    );
  END IF;

  IF r.status <> 'approved' THEN
    RAISE EXCEPTION 'Return must be credit-approved before settlement (current: %)', r.status;
  END IF;

  v_method := coalesce(
    nullif(upper(btrim(coalesce(p_refund_method, ''))), ''),
    r.refund_method,
    'STORE_CREDIT'
  );

  IF v_method NOT IN ('STORE_CREDIT', 'TELEBIRR', 'CBE_BIRR', 'M_PESA', 'CASH') THEN
    RAISE EXCEPTION 'Unsupported refund tender method %', v_method;
  END IF;

  IF r.country_code = 'KE' AND v_method IN ('TELEBIRR', 'CBE_BIRR') THEN
    RAISE EXCEPTION 'Tender method % is not allowed for Kenya returns', v_method;
  END IF;
  IF r.country_code = 'ET' AND v_method = 'M_PESA' THEN
    RAISE EXCEPTION 'Tender method % is not allowed for Ethiopia returns', v_method;
  END IF;

  IF v_method = 'CASH' THEN
    IF v_role NOT IN ('group_ceo', 'country_managing_director', 'country_finance_director', 'regional_finance_manager', 'cfo') THEN
      RAISE EXCEPTION 'Cash refund settlement requires Central HQ or Country/Regional Finance authorization'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_role NOT IN ('group_ceo', 'country_managing_director', 'country_finance_director', 'regional_finance_manager', 'cfo', 'store_manager') THEN
    RAISE EXCEPTION 'Authorized supervisor or finance role required to settle returns' USING ERRCODE = '42501';
  END IF;

  v_ref := btrim(coalesce(p_reference, ''));
  IF v_method = 'STORE_CREDIT' AND v_ref = '' THEN
    v_ref := 'CREDIT-' || upper(left(r.id::text, 8));
  ELSIF length(v_ref) < 4 THEN
    RAISE EXCEPTION 'Manual payout or reversal reference (minimum 4 characters) is required';
  END IF;

  v_phone := coalesce(nullif(btrim(coalesce(p_customer_phone, '')), ''), r.customer_phone);
  v_notes := NULLIF(btrim(coalesce(p_notes, '')), '');

  UPDATE public.fulfillment_return_requests
  SET status = 'settled',
      refund_method = v_method,
      customer_phone = v_phone,
      settlement_reference = v_ref,
      settlement_notes = v_notes,
      settled_by = actor.id,
      settled_at = now()
  WHERE id = r.id
  RETURNING * INTO r;

  SELECT coalesce(sum(refund_amount), 0) INTO total_settled
  FROM public.fulfillment_return_requests
  WHERE sale_id = s.id
    AND status = 'settled';

  new_sale_status := CASE
    WHEN total_settled >= s.total THEN 'Refunded'
    ELSE 'Partially Refunded'
  END;

  UPDATE public.sales
  SET status = new_sale_status,
      updated_at = now()
  WHERE id = s.id;

  INSERT INTO public.system_logs (
    action,
    module,
    user_name,
    employee_id,
    site_id,
    country_code,
    entity_type,
    entity_id,
    details
  ) VALUES (
    'RETURN_SETTLED',
    'Fulfillment',
    actor.name,
    actor.id,
    r.site_id,
    r.country_code,
    'return',
    r.id::text,
    jsonb_build_object(
      'refundMethod', r.refund_method,
      'settlementReference', r.settlement_reference,
      'creditAmount', r.refund_amount,
      'currency', r.currency,
      'saleId', s.id,
      'saleStatus', new_sale_status
    )
  );

  RETURN jsonb_build_object(
    'id', r.id,
    'status', 'settled',
    'refundMethod', r.refund_method,
    'settlementReference', r.settlement_reference,
    'saleStatus', new_sale_status
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_fulfillment_return(
  p_request uuid,
  p_refund_method text DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_customer_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.settle_fulfillment_return(p_request, p_refund_method, p_reference, p_notes, p_customer_phone);
$function$;

REVOKE ALL ON FUNCTION private.return_sale_lookup(text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.submit_fulfillment_return(uuid, uuid, uuid, text, jsonb, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.decide_fulfillment_return(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.settle_fulfillment_return(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.return_sale_lookup(text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_fulfillment_return(uuid, uuid, uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_fulfillment_return(uuid, uuid, uuid, text, jsonb, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_fulfillment_return(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_fulfillment_return(uuid, text, text, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.return_sale_lookup(text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_fulfillment_return(uuid, uuid, uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_fulfillment_return(uuid, uuid, uuid, text, jsonb, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_fulfillment_return(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.settle_fulfillment_return(uuid, text, text, text, text) TO authenticated;
