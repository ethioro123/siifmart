-- A cashier opens a short-lived request. A separate signed-in supervisor approves
-- it and the originating cashier can redeem it once while still on the same shift.
CREATE TABLE IF NOT EXISTS private.pos_supervisor_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id uuid NOT NULL REFERENCES public.shifts(id),
    cashier_id uuid NOT NULL REFERENCES public.employees(id),
    override_type text NOT NULL CHECK (override_type IN ('cart_void','no_sale_drawer_kick')),
    reason_code text NOT NULL,
    reason_details text,
    original_value numeric NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '3 minutes'),
    consumed_at timestamptz
);
ALTER TABLE private.pos_supervisor_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pos_supervisor_requests FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.pos_supervisory_overrides FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS pos_overrides_insert ON public.pos_supervisory_overrides;

CREATE TABLE IF NOT EXISTS private.pos_cash_drawer_sales (
    sale_id uuid PRIMARY KEY REFERENCES public.sales(id),
    consumed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE private.pos_cash_drawer_sales ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.pos_cash_drawer_sales FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_pos_supervisor_approval(
    p_site uuid, p_type text, p_reason text, p_details text, p_value numeric
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE counter public.shifts%ROWTYPE; request_id uuid;
BEGIN
    IF auth.uid() IS NULL OR NOT private.has_active_operational_employee()
       OR p_value IS NULL OR p_value < 0 OR p_value > 1000000000
       OR p_reason IS NULL
       OR NOT (CASE p_type
         WHEN 'cart_void' THEN p_reason IN ('customer_walkout','wrong_item_scanned','pricing_dispute',
           'accidental_duplicate','damaged_defective_item','manager_discretion_courtesy','other_authorized')
         WHEN 'no_sale_drawer_kick' THEN p_value = 0 AND p_reason IN
           ('change_making','till_audit_inspection','cash_drawer_jam','other_authorized')
         ELSE false END)
    THEN RAISE EXCEPTION 'A valid POS approval request is required' USING ERRCODE='42501'; END IF;

    SELECT * INTO counter FROM public.shifts
    WHERE cashier_id=auth.uid() AND site_id=p_site AND status='Open'
    ORDER BY start_time DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND OR public.is_site_in_my_authorized_scope(counter.site_id::text,counter.country_code) IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'An active counter in your scope is required' USING ERRCODE='42501'; END IF;

    INSERT INTO private.pos_supervisor_requests(shift_id,cashier_id,override_type,reason_code,reason_details,original_value)
    VALUES(counter.id,auth.uid(),p_type,p_reason,left(nullif(btrim(p_details),''),500),p_value)
    RETURNING id INTO request_id;
    RETURN request_id;
END $$;

CREATE OR REPLACE FUNCTION public.approve_pos_supervisor_request(p_request uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.pos_supervisor_requests%ROWTYPE; counter public.shifts%ROWTYPE;
    supervisor public.employees%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT private.has_active_operational_employee()
       OR coalesce(public.get_my_role(),'') NOT IN ('group_ceo','country_managing_director',
          'country_operations_director','country_finance_director','regional_operations_manager',
          'store_manager','assistant_store_manager','shift_supervisor')
    THEN RAISE EXCEPTION 'An active supervisor is required' USING ERRCODE='42501'; END IF;

    SELECT * INTO r FROM private.pos_supervisor_requests WHERE id=p_request FOR UPDATE;
    IF NOT FOUND OR r.cashier_id=auth.uid() OR r.expires_at<=clock_timestamp() OR r.consumed_at IS NOT NULL
    THEN RAISE EXCEPTION 'An independent supervisor and a current request are required' USING ERRCODE='42501'; END IF;
    SELECT * INTO counter FROM public.shifts WHERE id=r.shift_id AND status='Open' FOR UPDATE;
    IF NOT FOUND OR counter.cashier_id IS DISTINCT FROM r.cashier_id
       OR public.is_site_in_my_authorized_scope(counter.site_id::text,counter.country_code) IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'Counter is outside the supervisor scope' USING ERRCODE='42501'; END IF;
    SELECT * INTO STRICT supervisor FROM public.employees WHERE id=auth.uid();

    INSERT INTO public.pos_supervisory_overrides(id,country_code,site_id,shift_id,cashier_id,cashier_name,
      supervisor_id,supervisor_name,supervisor_role,override_type,reason_code,reason_details,original_value,override_value)
    VALUES(r.id,counter.country_code,counter.site_id::text,counter.id::text,r.cashier_id::text,counter.cashier_name,
      supervisor.id::text,supervisor.name,public.get_my_role(),r.override_type,r.reason_code,r.reason_details,r.original_value,0)
    ON CONFLICT (id) DO NOTHING;
    RETURN r.id;
END $$;

CREATE OR REPLACE FUNCTION public.consume_pos_drawer_or_void(p_id uuid, p_type text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r private.pos_supervisor_requests%ROWTYPE; counter public.shifts%ROWTYPE;
    receipt public.sales%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR NOT private.has_active_operational_employee() THEN RETURN false; END IF;

    IF p_type = 'cash_sale' THEN
        SELECT * INTO receipt FROM public.sales WHERE id=p_id AND cashier_id=auth.uid()
          AND status='Completed' AND lower(payment_method)='cash'
          AND created_at>clock_timestamp()-interval '90 seconds';
        IF NOT FOUND THEN RETURN false; END IF;
        SELECT * INTO counter FROM public.shifts WHERE id=receipt.shift_id AND status='Open'
          AND cashier_id=auth.uid() AND site_id=receipt.site_id AND country_code=receipt.country_code FOR UPDATE;
        IF NOT FOUND OR public.is_site_in_my_authorized_scope(counter.site_id::text,counter.country_code) IS DISTINCT FROM true
        THEN RETURN false; END IF;
        INSERT INTO private.pos_cash_drawer_sales(sale_id) VALUES(p_id) ON CONFLICT DO NOTHING;
        RETURN FOUND;
    END IF;

    SELECT * INTO r FROM private.pos_supervisor_requests WHERE id=p_id AND cashier_id=auth.uid()
       AND override_type=p_type FOR UPDATE;
    IF NOT FOUND OR r.expires_at<=clock_timestamp() OR r.consumed_at IS NOT NULL THEN RETURN false; END IF;
    SELECT * INTO counter FROM public.shifts WHERE id=r.shift_id AND status='Open'
       AND cashier_id=auth.uid() FOR UPDATE;
    IF NOT FOUND OR public.is_site_in_my_authorized_scope(counter.site_id::text,counter.country_code) IS DISTINCT FROM true
    THEN RETURN false; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.pos_supervisory_overrides WHERE id=r.id) THEN RETURN false; END IF;
    UPDATE private.pos_supervisor_requests SET consumed_at=clock_timestamp() WHERE id=r.id;
    RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.request_pos_supervisor_approval(uuid,text,text,text,numeric),
    public.approve_pos_supervisor_request(uuid), public.consume_pos_drawer_or_void(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_pos_supervisor_approval(uuid,text,text,text,numeric),
    public.approve_pos_supervisor_request(uuid), public.consume_pos_drawer_or_void(uuid,text) TO authenticated;

-- Legacy clients may still supply the old metadata argument. Approval and
-- settlement remain separate server-side decisions by authorized staff.
CREATE OR REPLACE FUNCTION private.submit_fulfillment_return(p_request uuid, p_sale uuid, p_site uuid, p_country text, p_lines jsonb, p_refund_method text DEFAULT NULL::text, p_customer_phone text DEFAULT NULL::text, p_dual_control_meta jsonb DEFAULT NULL::jsonb)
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
    false,
    false
  );

  RETURN jsonb_build_object(
    'id', p_request,
    'status', 'pending',
    'refundAmount', total
  );
END;
$function$;
