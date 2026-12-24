-- Sync missing and stale Merchandising business-logic RPCs, guards, and grouped catalog reads.
-- Does not alter price_approval_route or single_price_approval_route separation of duties.

-- 1. Server-owned Markdown Planning (20261028_server_markdown_planning + 20261028_markdown_preparation_permissions)
CREATE TABLE IF NOT EXISTS private.markdown_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL,
  product_id uuid NOT NULL,
  site_id uuid NOT NULL,
  country_code text NOT NULL,
  deadline date NOT NULL,
  snapshot jsonb NOT NULL,
  plan jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid,
  UNIQUE(employee_id, product_id)
);
ALTER TABLE private.markdown_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.markdown_plans FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.markdown_scope(p_site uuid, p_country text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.employees e JOIN public.sites s ON s.id = p_site
    WHERE e.id = auth.uid() AND lower(coalesce(e.status, '')) = 'active' AND upper(s.country) = upper(p_country)
      AND public.is_country_in_my_authorized_scope(upper(p_country))
      AND e.role IN (
        'group_ceo','group_cfo','country_managing_director','country_operations_director','country_finance_director',
        'country_commercial_director','country_supply_chain_director','regional_operations_manager','regional_supply_chain_manager',
        'regional_merchandising_manager','regional_procurement_manager','regional_finance_manager','vendor_relations_manager',
        'merchandising_specialist','merchandiser'
      )
      AND CASE
        WHEN e.role IN ('merchandising_specialist','merchandiser','regional_merchandising_manager','country_commercial_director')
          THEN private.merchandising_site_scope(p_site::text, upper(p_country))
        ELSE public.is_site_in_my_authorized_scope(p_site::text, upper(p_country))
      END
  );
$$;
REVOKE ALL ON FUNCTION private.markdown_scope(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.generate_markdown_plan(p_product uuid, p_country text, p_deadline date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  p public.products%ROWTYPE; today date; days integer; count_stages integer; i integer;
  units numeric; unit7 numeric; daily numeric; opening numeric; sold numeric; closing numeric; cum numeric := 0;
  begin_day integer; end_day integer; prev_demand numeric := 0; demand numeric; stage_price numeric; current_price numeric;
  total_sold numeric; cogs numeric; price_regular numeric; targets integer[] := ARRAY[0,10,20,35,50,60,70,75];
  stages jsonb := '[]'; result jsonb; token uuid; show_margin boolean; as_of timestamptz := statement_timestamp();
BEGIN
  SELECT * INTO p FROM public.products WHERE id = p_product;
  IF p.id IS NULL OR NOT private.markdown_scope(p.site_id, p_country) THEN
    RAISE EXCEPTION 'Product is outside your authorized merchandising scope' USING ERRCODE = '42501';
  END IF;
  IF upper(p_country) NOT IN ('ET','KE') THEN RAISE EXCEPTION 'Unsupported planning country'; END IF;
  today := (as_of AT TIME ZONE CASE upper(p_country) WHEN 'ET' THEN 'Africa/Addis_Ababa' ELSE 'Africa/Nairobi' END)::date;
  days := p_deadline - today;
  IF days IS NULL OR days < 1 OR days > 365 THEN RAISE EXCEPTION 'Choose a future deadline within 365 days'; END IF;
  IF p.expiry_date IS NOT NULL AND (p.expiry_date <= today OR p_deadline > p.expiry_date) THEN
    RAISE EXCEPTION 'Deadline must be on or before recorded expiry; expired stock cannot be planned';
  END IF;
  IF p.status = 'archived' OR p.stock IS NULL OR p.price IS NULL OR p.cost_price IS NULL
     OR p.stock::text IN ('NaN','Infinity','-Infinity') OR p.price::text IN ('NaN','Infinity','-Infinity') OR p.cost_price::text IN ('NaN','Infinity','-Infinity')
     OR round(p.stock) < 1 OR round(p.price) < 1 OR round(p.cost_price) < 1 OR round(p.cost_price) > round(p.price) THEN
    RAISE EXCEPTION 'Recorded stock, regular price and cost must be valid before planning';
  END IF;
  current_price := round(CASE WHEN p.is_on_sale THEN p.sale_price ELSE p.price END);
  IF current_price IS NULL OR current_price::text IN ('NaN','Infinity','-Infinity') OR current_price < round(p.cost_price) OR current_price > round(p.price) THEN
    RAISE EXCEPTION 'Current selling price is invalid for clearance';
  END IF;
  SELECT round(coalesce(sum(si.quantity), 0)), round(coalesce(sum(si.quantity) FILTER (WHERE s.sale_date >= as_of - interval '7 days'), 0))
  INTO units, unit7
  FROM public.sale_items si JOIN public.sales s ON s.id = si.sale_id
  WHERE si.product_id = p.id AND s.site_id = p.site_id AND s.country_code = upper(p_country) AND s.status = 'Completed'
    AND s.sale_date >= as_of - interval '30 days' AND s.sale_date <= as_of
    AND si.quantity > 0 AND si.quantity::text NOT IN ('NaN','Infinity','-Infinity');
  SELECT e.role NOT IN ('merchandising_specialist','merchandiser') INTO show_margin FROM public.employees e WHERE e.id = auth.uid();
  opening := round(p.stock); daily := units / 30; price_regular := round(p.price); cogs := round(p.cost_price);
  count_stages := CASE WHEN days <= 7 THEN days ELSE least(8, greatest(2, round(days::numeric / 7)::integer)) END;
  FOR i IN 0..count_stages-1 LOOP
    begin_day := round(i * days::numeric / count_stages); end_day := round((i + 1) * days::numeric / count_stages);
    stage_price := least(current_price, greatest(cogs, round(price_regular * (1 - (CASE WHEN count_stages = 1 THEN 10 ELSE targets[i+1] END)::numeric / 100))));
    demand := round(daily * end_day); sold := least(opening, greatest(0, demand - prev_demand)); prev_demand := demand;
    closing := opening - sold; cum := cum + sold * stage_price;
    total_sold := least(round(p.stock), round(daily * days));
    stages := stages || jsonb_build_array(jsonb_build_object(
      'stageIndex', i, 'week', 'Stage ' || (i + 1), 'dateRangeLabel', (today + begin_day)::text || ' – ' || (today + end_day)::text,
      'openingStock', opening, 'projectedSales', sold, 'closingStock', closing, 'stock', closing, 'price', stage_price,
      'targetDiscountPct', CASE WHEN count_stages = 1 THEN 10 ELSE targets[i+1] END,
      'actualDiscountPct', round((price_regular - stage_price) / price_regular * 100),
      'discount', round((price_regular - stage_price) / price_regular * 100) || '%',
      'stageRevenue', sold * stage_price, 'revenue', cum,
      'selectedImpact', jsonb_build_object(
        'units', total_sold, 'remaining', round(p.stock) - total_sold, 'revenue', total_sold * stage_price,
        'revenueAtCurrentPrice', total_sold * current_price,
        'marginPct', CASE WHEN show_margin THEN round((stage_price - cogs) / stage_price * 100) END
      )
    ));
    opening := closing;
  END LOOP;
  total_sold := round(p.stock) - opening;
  result := jsonb_build_object(
    'stages', stages, 'initialStock', round(p.stock), 'totalProjectedSales', total_sold, 'finalRemainingStock', opening,
    'isFullyCleared', opening = 0, 'clearancePercentage', round(total_sold / round(p.stock) * 100),
    'projectedTotalRevenue', cum, 'totalLandedCost', CASE WHEN show_margin THEN total_sold * cogs END,
    'projectedMarginPct', CASE WHEN show_margin THEN CASE WHEN cum > 0 THEN round((cum - total_sold * cogs) / cum * 100) ELSE 0 END END,
    'durationDays', days, 'numStages', count_stages, 'asOf', as_of, 'windowStart', as_of - interval '30 days',
    'unitsSold30d', units, 'unitsSold7d', unit7, 'currentPrice', current_price, 'expiryDate', p.expiry_date,
    'deadline', p_deadline, 'costProtected', true
  );
  INSERT INTO private.markdown_plans(employee_id, product_id, site_id, country_code, deadline, snapshot, plan)
  VALUES (auth.uid(), p.id, p.site_id, upper(p_country), p_deadline, to_jsonb(p), result)
  ON CONFLICT (employee_id, product_id) DO UPDATE SET
    id = gen_random_uuid(), site_id = excluded.site_id, country_code = excluded.country_code,
    deadline = excluded.deadline, snapshot = excluded.snapshot, plan = excluded.plan, created_at = now(), request_id = NULL
  RETURNING id INTO token;
  RETURN result || jsonb_build_object('token', token);
END; $$;
REVOKE ALL ON FUNCTION private.generate_markdown_plan(uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.generate_markdown_plan(uuid, text, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.generate_markdown_plan(p_product uuid, p_country text, p_deadline date) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.generate_markdown_plan(p_product, p_country, p_deadline); $$;
REVOKE ALL ON FUNCTION public.generate_markdown_plan(uuid, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_markdown_plan(uuid, text, date) TO authenticated;

CREATE OR REPLACE FUNCTION private.submit_markdown_plan(p_token uuid, p_stage integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  evidence private.markdown_plans%ROWTYPE; p public.products%ROWTYPE; stage jsonb;
  price_proposed numeric; request uuid; today date;
BEGIN
  SELECT * INTO evidence FROM private.markdown_plans WHERE id = p_token AND employee_id = auth.uid() FOR UPDATE;
  IF evidence.id IS NULL OR NOT private.markdown_scope(evidence.site_id, evidence.country_code) THEN
    RAISE EXCEPTION 'Plan is unavailable in your authorized scope' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_ceo() OR (
    evidence.country_code = public.get_my_country_code() AND (public.is_admin() OR EXISTS (
      SELECT 1 FROM public.sites site WHERE site.id = evidence.site_id
        AND (site.id::text = public.get_my_site_code_or_id() OR site.code = public.get_my_site_code_or_id())
    ))
  ) OR private.product_edit_region_scope(evidence.site_id::text)
    OR (lower(public.get_my_role()) IN ('merchandising_specialist','merchandiser') AND private.merchandising_site_scope(evidence.site_id::text, evidence.country_code))) THEN
    RAISE EXCEPTION 'Your role cannot prepare product edits at this facility' USING ERRCODE = '42501';
  END IF;
  IF evidence.request_id IS NOT NULL THEN RETURN jsonb_build_object('requestId', evidence.request_id, 'saved', true); END IF;
  today := (now() AT TIME ZONE CASE evidence.country_code WHEN 'ET' THEN 'Africa/Addis_Ababa' ELSE 'Africa/Nairobi' END)::date;
  IF evidence.created_at < now() - interval '15 minutes' OR evidence.deadline <= today THEN
    RAISE EXCEPTION 'Plan has expired. Generate a fresh plan';
  END IF;
  SELECT * INTO p FROM public.products WHERE id = evidence.product_id FOR UPDATE;
  IF to_jsonb(p) IS DISTINCT FROM evidence.snapshot THEN
    RAISE EXCEPTION 'Product changed after planning. Refresh and generate a fresh plan' USING ERRCODE = '40001';
  END IF;
  IF p.expiry_date IS NOT NULL AND (p.expiry_date <= today OR evidence.deadline > p.expiry_date) THEN
    RAISE EXCEPTION 'Recorded expiry prevents this clearance plan';
  END IF;
  IF p_stage IS NULL OR p_stage < 0 OR p_stage >= jsonb_array_length(evidence.plan->'stages') THEN
    RAISE EXCEPTION 'Select a valid price stage';
  END IF;
  stage := evidence.plan->'stages'->p_stage; price_proposed := (stage->>'price')::numeric;
  IF (stage->>'openingStock')::numeric <= 0 OR price_proposed >= (evidence.plan->>'currentPrice')::numeric OR price_proposed < round(p.cost_price) THEN
    RAISE EXCEPTION 'Selected stage is not eligible for a markdown proposal';
  END IF;
  INSERT INTO public.inventory_requests(product_id, product_name, product_sku, site_id, country_code, change_type, status, proposed_changes, adjustment_reason)
  VALUES (
    p.id::text, p.name, p.sku, p.site_id::text, evidence.country_code, 'edit', 'pending',
    jsonb_build_object('price', round(p.price), 'salePrice', price_proposed, 'isOnSale', true),
    'PRICE_CHANGE: Clearance proposal: price ' || price_proposed || '; planning deadline ' || evidence.deadline || '. Only this price is proposed; later stages are not scheduled.'
  ) RETURNING id INTO request;
  UPDATE private.markdown_plans SET request_id = request WHERE id = evidence.id;
  RETURN jsonb_build_object('requestId', request, 'saved', true);
END; $$;
REVOKE ALL ON FUNCTION private.submit_markdown_plan(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.submit_markdown_plan(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_markdown_plan(p_token uuid, p_stage integer) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.submit_markdown_plan(p_token, p_stage); $$;
REVOKE ALL ON FUNCTION public.submit_markdown_plan(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_markdown_plan(uuid, integer) TO authenticated;

-- 2. Markdown Concurrent Proposal Guard (20261028_markdown_proposal_guard)
CREATE OR REPLACE FUNCTION private.guard_markdown_proposal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE is_markdown boolean := coalesce(NEW.adjustment_reason, '') LIKE 'PRICE_CHANGE: Clearance proposal:%';
BEGIN
  IF NEW.change_type IS DISTINCT FROM 'edit' OR NEW.status IS DISTINCT FROM 'pending' THEN RETURN NEW; END IF;
  IF nullif(NEW.product_id, '') IS NULL OR nullif(NEW.site_id, '') IS NULL THEN
    IF is_markdown THEN RAISE EXCEPTION 'A clearance proposal requires its product and facility' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('markdown-proposal:' || NEW.country_code || ':' || NEW.site_id || ':' || NEW.product_id, 0));
  IF EXISTS (
    SELECT 1 FROM public.inventory_requests r
    WHERE r.country_code = NEW.country_code AND r.site_id = NEW.site_id AND r.product_id = NEW.product_id
      AND r.change_type = 'edit' AND r.status = 'pending' AND r.id IS DISTINCT FROM NEW.id
      AND (is_markdown OR coalesce(r.adjustment_reason, '') LIKE 'PRICE_CHANGE: Clearance proposal:%')
  ) THEN
    RAISE EXCEPTION 'This product already has a pending edit. Review it before submitting another clearance price.' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.guard_markdown_proposal() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_guard_markdown_proposal ON public.inventory_requests;
CREATE TRIGGER zz_guard_markdown_proposal BEFORE INSERT OR UPDATE ON public.inventory_requests
FOR EACH ROW EXECUTE FUNCTION private.guard_markdown_proposal();
CREATE INDEX IF NOT EXISTS idx_inventory_pending_product_edit ON public.inventory_requests(country_code, site_id, product_id)
  WHERE change_type = 'edit' AND status = 'pending';

-- 3. Demand Forecast Snapshot & Replenishment Requests (20261028_forecast_snapshot_and_requests)
CREATE OR REPLACE FUNCTION public.merchandising_forecast_snapshot(p_site uuid, p_country text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb; actor_role text;
BEGIN
  SELECT role INTO actor_role FROM public.employees WHERE id = (SELECT auth.uid()) AND lower(coalesce(status, 'active')) = 'active';
  IF actor_role IS NULL OR actor_role NOT IN (
    'group_ceo','group_cfo','country_managing_director','country_operations_director','country_supply_chain_director',
    'country_commercial_director','regional_operations_manager','regional_supply_chain_manager','regional_merchandising_manager',
    'regional_procurement_manager','merchandising_specialist','merchandiser','store_manager','inventory_manager','warehouse_manager'
  ) OR NOT (public.is_site_in_my_authorized_scope(p_site::text, p_country) OR private.merchandising_site_scope(p_site::text, p_country))
    OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id = p_site AND upper(country) = upper(p_country)) THEN
    RAISE EXCEPTION 'Forecast location is not authorized' USING ERRCODE = '42501';
  END IF;
  WITH catalog AS MATERIALIZED (
    SELECT p.id, p.site_id, p.name, p.sku, p.category, round(p.price) price,
      CASE WHEN actor_role NOT IN ('merchandising_specialist','merchandiser') THEN round(p.cost_price) END cost_price,
      round(p.stock) stock, p.status, p.expiry_date, p.min_stock, p.max_stock, p.pack_quantity, p.unit, p.size, p.brand, p.custom_attributes
    FROM public.products p WHERE p.site_id = p_site AND p.status <> 'archived'
  ), demand AS (
    SELECT upper(trim(p.sku)) sku, floor(extract(epoch FROM (statement_timestamp() - s.sale_date)) / 86400)::integer age_days,
      round(sum(CASE WHEN s.status = 'Completed' THEN greatest(0, i.quantity) ELSE 0 END)) units,
      bool_or(s.status IN ('Refunded','Partially Refunded')) refund_uncertain
    FROM public.sales s JOIN public.sale_items i ON i.sale_id = s.id JOIN public.products p ON p.id = i.product_id AND p.site_id = p_site
    WHERE s.site_id = p_site AND upper(s.country_code) = upper(p_country)
      AND s.status IN ('Completed','Refunded','Partially Refunded')
      AND s.sale_date > statement_timestamp() - interval '30 days' AND s.sale_date <= statement_timestamp()
    GROUP BY upper(trim(p.sku)), floor(extract(epoch FROM (statement_timestamp() - s.sale_date)) / 86400)
  ), incoming AS (
    SELECT upper(trim(coalesce(nullif(i.sku, ''), p.sku))) sku, o.expected_delivery,
      i.pack_quantity, i.case_size, i.unit, i.size, i.custom_attributes,
      sum(greatest(0, i.quantity)) order_quantity, sum(greatest(0, coalesce(i.received_qty, 0))) received_units
    FROM public.purchase_orders o JOIN public.po_items i ON i.po_id = o.id LEFT JOIN public.products p ON p.id = i.product_id
    WHERE o.site_id = p_site AND upper(o.country_code) = upper(p_country)
      AND (o.status IN ('Approved','Ordered','Partially Received') OR (o.status = 'Pending' AND o.approved_by IS NOT NULL))
    GROUP BY upper(trim(coalesce(nullif(i.sku, ''), p.sku))), o.expected_delivery, i.pack_quantity, i.case_size, i.unit, i.size, i.custom_attributes
  ), awaiting AS (
    SELECT DISTINCT upper(trim(coalesce(item->>'sku', p.sku))) sku
    FROM public.transfers t CROSS JOIN LATERAL jsonb_array_elements(coalesce(t.items, '[]')) item
    LEFT JOIN public.products p ON p.id::text = coalesce(item->>'productId', item->>'product_id')
    WHERE t.dest_site_id = p_site AND upper(t.country_code) = upper(p_country)
      AND coalesce(t.transfer_status, t.status) NOT IN ('Completed','Received','Cancelled','Rejected')
  )
  SELECT jsonb_build_object(
    'asOf', statement_timestamp(), 'start', statement_timestamp() - interval '30 days',
    'products', coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM catalog c), '[]'::jsonb),
    'demand', coalesce((SELECT jsonb_agg(to_jsonb(d)) FROM demand d), '[]'::jsonb),
    'incoming', coalesce((SELECT jsonb_agg(to_jsonb(i)) FROM incoming i), '[]'::jsonb),
    'awaitingSkus', coalesce((SELECT jsonb_agg(sku) FROM awaiting), '[]'::jsonb)
  ) INTO result;
  IF jsonb_array_length(result->'products') > 5000 THEN RAISE EXCEPTION 'Location exceeds forecast capacity'; END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.merchandising_forecast_snapshot(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merchandising_forecast_snapshot(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_forecast_replenishment(p_product uuid, p_quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor public.employees%ROWTYPE; product public.products%ROWTYPE;
  destination public.sites%ROWTYPE; source public.sites%ROWTYPE; existing_id uuid; new_id uuid;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = (SELECT auth.uid()) AND lower(coalesce(status, 'active')) = 'active';
  SELECT * INTO product FROM public.products WHERE id = p_product;
  SELECT * INTO destination FROM public.sites WHERE id = product.site_id;
  IF actor.id IS NULL OR actor.role NOT IN (
    'group_ceo','country_managing_director','country_operations_director','country_supply_chain_director',
    'country_commercial_director','regional_operations_manager','regional_supply_chain_manager',
    'regional_merchandising_manager','merchandising_specialist','merchandiser','store_manager','inventory_manager'
  ) OR NOT (public.is_site_in_my_authorized_scope(destination.id::text, destination.country) OR private.merchandising_site_scope(destination.id::text, destination.country))
    OR destination.type IN ('Warehouse','Distribution Center','Administration') OR p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 100000 THEN
    RAISE EXCEPTION 'Replenishment request is not authorized or invalid' USING ERRCODE = '42501';
  END IF;
  SELECT s.* INTO source FROM public.sites s WHERE s.id IN (
    SELECT source_site_id FROM public.site_replenishment_sources WHERE site_id = destination.id
    UNION SELECT destination.replenishment_source_id
  ) AND s.id <> destination.id AND s.country = destination.country AND s.type IN ('Warehouse','Distribution Center')
  ORDER BY s.id LIMIT 1;
  IF source.id IS NULL THEN RAISE EXCEPTION 'No authorized replenishment source is configured for this location'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(destination.id::text || ':' || product.sku, 0));
  SELECT t.id INTO existing_id FROM public.transfers t
  WHERE t.dest_site_id = destination.id AND t.country_code = destination.country
    AND coalesce(t.transfer_status, t.status) NOT IN ('Completed','Received','Cancelled','Rejected')
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(t.items, '[]')) item WHERE upper(item->>'sku') = upper(product.sku))
  LIMIT 1;
  IF existing_id IS NOT NULL THEN RETURN jsonb_build_object('id', existing_id, 'existing', true); END IF;
  INSERT INTO public.transfers(
    source_site_id, dest_site_id, status, transfer_status, transfer_date, country_code,
    source_region_code, dest_region_code, is_inter_region, requested_by, items, notes
  ) VALUES (
    source.id, destination.id, 'Requested', 'Requested', current_date, destination.country,
    source.region_code, destination.region_code, source.region_code IS DISTINCT FROM destination.region_code, actor.id::text,
    jsonb_build_array(jsonb_build_object('productId', product.id, 'sku', product.sku, 'name', product.name, 'quantity', p_quantity, 'unit', product.unit)),
    'Demand forecast replenishment request; requires source approval and normal transfer handover.'
  ) RETURNING id INTO new_id;
  RETURN jsonb_build_object('id', new_id, 'existing', false);
END $$;
REVOKE ALL ON FUNCTION public.request_forecast_replenishment(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_forecast_replenishment(uuid, integer) TO authenticated;

-- 4. Grouped SKU Catalog Search (20261029_price_manager_grouped_catalog)
CREATE OR REPLACE FUNCTION public.search_price_manager_products(
  p_country text, p_filters jsonb DEFAULT '{}', p_search text DEFAULT '',
  p_sort text DEFAULT 'name', p_direction text DEFAULT 'asc',
  p_limit integer DEFAULT 25, p_offset integer DEFAULT 0
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH actor AS (
    SELECT e.role IN (
      'group_ceo','group_cfo','country_managing_director','country_operations_director','country_finance_director',
      'country_commercial_director','country_supply_chain_director','regional_operations_manager','regional_supply_chain_manager',
      'regional_merchandising_manager','regional_procurement_manager','regional_finance_manager','vendor_relations_manager'
    ) AS show_cost
    FROM public.employees e WHERE e.id = (SELECT auth.uid()) AND lower(coalesce(e.status, 'active')) = 'active'
      AND e.role IN (
        'group_ceo','group_cfo','country_managing_director','country_operations_director','country_finance_director',
        'country_commercial_director','country_supply_chain_director','regional_operations_manager','regional_supply_chain_manager',
        'regional_merchandising_manager','regional_procurement_manager','regional_finance_manager','vendor_relations_manager',
        'merchandising_specialist','merchandiser','store_operations_auditor'
      )
  ), catalog AS (
    SELECT p.id, p.site_id, s.name AS site_name, p.name, p.sku, p.category, p.brand, p.price,
      CASE WHEN a.show_cost THEN p.cost_price END AS cost_price,
      p.sale_price, p.is_on_sale, p.stock, p.status, p.location, p.expiry_date, p.batch_number,
      p.shelf_position, p.competitor_price, p.sales_velocity, p.image, p.barcode, p.barcodes, p.barcode_type,
      p.size, p.unit, p.pack_quantity, p.custom_attributes, p.description, p.min_stock, p.max_stock,
      p.approval_status, p.created_at, p.updated_at,
      CASE WHEN p.is_on_sale AND p.sale_price > 0 THEN p.sale_price ELSE p.price END AS effective_price
    FROM public.products p JOIN public.sites s ON s.id = p.site_id CROSS JOIN actor a
    WHERE upper(s.country) = upper(p_country) AND coalesce(p.status, '') <> 'archived'
  ), margins AS (
    SELECT c.*, CASE WHEN c.effective_price > 0 AND c.cost_price > 0
      THEN (c.effective_price - c.cost_price) / c.effective_price * 100 END AS margin
    FROM catalog c
  ), filtered AS (
    SELECT m.* FROM margins m
    WHERE (coalesce(p_search, '') = '' OR m.name ILIKE '%' || p_search || '%' OR m.sku ILIKE '%' || p_search || '%')
      AND (NOT p_filters ? 'sku' OR upper(trim(m.sku)) = upper(trim(p_filters->>'sku')))
      AND (coalesce(jsonb_array_length(p_filters->'sites'), 0) = 0 OR m.site_id::text IN (SELECT jsonb_array_elements_text(p_filters->'sites')))
      AND (coalesce(jsonb_array_length(p_filters->'categories'), 0) = 0 OR m.category IN (SELECT jsonb_array_elements_text(p_filters->'categories')))
      AND (coalesce(jsonb_array_length(p_filters->'velocities'), 0) = 0 OR m.sales_velocity IN (SELECT jsonb_array_elements_text(p_filters->'velocities')))
      AND (p_filters->>'onSale' IS NULL OR coalesce(m.is_on_sale, false) = (p_filters->>'onSale')::boolean)
      AND (nullif(p_filters->>'minPrice', '') IS NULL OR m.effective_price >= (p_filters->>'minPrice')::numeric)
      AND (nullif(p_filters->>'maxPrice', '') IS NULL OR m.effective_price <= (p_filters->>'maxPrice')::numeric)
      AND (nullif(p_filters->>'minMargin', '') IS NULL OR m.margin >= (p_filters->>'minMargin')::numeric)
      AND (nullif(p_filters->>'maxMargin', '') IS NULL OR m.margin <= (p_filters->>'maxMargin')::numeric)
  ), keyed AS (
    SELECT f.*, CASE WHEN p_filters->>'groupBySku' = 'true'
      THEN coalesce(nullif(upper(trim(f.sku)), ''), f.id::text) ELSE f.id::text END group_key
    FROM filtered f
  ), summaries AS (
    SELECT group_key, min(effective_price) group_min_price, min(margin) group_min_margin,
      jsonb_build_object(
        'locationCount', count(DISTINCT site_id), 'recordCount', count(*),
        'minPrice', round(min(effective_price)), 'maxPrice', round(max(effective_price)),
        'priceVariants', count(DISTINCT effective_price),
        'saleLocations', count(DISTINCT site_id) FILTER (WHERE is_on_sale),
        'minMargin', round(min(margin)), 'maxMargin', round(max(margin))
      ) price_group
    FROM keyed GROUP BY group_key
  ), ranked AS (
    SELECT k.*, s.group_min_price, s.group_min_margin,
      CASE WHEN p_filters->>'groupBySku' = 'true' THEN s.price_group END price_group,
      row_number() OVER (PARTITION BY k.group_key ORDER BY k.site_name, k.id) group_row
    FROM keyed k JOIN summaries s USING (group_key)
  ), page AS (
    SELECT f.* FROM ranked f WHERE f.group_row = 1 ORDER BY
      CASE WHEN p_direction <> 'desc' THEN CASE p_sort WHEN 'name' THEN f.name WHEN 'siteId' THEN f.site_name WHEN 'sku' THEN f.sku END END ASC NULLS LAST,
      CASE WHEN p_direction = 'desc' THEN CASE p_sort WHEN 'name' THEN f.name WHEN 'siteId' THEN f.site_name WHEN 'sku' THEN f.sku END END DESC NULLS LAST,
      CASE WHEN p_direction <> 'desc' THEN CASE p_sort WHEN 'price' THEN f.group_min_price WHEN 'margin' THEN f.group_min_margin WHEN 'competitorPrice' THEN f.competitor_price END END ASC NULLS LAST,
      CASE WHEN p_direction = 'desc' THEN CASE p_sort WHEN 'price' THEN f.group_min_price WHEN 'margin' THEN f.group_min_margin WHEN 'competitorPrice' THEN f.competitor_price END END DESC NULLS LAST,
      f.id ASC LIMIT greatest(1, least(coalesce(p_limit, 25), 100)) OFFSET greatest(0, coalesce(p_offset, 0))
  ) SELECT jsonb_build_object(
    'data', coalesce((SELECT jsonb_agg(to_jsonb(page) - ARRAY['margin','effective_price','group_key','group_row','group_min_price','group_min_margin']) FROM page), '[]'),
    'count', (SELECT count(*) FROM summaries)
  );
$$;
REVOKE ALL ON FUNCTION public.search_price_manager_products(text, jsonb, text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_price_manager_products(text, jsonb, text, text, text, integer, integer) TO authenticated;

-- 5. Group CEO Price Approval Inbox + Specialist Unit/Stock Policy Proposals
CREATE OR REPLACE FUNCTION public.get_my_price_approval_inbox(p_country_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_country_code IS NULL OR (
    upper(p_country_code) IS DISTINCT FROM upper(public.get_my_country_code())
    AND NOT EXISTS (
      SELECT 1 FROM public.employees e WHERE e.id = (SELECT auth.uid())
        AND e.role = 'group_ceo' AND lower(coalesce(e.status, 'active')) = 'active'
    )
  ) THEN RAISE EXCEPTION 'Price inbox requires your assigned country' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'priceCount', count(*) FILTER (WHERE coalesce((route->>'canApprove')::boolean, false)),
    'financeCount', count(*) FILTER (WHERE coalesce((route->>'canFinance')::boolean, false))
  ) INTO result
  FROM (
    SELECT private.price_approval_route(r.id) route FROM public.inventory_requests r
    WHERE r.status = 'pending' AND r.change_type = 'edit' AND upper(r.country_code) = upper(p_country_code)
      AND private.is_price_change(r.proposed_changes)
  ) routes;
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.get_my_price_approval_inbox(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_price_approval_inbox(text) TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_merchandising_preparation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE;
DECLARE allowed_fields text[];
BEGIN
  IF (SELECT auth.role()) = 'service_role' THEN RETURN NEW; END IF;
  SELECT * INTO actor FROM public.employees
  WHERE id = (SELECT auth.uid()) AND COALESCE(lower(status), 'active') = 'active';
  IF actor.id IS NULL THEN RAISE EXCEPTION 'Active employee required'; END IF;
  IF TG_OP = 'INSERT' AND lower(actor.role) = 'merchandising_specialist' THEN
    NEW.requested_by_employee_id := actor.id;
    NEW.requested_by := actor.name;
    IF NOT private.merchandising_site_scope(NEW.site_id, NEW.country_code::text)
       OR NEW.change_type <> 'edit' OR NEW.status <> 'pending'
       OR NEW.adjustment_qty IS NOT NULL OR NEW.adjustment_type IS NOT NULL
       OR NEW.proposed_changes IS NULL OR jsonb_typeof(NEW.proposed_changes) <> 'object' THEN
      RAISE EXCEPTION 'Invalid merchandising proposal';
    END IF;
    IF NEW.adjustment_reason LIKE 'PRICE_CHANGE%' THEN
      allowed_fields := ARRAY['price','costPrice','salePrice','isOnSale'];
    ELSIF NEW.adjustment_reason LIKE 'MERCHANDISING:%' THEN
      allowed_fields := ARRAY['name','category','brand','description','image','shelfPosition','unit','size','packQuantity','customAttributes','minStock','maxStock'];
    ELSE
      RAISE EXCEPTION 'Unknown merchandising proposal kind';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(NEW.proposed_changes) AS field
      WHERE NOT field = ANY(allowed_fields)
    ) THEN
      RAISE EXCEPTION 'Merchandising proposal contains unauthorized fields';
    END IF;
  END IF;
  RETURN NEW;
END; $$;
