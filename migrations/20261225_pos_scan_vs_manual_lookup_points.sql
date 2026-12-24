-- Track whether each POS sale item was added by barcode scan or manual product lookup,
-- persist that attribution on sale_items, and tie barcode scan compliance into Store Points.

ALTER TABLE public.sale_items
    ADD COLUMN IF NOT EXISTS entry_method text NOT NULL DEFAULT 'manual_lookup';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'sale_items_entry_method_check'
          AND conrelid = 'public.sale_items'::regclass
    ) THEN
        ALTER TABLE public.sale_items
            ADD CONSTRAINT sale_items_entry_method_check
            CHECK (entry_method IN ('scanned', 'manual_lookup'));
    END IF;
END $$;

ALTER TABLE private.store_performance_events
    ADD COLUMN IF NOT EXISTS scanned_items integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS manual_lookup_items integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.create_pos_sale_atomic(p_sale jsonb, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_actor public.employees%ROWTYPE;
  v_shift public.shifts%ROWTYPE;
  v_requested_shift uuid;
  v_site public.sites%ROWTYPE;
  v_product record;
  v_discount public.discount_codes%ROWTYPE;
  v_sale public.sales%ROWTYPE;
  v_sale_id uuid;
  v_country text;
  v_currency text;
  v_currency_decimals integer := 2;
  v_subtotal numeric := 0;
  v_discount_amount numeric := 0;
  v_tax numeric := 0;
  v_tax_base numeric := 0;
  v_line_tax numeric := 0;
  v_raw_total numeric := 0;
  v_total numeric := 0;
  v_rounding numeric := 0;
  v_amount_tendered numeric := 0;
  v_change numeric := 0;
  v_payment_method text;
  v_receipt text;
  v_customer_id uuid;
  v_customer_discount_uses integer := 0;
  v_discount_id text;
  v_config jsonb;
  v_country_config jsonb;
  v_tax_rules jsonb;
  v_rule jsonb;
  v_tax_enabled boolean := false;
  v_tax_rate numeric := 0;
  v_effective_price numeric;
  v_quantity numeric;
  v_entry_method text;
  v_clean_items jsonb := '[]'::jsonb;
  v_item jsonb;
BEGIN
  IF auth.role() NOT IN ('authenticated','service_role') THEN
    RAISE EXCEPTION 'Authenticated session required';
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A sale must contain at least one item';
  END IF;

  SELECT * INTO v_site
  FROM public.sites
  WHERE id = NULLIF(p_sale->>'site_id','')::uuid
  LIMIT 1;
  IF NOT FOUND OR lower(COALESCE(v_site.status,'')) NOT IN ('active','open') THEN
    RAISE EXCEPTION 'Active sale site not found';
  END IF;
  v_country := upper(COALESCE(NULLIF(v_site.country,''),'ET'));
  v_currency := COALESCE(NULLIF(v_site.currency,''),'ETB');

  IF auth.role() = 'authenticated' THEN
    SELECT e.* INTO v_actor
    FROM public.employees e
    WHERE e.id = auth.uid()
      AND COALESCE(lower(e.status),'active') = 'active'
    LIMIT 1;
    IF NOT FOUND OR NOT private.has_active_operational_employee()
       OR NOT private.is_pos_counter_operator()
       OR NOT public.is_site_in_my_authorized_scope(v_site.id::text, v_country) THEN
      RAISE EXCEPTION 'Sale site is outside the authenticated employee scope';
    END IF;
  END IF;

  SELECT COALESCE(c.decimals,2) INTO v_currency_decimals
  FROM public.currencies c WHERE c.code = v_currency LIMIT 1;
  IF NOT FOUND THEN v_currency_decimals := 2; END IF;

  v_sale_id := COALESCE(NULLIF(p_sale->>'id','')::uuid,gen_random_uuid());
  PERFORM pg_advisory_xact_lock(hashtextextended('pos-sale:'||v_sale_id::text,0));
  SELECT * INTO v_sale FROM public.sales WHERE id = v_sale_id FOR UPDATE;
  IF FOUND THEN
    IF v_sale.site_id IS DISTINCT FROM v_site.id OR v_sale.country_code IS DISTINCT FROM v_country
       OR (auth.role()='authenticated' AND v_sale.cashier_id IS DISTINCT FROM auth.uid()) THEN
      RAISE EXCEPTION 'Sale request identifier is already used';
    END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'product_id',si.product_id,'product_name',si.product_name,'quantity',si.quantity,
      'price',si.price,'cost_price',si.cost_price,'entry_method',si.entry_method
    )), '[]'::jsonb) INTO v_clean_items
    FROM public.sale_items si WHERE si.sale_id = v_sale_id;
    IF v_sale.fulfillment_status = 'Delivered' AND EXISTS (SELECT 1 FROM public.sale_items si WHERE si.sale_id=v_sale_id AND si.product_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.stock_movements sm WHERE sm.product_id=si.product_id AND sm.site_id=v_sale.site_id AND sm.type='OUT'
      AND sm.reason IN ('POS Sale — Receipt '||v_sale.receipt_number,'POS Sale — Receipt '||v_sale.id::text))) THEN
      RAISE EXCEPTION 'Existing sale requires stock reconciliation before retry';
    END IF;
  RETURN to_jsonb(v_sale) || jsonb_build_object('items',v_clean_items);
  END IF;

  IF auth.role()='authenticated' THEN
    v_requested_shift := nullif(p_sale->>'shift_id','')::uuid;
    IF v_requested_shift IS NULL AND coalesce(p_sale->>'sync_origin','online') IN ('offline_queue','retry') THEN
      RAISE EXCEPTION 'Queued receipt is missing its original counter shift' USING ERRCODE='42501';
    END IF;
    SELECT * INTO v_shift FROM public.shifts
    WHERE cashier_id=auth.uid() AND site_id=v_site.id AND country_code=v_country AND status='Open'
      AND (v_requested_shift IS NULL OR id=v_requested_shift)
    ORDER BY start_time DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The original cashier counter must be open' USING ERRCODE='42501';
    END IF;
  END IF;

  PERFORM p.id FROM public.products p WHERE p.id IN (SELECT COALESCE(NULLIF(value->>'product_id',''), NULLIF(value->>'id',''))::uuid FROM jsonb_array_elements(p_items) WHERE COALESCE((value->>'is_misc')::boolean, false) = false AND COALESCE(NULLIF(value->>'product_id',''), NULLIF(value->>'id',''), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') ORDER BY p.id FOR UPDATE;
  -- Rebuild every line from the current catalog. Browser names, prices, costs,
  -- stock, and country values are ignored.
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_quantity := NULLIF(v_item->>'quantity','')::numeric;
    IF v_quantity IS NULL OR v_quantity <= 0 OR v_quantity > 100000 THEN
      RAISE EXCEPTION 'Sale quantity must be positive and within the allowed range';
    END IF;
    IF COALESCE((v_item->>'is_misc')::boolean, false) = true
       OR COALESCE(NULLIF(v_item->>'product_id',''), NULLIF(v_item->>'id',''), '') ~* '^MISC-' THEN
      IF COALESCE(p_sale->>'type', 'In-Store') <> 'In-Store' THEN
        RAISE EXCEPTION 'Miscellaneous items are only supported for In-Store sales';
      END IF;
      IF COALESCE(NULLIF(v_item->>'product_id',''), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Catalog products cannot be processed as miscellaneous items';
      END IF;
      v_effective_price := NULLIF(v_item->>'price', '')::numeric;
      IF v_effective_price IS NULL
         OR v_effective_price <= 0
         OR v_effective_price > 1000000
         OR v_effective_price::text IN ('NaN', 'Infinity', '-Infinity') THEN
        RAISE EXCEPTION 'Miscellaneous item price must be positive and within the allowed range';
      END IF;
      v_subtotal := v_subtotal + (v_effective_price * v_quantity);
      v_clean_items := v_clean_items || jsonb_build_array(jsonb_build_object(
        'product_id', NULL,
        'product_name', left(COALESCE(NULLIF(btrim(v_item->>'product_name'), ''), NULLIF(btrim(v_item->>'name'), ''), 'Miscellaneous Item'), 120),
        'quantity', v_quantity,
        'price', v_effective_price,
        'cost_price', 0,
        'entry_method', 'manual_lookup',
        'is_misc', true
      ));
    ELSE
    SELECT p.id, p.name, p.price, p.sale_price, p.is_on_sale, p.cost_price, p.status, p.approval_status
      INTO v_product
    FROM public.products p
    WHERE p.id = COALESCE(NULLIF(v_item->>'product_id',''),NULLIF(v_item->>'id',''))::uuid
      AND p.site_id = v_site.id
      AND lower(COALESCE(p.status,'')) <> 'archived'
      AND lower(COALESCE(p.approval_status,'approved')) NOT IN ('rejected','pending','draft')
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product is unavailable at the selected site';
    END IF;
    v_effective_price := CASE
      WHEN COALESCE(v_product.is_on_sale,false) AND COALESCE(v_product.sale_price,0) > 0
        THEN v_product.sale_price
      ELSE v_product.price
    END;
    IF v_effective_price IS NULL OR v_effective_price < 0 THEN
      RAISE EXCEPTION 'Product has an invalid selling price';
    END IF;
    v_entry_method := CASE
      WHEN lower(COALESCE(v_item->>'entry_method','')) = 'scanned' THEN 'scanned'
      ELSE 'manual_lookup'
    END;
    v_subtotal := v_subtotal + (v_effective_price * v_quantity);
    v_clean_items := v_clean_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'quantity', v_quantity,
      'price', v_effective_price,
      'cost_price', v_product.cost_price,
      'entry_method', v_entry_method
    ));
    END IF;
  END LOOP;

  -- Load tenant tax settings and matching site jurisdiction from the trusted DB.
  SELECT to_jsonb(c) INTO v_config
  FROM public.system_config c
  ORDER BY c.created_at DESC NULLS LAST
  LIMIT 1;
  v_country_config := COALESCE(v_config->'country_configs'->v_country, '{}'::jsonb);
  v_tax_enabled := COALESCE(
    NULLIF(v_country_config->>'taxOnSelling','')::boolean,
    NULLIF(v_country_config->>'tax_on_selling','')::boolean,
    NULLIF(v_config->>'tax_on_selling','')::boolean,
    false
  );
  v_tax_rate := COALESCE(
    NULLIF(v_country_config->>'taxRate','')::numeric,
    NULLIF(v_country_config->>'tax_rate','')::numeric,
    NULLIF(v_config->>'tax_rate','')::numeric,
    NULLIF(v_config->>'default_vat_rate','')::numeric,
    0
  );
  v_tax_rules := COALESCE(
    v_country_config->'taxJurisdictions',
    v_country_config->'tax_jurisdictions',
    v_config->'tax_jurisdictions',
    '[]'::jsonb
  );
  IF v_tax_enabled THEN
    IF v_site.tax_jurisdiction_id IS NOT NULL AND jsonb_typeof(v_tax_rules) = 'array' THEN
      SELECT j->'rules' INTO v_tax_rules
      FROM jsonb_array_elements(v_tax_rules) j
      WHERE j->>'id' = v_site.tax_jurisdiction_id
      LIMIT 1;
    END IF;
    IF jsonb_typeof(v_tax_rules) = 'array' AND jsonb_array_length(v_tax_rules) > 0 THEN
      v_tax_base := v_subtotal;
      FOR v_rule IN SELECT value FROM jsonb_array_elements(v_tax_rules)
      LOOP
        v_tax_rate := COALESCE(NULLIF(v_rule->>'rate','')::numeric,0);
        IF v_tax_rate < 0 OR v_tax_rate > 100 THEN
          RAISE EXCEPTION 'Configured tax rate is invalid';
        END IF;
        v_line_tax := v_tax_base * v_tax_rate / 100;
        v_tax := v_tax + v_line_tax;
        IF COALESCE(NULLIF(v_rule->>'compound','')::boolean,false) THEN
          v_tax_base := v_tax_base + v_line_tax;
        END IF;
      END LOOP;
    ELSE
      v_tax := v_subtotal * v_tax_rate / 100;
    END IF;
  END IF;

  v_discount_id := NULLIF(p_sale->>'discount_code_id','');
  IF v_discount_id IS NOT NULL THEN
    SELECT * INTO v_discount
    FROM public.discount_codes d
    WHERE d.id = v_discount_id
    FOR UPDATE;
    IF NOT FOUND
       OR lower(COALESCE(v_discount.status,'')) <> 'active'
       OR upper(COALESCE(v_discount.country_code,'')) <> v_country
       OR v_discount.valid_from > now()
       OR v_discount.valid_until < now()
       OR (v_discount.usage_limit IS NOT NULL AND v_discount.usage_count >= v_discount.usage_limit)
       OR (v_discount.min_purchase_amount IS NOT NULL AND v_subtotal < v_discount.min_purchase_amount)
       OR (cardinality(v_discount.applicable_sites) > 0
           AND v_site.id::text <> ALL(v_discount.applicable_sites)
           AND v_site.code <> ALL(v_discount.applicable_sites)) THEN
      RAISE EXCEPTION 'Discount code is invalid for this sale';
    END IF;
    IF v_discount.per_customer_limit IS NOT NULL THEN
      IF NULLIF(p_sale->>'customer_id','') IS NULL THEN
        RAISE EXCEPTION 'Customer selection is required for this discount code';
      END IF;
      SELECT count(*) INTO v_customer_discount_uses
      FROM public.sales s
      WHERE s.discount_code_id = v_discount_id
        AND s.customer_id = (p_sale->>'customer_id')::uuid
        AND COALESCE(s.status, 'Completed') <> 'Cancelled';
      IF v_customer_discount_uses >= v_discount.per_customer_limit THEN
        RAISE EXCEPTION 'Discount code usage limit reached for this customer';
      END IF;
    END IF;
    IF upper(v_discount.type) = 'FIXED' THEN
      v_discount_amount := v_discount.value;
    ELSIF upper(v_discount.type) IN ('PERCENT','PERCENTAGE') THEN
      IF v_discount.value < 0 OR v_discount.value > 100 THEN
        RAISE EXCEPTION 'Discount percentage is invalid';
      END IF;
      v_discount_amount := round(v_subtotal * v_discount.value / 100);
    ELSE
      RAISE EXCEPTION 'Discount type is invalid';
    END IF;
    IF v_discount.max_discount_amount IS NOT NULL THEN
      v_discount_amount := LEAST(v_discount_amount, v_discount.max_discount_amount);
    END IF;
    v_discount_amount := round(LEAST(GREATEST(v_discount_amount,0),v_subtotal));
    UPDATE public.discount_codes
    SET usage_count = COALESCE(usage_count,0) + 1, updated_at = now()
    WHERE id = v_discount_id
      AND (usage_limit IS NULL OR COALESCE(usage_count,0) < usage_limit);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Discount code usage limit reached';
    END IF;
  END IF;

  v_payment_method := COALESCE(NULLIF(p_sale->>'payment_method',''),NULLIF(p_sale->>'method',''));
  IF v_payment_method IS NULL OR length(v_payment_method) > 40 THEN
    RAISE EXCEPTION 'Payment method is required';
  END IF;
  v_raw_total := round(v_subtotal + v_tax - v_discount_amount, v_currency_decimals);
  v_total := COALESCE(NULLIF(p_sale->>'total','')::numeric,v_raw_total);
  IF v_total <> v_raw_total THEN
    IF lower(v_payment_method) <> 'cash'
       OR v_total <> (ceil(v_raw_total / 5) * 5) THEN
      RAISE EXCEPTION 'Sale total does not match trusted catalog prices, tax, and discount';
    END IF;
  END IF;
  v_rounding := v_total - v_raw_total;

  IF lower(v_payment_method) = 'cash' THEN
    v_amount_tendered := COALESCE(NULLIF(p_sale->>'amount_tendered','')::numeric,0);
    IF v_amount_tendered < v_total THEN
      RAISE EXCEPTION 'Cash tendered is less than the verified sale total';
    END IF;
    v_change := v_amount_tendered - v_total;
  ELSE
    v_amount_tendered := v_total;
    v_change := 0;
  END IF;

  v_customer_id := NULLIF(p_sale->>'customer_id','')::uuid;
  IF v_customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.id = v_customer_id) THEN
    RAISE EXCEPTION 'Customer is unavailable';
  END IF;
  v_receipt := COALESCE(NULLIF(p_sale->>'receipt_number',''),'SALE-' || replace(v_sale_id::text,'-',''));

  INSERT INTO public.sales (
    id,site_id,country_code,currency,customer_id,sale_date,subtotal,tax,total,
    payment_method,status,amount_tendered,change,cashier_name,receipt_number,shift_id,cashier_id,
    fulfillment_status,discount_code_id,discount_amount,rounding_adjustment,mobile_payment_channel,mobile_transaction_ref,customer_phone,terminal_id,client_version,sync_origin
  ) VALUES (
    v_sale_id,v_site.id,v_country,v_currency,v_customer_id,now(),
    round(v_subtotal,v_currency_decimals),round(v_tax,v_currency_decimals),v_total,
    v_payment_method,'Completed',v_amount_tendered,v_change,
    CASE WHEN auth.role() = 'authenticated' THEN v_actor.name ELSE COALESCE(p_sale->>'cashier_name','System') END,
    v_receipt,v_shift.id,v_shift.cashier_id,
    CASE WHEN COALESCE(p_sale->>'type','In-Store') = 'In-Store' THEN 'Delivered' ELSE 'Picking' END,
    v_discount_id,round(v_discount_amount,v_currency_decimals),v_rounding,
    nullif(btrim(p_sale->>'mobile_payment_channel'),''),nullif(btrim(p_sale->>'mobile_transaction_ref'),''),nullif(btrim(p_sale->>'customer_phone'),''),left(nullif(btrim(p_sale->>'terminal_id'),''),120),left(nullif(btrim(p_sale->>'client_version'),''),40),CASE WHEN lower(coalesce(p_sale->>'sync_origin','')) IN ('online','offline_queue','retry') THEN lower(p_sale->>'sync_origin') ELSE 'online' END
  ) RETURNING * INTO v_sale;

  INSERT INTO public.sale_items (sale_id,product_id,product_name,quantity,price,cost_price,entry_method)
  SELECT v_sale_id,
         (item->>'product_id')::uuid,
         item->>'product_name',
         (item->>'quantity')::numeric,
         (item->>'price')::numeric,
         (item->>'cost_price')::numeric,
         COALESCE(NULLIF(item->>'entry_method',''), 'manual_lookup')
  FROM jsonb_array_elements(v_clean_items) item;

  PERFORM private.finalize_pos_sale_stock(v_sale_id);
  RETURN to_jsonb(v_sale) || jsonb_build_object('items',v_clean_items);
END;
$function$;

CREATE OR REPLACE FUNCTION private.record_store_sale_performance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
    config jsonb; item_cost numeric; profit numeric; divisor integer;
    sale public.sales%ROWTYPE;
    scanned_count integer := 0; manual_count integer := 0;
    total_lines integer := 0; scan_weight numeric := 1;
    weighted_profit numeric := 0;
BEGIN
    SELECT * INTO sale FROM public.sales WHERE id=NEW.id;
    IF sale.status IS DISTINCT FROM 'Completed' OR sale.fulfillment_status IS DISTINCT FROM 'Delivered'
       OR sale.shift_id IS NULL OR sale.cashier_id IS NULL OR NOT private.workplace_points_enabled(sale.site_id)
       OR NOT EXISTS (
           SELECT 1 FROM public.sites s JOIN public.employees e ON e.site_id=s.id
           JOIN public.shifts h ON h.site_id=s.id
           WHERE s.id=sale.site_id AND s.type='Store' AND s.country=sale.country_code
             AND h.id=sale.shift_id AND h.country_code=sale.country_code AND h.cashier_id=e.id
             AND e.id=sale.cashier_id AND lower(e.status)='active'
       ) THEN RETURN NULL; END IF;
    SELECT
        sum(cost_price*quantity),
        count(*) FILTER (WHERE entry_method='scanned')::integer,
        count(*) FILTER (WHERE entry_method<>'scanned')::integer
    INTO item_cost, scanned_count, manual_count
    FROM public.sale_items WHERE sale_id=sale.id
    HAVING count(*)>0 AND bool_and(product_id IS NOT NULL AND cost_price>0);
    IF item_cost IS NULL THEN RETURN NULL; END IF;

    SELECT country_configs->sale.country_code INTO config FROM public.system_config
    WHERE id='00000000-0000-0000-0000-000000000001';
    divisor:=coalesce((config->>'storeProfitPerPoint')::integer,100);
    profit:=greatest(0,coalesce(sale.total,0)-coalesce(sale.tax,0)-coalesce(sale.rounding_adjustment,0)-item_cost);
    -- Scanned lines earn 100% points credit; manual lookup lines earn 50% credit to encourage scanning.
    total_lines:=greatest(1, coalesce(scanned_count,0) + coalesce(manual_count,0));
    scan_weight:=(coalesce(scanned_count,0) + (coalesce(manual_count,0) * 0.5)) / total_lines;
    weighted_profit:=round(profit * scan_weight, 2);

    INSERT INTO private.store_performance_events(source_type,source_id,sale_id,site_id,country_code,
        reference,eligible_profit,profit_per_point,commission_per_point,manager_share,points,
        scanned_items,manual_lookup_items)
    VALUES('sale',sale.id,sale.id,sale.site_id,sale.country_code,coalesce(sale.receipt_number,sale.id::text),
        weighted_profit,divisor,coalesce((config->>'storeCommissionPerPoint')::integer,0),
        coalesce((config->>'storeManagerShare')::integer,35),least(floor(weighted_profit/divisor),2147483647)::integer,
        coalesce(scanned_count,0),coalesce(manual_count,0))
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION private.read_store_performance(p_site uuid,p_country text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; month_start timestamptz; enabled boolean;
BEGIN
    SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
    IF actor.id IS NULL OR NOT public.is_site_in_my_authorized_scope(p_site::text,p_country)
       OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id=p_site AND country=p_country AND type='Store')
       OR NOT (public.get_my_role() IN ('group_ceo','country_managing_director','country_operations_director',
            'country_finance_director','regional_operations_manager','regional_finance_manager','area_operations_manager')
         OR (actor.site_id=p_site AND public.get_my_role() IN ('store_manager','assistant_store_manager','shift_supervisor')))
    THEN RAISE EXCEPTION 'Store performance is outside this account scope' USING ERRCODE='42501'; END IF;
    enabled:=private.workplace_points_enabled(p_site);
    month_start:=date_trunc('month',now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi';
    RETURN (
        SELECT jsonb_build_object('enabled',enabled,
            'points',coalesce(sum(p.points),0),
            'profit',coalesce(sum(p.eligible_profit),0),
            'scannedItems',coalesce(sum(p.scanned_items) FILTER (WHERE p.source_type='sale'),0),
            'manualLookupItems',coalesce(sum(p.manual_lookup_items) FILTER (WHERE p.source_type='sale'),0),
            'scanRatePct',CASE
                WHEN coalesce(sum(p.scanned_items + p.manual_lookup_items) FILTER (WHERE p.source_type='sale'),0) > 0
                THEN round(100.0 * coalesce(sum(p.scanned_items) FILTER (WHERE p.source_type='sale'),0)
                     / sum(p.scanned_items + p.manual_lookup_items) FILTER (WHERE p.source_type='sale'))::integer
                ELSE 100
            END,
            'managerEstimate',greatest(0,round(coalesce(sum(p.points::numeric*p.commission_per_point*p.manager_share/100),0))),
            'teamEstimate',greatest(0,round(coalesce(sum(p.points::numeric*p.commission_per_point*(100-p.manager_share)/100),0))),
            'counterReviews',(SELECT count(*) FROM public.shifts h WHERE h.site_id=p_site AND h.country_code=p_country
                AND h.count_submitted_at IS NOT NULL AND h.status IN ('Closed','Flagged') AND h.variance_flagged),
            'stockCountOpen',EXISTS(SELECT 1 FROM private.store_inventory_closings c
                WHERE c.site_id=p_site AND c.country_code=p_country AND c.status='counting'),
            'rows',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.recorded_at DESC) FROM (
                SELECT source_type,reference,eligible_profit,profit_per_point,points,scanned_items,manual_lookup_items,recorded_at
                FROM private.store_performance_events
                WHERE site_id=p_site AND country_code=p_country ORDER BY recorded_at DESC,source_id LIMIT 25
            ) r),'[]'::jsonb))
        FROM private.store_performance_events p
        WHERE p.site_id=p_site AND p.country_code=p_country AND p.recorded_at>=month_start
    );
END $$;
