-- Phase 2: double-blind market pulse, competitive sourcing and release lanes.

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS sourcing_release_status text NOT NULL DEFAULT 'not_required';
ALTER TABLE public.purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_sourcing_release_check;
ALTER TABLE public.purchase_orders ADD CONSTRAINT purchase_orders_sourcing_release_check
  CHECK (sourcing_release_status IN ('not_required','pending','released','held'));

CREATE TABLE public.sourcing_weeks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code text NOT NULL CHECK (country_code IN ('ET','KE')),
  week_start date NOT NULL,
  deadline_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  store_count integer NOT NULL CHECK (store_count > 0),
  required_quorum integer NOT NULL CHECK (required_quorum > 0),
  created_by uuid NOT NULL REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  UNIQUE(country_code, week_start)
);

CREATE TABLE public.market_pulse_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_id uuid NOT NULL REFERENCES public.sourcing_weeks(id) ON DELETE CASCADE,
  country_code text NOT NULL CHECK (country_code IN ('ET','KE')),
  site_id uuid NOT NULL REFERENCES public.sites(id),
  product_master_id uuid NOT NULL REFERENCES public.product_master(id),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','submitted','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(week_id, site_id, product_master_id)
);

CREATE TABLE private.market_pulse_secrets (
  assignment_id uuid PRIMARY KEY REFERENCES public.market_pulse_assignments(id) ON DELETE CASCADE,
  is_canary boolean NOT NULL DEFAULT false
);

CREATE TABLE public.market_pulse_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL UNIQUE REFERENCES public.market_pulse_assignments(id) ON DELETE CASCADE,
  country_code text NOT NULL CHECK (country_code IN ('ET','KE')),
  site_id uuid NOT NULL REFERENCES public.sites(id),
  product_master_id uuid NOT NULL REFERENCES public.product_master(id),
  goods_unit_price bigint NOT NULL CHECK (goods_unit_price > 0),
  wholesaler_name text NOT NULL CHECK (length(btrim(wholesaler_name)) >= 2),
  wholesaler_phone text NOT NULL CHECK (length(btrim(wholesaler_phone)) >= 7),
  market_area text NOT NULL CHECK (length(btrim(market_area)) >= 2),
  stock_available boolean NOT NULL,
  delivery_mode text NOT NULL CHECK (delivery_mode IN ('supplier_free','separate_transport')),
  transport_fee bigint NOT NULL DEFAULT 0 CHECK (transport_fee >= 0),
  transporter_phone text,
  vehicle_tier text CHECK (vehicle_tier IS NULL OR vehicle_tier IN ('Bajaj','Pickup','Isuzu','FSR','Other')),
  attachment_url text,
  eligibility_status text NOT NULL DEFAULT 'eligible' CHECK (eligibility_status IN ('eligible','pending_verification','excluded')),
  submitted_by uuid NOT NULL REFERENCES public.employees(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((delivery_mode = 'supplier_free' AND transport_fee = 0)
    OR (delivery_mode = 'separate_transport' AND transport_fee > 0 AND length(btrim(coalesce(transporter_phone,''))) >= 7))
);

CREATE TABLE public.competitive_sourcing_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id),
  po_item_id uuid NOT NULL REFERENCES public.po_items(id),
  country_code text NOT NULL CHECK (country_code IN ('ET','KE')),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  destination_site_id uuid NOT NULL REFERENCES public.sites(id),
  attempt smallint NOT NULL CHECK (attempt IN (1,2)),
  item_unit_price bigint NOT NULL CHECK (item_unit_price > 0),
  delivery_cost bigint NOT NULL DEFAULT 0 CHECK (delivery_cost >= 0),
  vat_amount bigint NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  origin_market text NOT NULL CHECK (length(btrim(origin_market)) >= 2),
  status text NOT NULL CHECK (status IN ('revision_available','finalized')),
  submitted_by uuid NOT NULL REFERENCES public.employees(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(po_item_id, attempt)
);

CREATE TABLE private.route_freight_index (
  country_code text NOT NULL,
  origin_market text NOT NULL,
  destination_site_id uuid NOT NULL REFERENCES public.sites(id),
  median_cost bigint NOT NULL CHECK (median_cost >= 0),
  sample_count integer NOT NULL CHECK (sample_count > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(country_code, origin_market, destination_site_id)
);

CREATE TABLE private.sourcing_lane_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id),
  po_item_id uuid NOT NULL UNIQUE REFERENCES public.po_items(id),
  country_code text NOT NULL CHECK (country_code IN ('ET','KE')),
  final_offer_id uuid NOT NULL REFERENCES public.competitive_sourcing_offers(id),
  store_floor bigint,
  historical_benchmark bigint,
  freight_benchmark bigint,
  final_landed_cost bigint NOT NULL,
  lane text NOT NULL CHECK (lane IN ('green','yellow','red')),
  release_status text NOT NULL CHECK (release_status IN ('released','held')),
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_market_pulse_assignments_site_open ON public.market_pulse_assignments(site_id,status,due_at);
CREATE INDEX idx_market_pulse_quotes_floor ON public.market_pulse_quotes(country_code,product_master_id,eligibility_status,submitted_at);
CREATE INDEX idx_competitive_offers_po_item ON public.competitive_sourcing_offers(po_id,po_item_id,attempt);

ALTER TABLE public.sourcing_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_pulse_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_pulse_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitive_sourcing_offers ENABLE ROW LEVEL SECURITY;

CREATE POLICY market_pulse_assignment_own_site ON public.market_pulse_assignments FOR SELECT TO authenticated
USING (site_id = (SELECT site_id FROM public.employees WHERE id = (SELECT auth.uid()) AND lower(coalesce(status,'active'))='active'));
CREATE POLICY market_pulse_quote_own_site ON public.market_pulse_quotes FOR SELECT TO authenticated
USING (site_id = (SELECT site_id FROM public.employees WHERE id = (SELECT auth.uid()) AND lower(coalesce(status,'active'))='active'));
CREATE POLICY competitive_offer_own ON public.competitive_sourcing_offers FOR SELECT TO authenticated
USING (submitted_by = (SELECT auth.uid()) AND public.is_country_in_my_authorized_scope(country_code));

REVOKE ALL ON public.sourcing_weeks,public.market_pulse_assignments,public.market_pulse_quotes,public.competitive_sourcing_offers FROM PUBLIC,anon;
REVOKE INSERT,UPDATE,DELETE ON public.sourcing_weeks,public.market_pulse_assignments,public.market_pulse_quotes,public.competitive_sourcing_offers FROM authenticated;
GRANT SELECT ON public.market_pulse_assignments,public.market_pulse_quotes,public.competitive_sourcing_offers TO authenticated;

CREATE OR REPLACE FUNCTION private.open_sourcing_week(p_country text,p_week_start date,p_deadline timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor public.employees%ROWTYPE; week_id uuid; stores integer; quorum integer; product record; site record; assignment_id uuid; canary boolean;
BEGIN
  actor := private.phase1_actor(ARRAY['group_ceo','group_cco','country_managing_director','country_commercial_director'],upper(p_country));
  IF p_week_start IS NULL OR p_deadline <= now() THEN RAISE EXCEPTION 'Future weekly deadline required'; END IF;
  SELECT count(*) INTO stores FROM public.sites WHERE upper(country)=upper(p_country) AND lower(status)='active' AND lower(type)='store';
  IF stores = 0 THEN RAISE EXCEPTION 'No active stores in country'; END IF;
  quorum := greatest(1,ceil(stores*0.6666667)::integer);
  INSERT INTO public.sourcing_weeks(country_code,week_start,deadline_at,store_count,required_quorum,created_by)
  VALUES(upper(p_country),p_week_start,p_deadline,stores,quorum,actor.id) RETURNING id INTO week_id;

  FOR product IN
    WITH volatile AS (
      SELECT id,false is_canary,row_number() over(order by md5(id::text||p_week_start::text)) rn,count(*) over() total
      FROM public.product_master WHERE country_code=upper(p_country) AND status='APPROVED' AND sourcing_mode='volatile_bidding'
    ), canaries AS (
      SELECT id,true is_canary,row_number() over(order by md5('canary'||id::text||p_week_start::text)) rn,2 total
      FROM public.product_master WHERE country_code=upper(p_country) AND status='APPROVED' AND sourcing_mode='fixed_contract'
    )
    SELECT id,is_canary FROM volatile WHERE rn<=ceil(total*0.5)
    UNION ALL SELECT id,is_canary FROM canaries WHERE rn<=least(total,2)
  LOOP
    canary := product.is_canary;
    FOR site IN SELECT id FROM public.sites WHERE upper(country)=upper(p_country) AND lower(status)='active' AND lower(type)='store' LOOP
      INSERT INTO public.market_pulse_assignments(week_id,country_code,site_id,product_master_id,due_at)
      VALUES(week_id,upper(p_country),site.id,product.id,p_deadline) RETURNING id INTO assignment_id;
      INSERT INTO private.market_pulse_secrets(assignment_id,is_canary) VALUES(assignment_id,canary);
    END LOOP;
  END LOOP;
  RETURN week_id;
END;
$function$;
REVOKE ALL ON FUNCTION private.open_sourcing_week(text,date,timestamptz) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.open_sourcing_week(p_country text,p_week_start date,p_deadline timestamptz)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$SELECT private.open_sourcing_week(p_country,p_week_start,p_deadline)$$;
REVOKE ALL ON FUNCTION public.open_sourcing_week(text,date,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_sourcing_week(text,date,timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION private.list_my_market_pulse(p_limit integer,p_offset integer)
RETURNS TABLE(assignment_id uuid,product_master_id uuid,sku text,product_name text,brand text,unit text,size text,pack_quantity numeric,due_at timestamptz,status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor public.employees%ROWTYPE;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id=(SELECT auth.uid()) AND lower(coalesce(status,'active'))='active';
  IF actor.id IS NULL OR public.normalize_role(actor.role) NOT IN ('store_manager','area_operations_manager','regional_operations_manager','country_operations_director','country_managing_director','group_ceo') THEN
    RAISE EXCEPTION 'Store management access required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT a.id,p.id,p.sku,p.name::text,p.brand,p.unit,p.size,p.pack_quantity,a.due_at,a.status
  FROM public.market_pulse_assignments a JOIN public.product_master p ON p.id=a.product_master_id
  WHERE a.site_id=actor.site_id ORDER BY a.due_at,a.id LIMIT least(greatest(p_limit,1),25) OFFSET greatest(p_offset,0);
END;
$function$;
REVOKE ALL ON FUNCTION private.list_my_market_pulse(integer,integer) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.list_my_market_pulse(p_limit integer DEFAULT 25,p_offset integer DEFAULT 0)
RETURNS TABLE(assignment_id uuid,product_master_id uuid,sku text,product_name text,brand text,unit text,size text,pack_quantity numeric,due_at timestamptz,status text)
LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$SELECT * FROM private.list_my_market_pulse(p_limit,p_offset)$$;
REVOKE ALL ON FUNCTION public.list_my_market_pulse(integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_my_market_pulse(integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.submit_market_pulse_quote(p_assignment_id uuid,p_goods_price bigint,p_wholesaler_name text,p_wholesaler_phone text,p_market_area text,p_stock_available boolean,p_delivery_mode text,p_transport_fee bigint,p_transporter_phone text,p_vehicle_tier text,p_attachment_url text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor public.employees%ROWTYPE; assignment public.market_pulse_assignments%ROWTYPE; quote_id uuid;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id=(SELECT auth.uid()) AND lower(coalesce(status,'active'))='active';
  SELECT * INTO assignment FROM public.market_pulse_assignments WHERE id=p_assignment_id FOR UPDATE;
  IF actor.id IS NULL OR assignment.id IS NULL OR actor.site_id IS DISTINCT FROM assignment.site_id
     OR public.normalize_role(actor.role) NOT IN ('store_manager','area_operations_manager')
     OR assignment.status<>'open' OR assignment.due_at<now() THEN RAISE EXCEPTION 'Open assignment owned by this store is required' USING ERRCODE='42501'; END IF;
  INSERT INTO public.market_pulse_quotes(assignment_id,country_code,site_id,product_master_id,goods_unit_price,wholesaler_name,wholesaler_phone,market_area,stock_available,delivery_mode,transport_fee,transporter_phone,vehicle_tier,attachment_url,submitted_by)
  VALUES(assignment.id,assignment.country_code,assignment.site_id,assignment.product_master_id,p_goods_price,btrim(p_wholesaler_name),btrim(p_wholesaler_phone),btrim(p_market_area),p_stock_available,p_delivery_mode,coalesce(p_transport_fee,0),nullif(btrim(coalesce(p_transporter_phone,'')),''),p_vehicle_tier,nullif(btrim(coalesce(p_attachment_url,'')),''),actor.id)
  RETURNING id INTO quote_id;
  UPDATE public.market_pulse_assignments SET status='submitted' WHERE id=assignment.id;
  RETURN quote_id;
END;
$function$;
REVOKE ALL ON FUNCTION private.submit_market_pulse_quote(uuid,bigint,text,text,text,boolean,text,bigint,text,text,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.submit_market_pulse_quote(p_assignment_id uuid,p_goods_price bigint,p_wholesaler_name text,p_wholesaler_phone text,p_market_area text,p_stock_available boolean,p_delivery_mode text,p_transport_fee bigint,p_transporter_phone text DEFAULT NULL,p_vehicle_tier text DEFAULT NULL,p_attachment_url text DEFAULT NULL)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$SELECT private.submit_market_pulse_quote(p_assignment_id,p_goods_price,p_wholesaler_name,p_wholesaler_phone,p_market_area,p_stock_available,p_delivery_mode,p_transport_fee,p_transporter_phone,p_vehicle_tier,p_attachment_url)$$;
REVOKE ALL ON FUNCTION public.submit_market_pulse_quote(uuid,bigint,text,text,text,boolean,text,bigint,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_market_pulse_quote(uuid,bigint,text,text,text,boolean,text,bigint,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.refresh_po_sourcing_release(p_po_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE volatile_count integer; decision_count integer; red_count integer;
BEGIN
  SELECT count(*) INTO volatile_count FROM public.po_items i JOIN public.purchase_orders po ON po.id=i.po_id
  JOIN public.product_master p ON p.country_code=po.country_code AND p.sku=i.sku
  WHERE i.po_id=p_po_id AND p.sourcing_mode='volatile_bidding';
  SELECT count(*),count(*) FILTER(WHERE lane='red') INTO decision_count,red_count FROM private.sourcing_lane_decisions WHERE po_id=p_po_id;
  UPDATE public.purchase_orders SET sourcing_release_status=CASE WHEN red_count>0 THEN 'held' WHEN volatile_count>0 AND decision_count=volatile_count THEN 'released' WHEN volatile_count=0 THEN 'not_required' ELSE 'pending' END,updated_at=now() WHERE id=p_po_id;
END;
$function$;
REVOKE ALL ON FUNCTION private.refresh_po_sourcing_release(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.submit_competitive_offer(p_po_item_id uuid,p_item_price bigint,p_delivery_cost bigint,p_vat_amount bigint,p_origin_market text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor public.employees%ROWTYPE; item public.po_items%ROWTYPE; po public.purchase_orders%ROWTYPE; supplier public.suppliers%ROWTYPE; product public.product_master%ROWTYPE; attempt_no integer; offer_id uuid; floor_cost bigint; historical bigint; freight bigint; benchmark bigint; landed bigint; lane text; offer_status text; tax_enabled boolean;
BEGIN
  SELECT * INTO item FROM public.po_items WHERE id=p_po_item_id FOR UPDATE;
  SELECT * INTO po FROM public.purchase_orders WHERE id=item.po_id FOR UPDATE;
  actor:=private.phase1_actor(ARRAY['group_ceo','group_cco','country_managing_director','country_commercial_director','regional_procurement_manager'],po.country_code);
  SELECT * INTO supplier FROM public.suppliers WHERE id=po.supplier_id FOR SHARE;
  SELECT * INTO product FROM public.product_master WHERE country_code=po.country_code AND sku=item.sku;
  IF item.id IS NULL OR po.id IS NULL OR product.id IS NULL OR product.sourcing_mode<>'volatile_bidding' OR po.status NOT IN ('Draft','Pending')
     OR supplier.verification_status<>'verified' OR p_item_price<=0 OR p_delivery_cost<0 OR p_vat_amount<0 THEN RAISE EXCEPTION 'Eligible draft PO item and verified supplier required'; END IF;
  SELECT coalesce(((country_configs -> po.country_code) ->> 'taxOnPurchasing')::boolean,tax_on_purchasing,false) INTO tax_enabled FROM public.system_config WHERE id='00000000-0000-0000-0000-000000000001';
  IF NOT coalesce(tax_enabled,false) AND p_vat_amount<>0 THEN RAISE EXCEPTION 'Purchasing tax is disabled for this country'; END IF;
  SELECT count(*)+1 INTO attempt_no FROM public.competitive_sourcing_offers WHERE po_item_id=item.id;
  IF attempt_no NOT IN (1,2) THEN RAISE EXCEPTION 'Only one blind revised offer is allowed'; END IF;
  landed:=p_item_price+p_delivery_cost+p_vat_amount;
  WITH med AS (SELECT percentile_cont(0.5) WITHIN GROUP(ORDER BY goods_unit_price+transport_fee) value FROM public.market_pulse_quotes WHERE country_code=po.country_code AND product_master_id=product.id AND stock_available)
  UPDATE public.market_pulse_quotes q SET eligibility_status='pending_verification' FROM med
  WHERE q.country_code=po.country_code AND q.product_master_id=product.id AND q.eligibility_status='eligible' AND med.value IS NOT NULL AND q.goods_unit_price+q.transport_fee<med.value*0.85;
  SELECT min(q.goods_unit_price+q.transport_fee) INTO floor_cost FROM public.market_pulse_quotes q
  JOIN public.market_pulse_assignments a ON a.id=q.assignment_id JOIN public.sourcing_weeks w ON w.id=a.week_id
  WHERE q.country_code=po.country_code AND q.product_master_id=product.id AND q.stock_available AND q.eligibility_status='eligible'
    AND w.deadline_at<=now() AND (SELECT count(*) FROM public.market_pulse_quotes q2 WHERE q2.product_master_id=product.id AND q2.assignment_id IN (SELECT a2.id FROM public.market_pulse_assignments a2 WHERE a2.week_id=w.id))>=w.required_quorum;
  SELECT round(avg(final_landed_cost))::bigint INTO historical FROM private.sourcing_lane_decisions WHERE country_code=po.country_code AND po_item_id IN (SELECT pi.id FROM public.po_items pi WHERE pi.sku=item.sku) AND lane IN ('green','yellow') AND decided_at>=now()-interval '90 days';
  INSERT INTO private.route_freight_index(country_code,origin_market,destination_site_id,median_cost,sample_count)
  SELECT po.country_code,lower(btrim(p_origin_market)),po.site_id,round(percentile_cont(0.5) WITHIN GROUP(ORDER BY q.transport_fee))::bigint,count(*)::integer
  FROM public.market_pulse_quotes q WHERE q.country_code=po.country_code AND lower(q.market_area)=lower(btrim(p_origin_market)) AND q.eligibility_status='eligible'
  HAVING count(*)>0 ON CONFLICT(country_code,origin_market,destination_site_id) DO UPDATE SET median_cost=excluded.median_cost,sample_count=excluded.sample_count,updated_at=now();
  SELECT median_cost INTO freight FROM private.route_freight_index WHERE country_code=po.country_code AND lower(origin_market)=lower(btrim(p_origin_market)) AND destination_site_id=po.site_id;
  benchmark:=least(coalesce(floor_cost,9223372036854775807),coalesce(historical,9223372036854775807));
  IF benchmark=9223372036854775807 THEN benchmark:=NULL; END IF;
  IF benchmark IS NULL AND attempt_no=1 THEN offer_status:='revision_available';
  ELSIF benchmark IS NULL THEN lane:='red';offer_status:='finalized';
  ELSIF landed<=benchmark THEN lane:='green';offer_status:='finalized';
  ELSIF attempt_no=1 THEN offer_status:='revision_available';
  ELSIF landed<=round(benchmark*1.02) THEN lane:='yellow';offer_status:='finalized';
  ELSE lane:='red';offer_status:='finalized'; END IF;
  INSERT INTO public.competitive_sourcing_offers(po_id,po_item_id,country_code,supplier_id,destination_site_id,attempt,item_unit_price,delivery_cost,vat_amount,origin_market,status,submitted_by)
  VALUES(po.id,item.id,po.country_code,po.supplier_id,po.site_id,attempt_no,p_item_price,p_delivery_cost,p_vat_amount,btrim(p_origin_market),offer_status,actor.id) RETURNING id INTO offer_id;
  IF offer_status='finalized' THEN
    INSERT INTO private.sourcing_lane_decisions(po_id,po_item_id,country_code,final_offer_id,store_floor,historical_benchmark,freight_benchmark,final_landed_cost,lane,release_status)
    VALUES(po.id,item.id,po.country_code,offer_id,floor_cost,historical,freight,landed,lane,CASE WHEN lane='red' THEN 'held' ELSE 'released' END)
    ON CONFLICT(po_item_id) DO UPDATE SET final_offer_id=excluded.final_offer_id,store_floor=excluded.store_floor,historical_benchmark=excluded.historical_benchmark,freight_benchmark=excluded.freight_benchmark,final_landed_cost=excluded.final_landed_cost,lane=excluded.lane,release_status=excluded.release_status,decided_at=now();
    PERFORM private.refresh_po_sourcing_release(po.id);
  ELSE UPDATE public.purchase_orders SET sourcing_release_status='pending',updated_at=now() WHERE id=po.id; END IF;
  RETURN jsonb_build_object('offerId',offer_id,'status',CASE WHEN offer_status='revision_available' THEN 'revision_available' WHEN lane='red' THEN 'review_required' ELSE 'ready' END,'attemptsRemaining',CASE WHEN attempt_no=1 AND offer_status='revision_available' THEN 1 ELSE 0 END);
END;
$function$;
REVOKE ALL ON FUNCTION private.submit_competitive_offer(uuid,bigint,bigint,bigint,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.submit_competitive_offer(p_po_item_id uuid,p_item_price bigint,p_delivery_cost bigint,p_vat_amount bigint,p_origin_market text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$SELECT private.submit_competitive_offer(p_po_item_id,p_item_price,p_delivery_cost,p_vat_amount,p_origin_market)$$;
REVOKE ALL ON FUNCTION public.submit_competitive_offer(uuid,bigint,bigint,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_competitive_offer(uuid,bigint,bigint,bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.list_competitive_sourcing_work(p_country text,p_limit integer,p_offset integer)
RETURNS TABLE(po_id uuid,po_number text,po_item_id uuid,product_name text,sku text,supplier_name text,destination text,currency text,attempt_count integer,latest_status text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor public.employees%ROWTYPE;
BEGIN
  actor:=private.phase1_actor(ARRAY['group_ceo','group_cco','country_managing_director','country_commercial_director','regional_procurement_manager'],upper(p_country));
  RETURN QUERY SELECT po.id,po.po_number,i.id,i.product_name::text,i.sku,po.supplier_name,po.destination::text,po.currency::text,
    (SELECT count(*)::integer FROM public.competitive_sourcing_offers o WHERE o.po_item_id=i.id),
    (SELECT o.status FROM public.competitive_sourcing_offers o WHERE o.po_item_id=i.id ORDER BY o.attempt DESC LIMIT 1)
  FROM public.purchase_orders po JOIN public.po_items i ON i.po_id=po.id
  JOIN public.product_master p ON p.country_code=po.country_code AND p.sku=i.sku
  WHERE po.country_code=upper(p_country) AND po.status IN ('Draft','Pending') AND p.sourcing_mode='volatile_bidding'
    AND public.is_country_in_my_authorized_scope(po.country_code)
  ORDER BY po.created_at,i.id LIMIT least(greatest(p_limit,1),25) OFFSET greatest(p_offset,0);
END;
$function$;
REVOKE ALL ON FUNCTION private.list_competitive_sourcing_work(text,integer,integer) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.list_competitive_sourcing_work(p_country text,p_limit integer DEFAULT 25,p_offset integer DEFAULT 0)
RETURNS TABLE(po_id uuid,po_number text,po_item_id uuid,product_name text,sku text,supplier_name text,destination text,currency text,attempt_count integer,latest_status text)
LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$SELECT * FROM private.list_competitive_sourcing_work(p_country,p_limit,p_offset)$$;
REVOKE ALL ON FUNCTION public.list_competitive_sourcing_work(text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_competitive_sourcing_work(text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION private.phase2_require_lane_release()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  IF NEW.status='Approved' AND OLD.status IS DISTINCT FROM NEW.status AND EXISTS(SELECT 1 FROM public.po_items i JOIN public.product_master p ON p.country_code=NEW.country_code AND p.sku=i.sku WHERE i.po_id=NEW.id AND p.sourcing_mode='volatile_bidding')
     AND NEW.sourcing_release_status<>'released' THEN RAISE EXCEPTION 'Competitive sourcing review must be ready before PO approval'; END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.phase2_require_lane_release() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_phase2_po_lane BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION private.phase2_require_lane_release();

CREATE OR REPLACE FUNCTION private.phase2_ap_release_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE po public.purchase_orders%ROWTYPE;
BEGIN
  IF NEW.payment_run_id IS NOT NULL AND OLD.payment_run_id IS NULL THEN
    SELECT * INTO po FROM public.purchase_orders WHERE id=NEW.po_id;
    IF po.id IS NULL OR po.sourcing_release_status='held' OR (po.sourcing_release_status='pending') THEN RAISE EXCEPTION 'AP release is held by competitive sourcing review'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.blind_receiving_wms r WHERE r.order_ref=po.po_number AND upper(coalesce(r.country_code,po.country_code))=upper(po.country_code) AND (r.completed_at IS NOT NULL OR r.received_at IS NOT NULL OR lower(coalesce(r.status,'')) IN ('completed','received'))) THEN
      RAISE EXCEPTION 'AP release requires completed blind receiving sign-off';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.phase2_ap_release_gate() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_phase2_ap_release BEFORE UPDATE OF payment_run_id ON public.vendor_invoices FOR EACH ROW EXECUTE FUNCTION private.phase2_ap_release_gate();
