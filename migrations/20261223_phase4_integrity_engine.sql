-- Phase 4: private integrity signals, independent quote verification, delayed rewards and immutable evidence packets.

CREATE TABLE IF NOT EXISTS private.integrity_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint text NOT NULL UNIQUE,
  country_code varchar(2) NOT NULL CHECK (country_code IN ('ET','KE')),
  site_id uuid REFERENCES public.sites(id),
  actor_employee_id uuid NOT NULL REFERENCES public.employees(id),
  entity_type text NOT NULL CHECK (entity_type IN ('market_quote','sourcing_offer','custody_evidence','transfer_receipt')),
  entity_id uuid NOT NULL,
  signal_type text NOT NULL,
  severity integer NOT NULL CHECK (severity BETWEEN 1 AND 100),
  details jsonb NOT NULL DEFAULT '{}',
  observed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS integrity_signals_actor_idx ON private.integrity_signals(country_code,actor_employee_id,observed_at DESC);
REVOKE ALL ON private.integrity_signals FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS private.integrity_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code varchar(2) NOT NULL CHECK (country_code IN ('ET','KE')),
  actor_employee_id uuid NOT NULL REFERENCES public.employees(id),
  risk_score integer NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  incident_count integer NOT NULL DEFAULT 0 CHECK (incident_count >= 0),
  enforcement_mode text NOT NULL DEFAULT 'silent' CHECK (enforcement_mode IN ('silent','block')),
  status text NOT NULL DEFAULT 'monitoring' CHECK (status IN ('monitoring','referred_hr','closed')),
  first_observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(country_code,actor_employee_id)
);
REVOKE ALL ON private.integrity_cases FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS public.integrity_verification_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid NOT NULL UNIQUE REFERENCES public.market_pulse_quotes(id),
  country_code varchar(2) NOT NULL CHECK (country_code IN ('ET','KE')),
  site_id uuid NOT NULL REFERENCES public.sites(id),
  reason_code text NOT NULL CHECK (reason_code IN ('outlier','shared_contact','random_winner','executive_challenge')),
  priority text NOT NULL CHECK (priority IN ('normal','high','urgent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed')),
  assigned_to uuid REFERENCES public.employees(id),
  result text CHECK (result IS NULL OR result IN ('confirmed','discrepancy','fake','unreachable')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  started_at timestamptz,
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS integrity_verification_queue_idx ON public.integrity_verification_calls(country_code,status,priority,created_at);
ALTER TABLE public.integrity_verification_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integrity_verification_calls FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS private.integrity_reward_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,
  country_code varchar(2) NOT NULL CHECK (country_code IN ('ET','KE')),
  site_id uuid REFERENCES public.sites(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  zone text NOT NULL CHECK (zone IN ('zone1','zone2','zone3','zone4')),
  entry_type text NOT NULL CHECK (entry_type IN ('bonus','strike','eligibility')),
  amount bigint NOT NULL DEFAULT 0 CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','payable','cleared','forfeited')),
  reason_code text NOT NULL,
  related_entity_type text NOT NULL,
  related_entity_id uuid NOT NULL,
  vest_after timestamptz,
  payout_reference text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS integrity_reward_employee_idx ON private.integrity_reward_ledger(country_code,employee_id,status,created_at DESC);
REVOKE ALL ON private.integrity_reward_ledger FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS private.integrity_evidence_packets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES private.integrity_cases(id),
  country_code varchar(2) NOT NULL,
  packet jsonb NOT NULL,
  packet_sha256 text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON private.integrity_evidence_packets FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.rebuild_integrity_case(p_country text,p_actor uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE score_value integer; count_value integer; first_value timestamptz; last_value timestamptz;
BEGIN
 SELECT least(100,coalesce(sum(severity),0))::integer,count(*)::integer,min(observed_at),max(observed_at)
 INTO score_value,count_value,first_value,last_value FROM private.integrity_signals
 WHERE country_code=upper(p_country) AND actor_employee_id=p_actor AND observed_at>=clock_timestamp()-interval '180 days';
 IF count_value=0 THEN RETURN; END IF;
 INSERT INTO private.integrity_cases(country_code,actor_employee_id,risk_score,incident_count,enforcement_mode,first_observed_at,last_observed_at)
 VALUES(upper(p_country),p_actor,score_value,count_value,CASE WHEN score_value>=75 THEN 'block' ELSE 'silent' END,first_value,last_value)
 ON CONFLICT(country_code,actor_employee_id) DO UPDATE SET risk_score=excluded.risk_score,incident_count=excluded.incident_count,
 enforcement_mode=excluded.enforcement_mode,first_observed_at=least(private.integrity_cases.first_observed_at,excluded.first_observed_at),
 last_observed_at=excluded.last_observed_at,updated_at=clock_timestamp();
END $$;
REVOKE ALL ON FUNCTION private.rebuild_integrity_case(text,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.record_integrity_signal(p_fingerprint text,p_country text,p_site uuid,p_actor uuid,p_entity_type text,p_entity uuid,p_type text,p_severity integer,p_details jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE inserted_count integer;
BEGIN
 INSERT INTO private.integrity_signals(fingerprint,country_code,site_id,actor_employee_id,entity_type,entity_id,signal_type,severity,details)
 VALUES(p_fingerprint,upper(p_country),p_site,p_actor,p_entity_type,p_entity,p_type,p_severity,coalesce(p_details,'{}')) ON CONFLICT(fingerprint) DO NOTHING;
 GET DIAGNOSTICS inserted_count=ROW_COUNT;
 IF inserted_count>0 THEN PERFORM private.rebuild_integrity_case(p_country,p_actor); END IF;
END $$;
REVOKE ALL ON FUNCTION private.record_integrity_signal(text,text,uuid,uuid,text,uuid,text,integer,jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.score_integrity_quote(p_quote uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE quote_row public.market_pulse_quotes%ROWTYPE; normalized_phone text; phone_hash text; urgent boolean:=false;
BEGIN
 SELECT * INTO quote_row FROM public.market_pulse_quotes WHERE id=p_quote;
 IF quote_row.id IS NULL THEN RETURN; END IF;
 normalized_phone:=regexp_replace(coalesce(quote_row.wholesaler_phone,''),'[^0-9]','','g');
 phone_hash:=encode(extensions.digest(normalized_phone,'sha256'),'hex');
 IF EXISTS(SELECT 1 FROM public.market_pulse_quotes q WHERE q.country_code=quote_row.country_code AND q.product_master_id=quote_row.product_master_id AND q.site_id<>quote_row.site_id
   AND regexp_replace(q.wholesaler_phone,'[^0-9]','','g')=normalized_phone AND q.submitted_at>=quote_row.submitted_at-interval '90 days') THEN
  PERFORM private.record_integrity_signal('shared-contact:'||quote_row.id,quote_row.country_code,quote_row.site_id,quote_row.submitted_by,'market_quote',quote_row.id,'shared_contact',25,jsonb_build_object('contactHash',phone_hash)); urgent:=true;
 END IF;
 IF EXISTS(SELECT 1 FROM public.market_pulse_quotes q WHERE q.country_code=quote_row.country_code AND q.product_master_id=quote_row.product_master_id AND q.site_id<>quote_row.site_id
   AND q.goods_unit_price=quote_row.goods_unit_price AND q.submitted_at>=quote_row.submitted_at-interval '30 days') THEN
  PERFORM private.record_integrity_signal('price-echo:'||quote_row.id,quote_row.country_code,quote_row.site_id,quote_row.submitted_by,'market_quote',quote_row.id,'price_echo',20,jsonb_build_object('price',quote_row.goods_unit_price));
 END IF;
 IF EXISTS(SELECT 1 FROM public.market_pulse_quotes q WHERE q.country_code=quote_row.country_code AND q.product_master_id=quote_row.product_master_id AND q.site_id<>quote_row.site_id
   AND abs(extract(epoch FROM quote_row.submitted_at-q.submitted_at))<=300) THEN
  PERFORM private.record_integrity_signal('time-cluster:'||quote_row.id,quote_row.country_code,quote_row.site_id,quote_row.submitted_by,'market_quote',quote_row.id,'time_cluster',15,'{}');
 END IF;
 IF normalized_phone<>'' AND EXISTS(SELECT 1 FROM public.employees e WHERE e.country_code=quote_row.country_code AND regexp_replace(coalesce(e.phone,''),'[^0-9]','','g')=normalized_phone) THEN
  PERFORM private.record_integrity_signal('employee-contact:'||quote_row.id,quote_row.country_code,quote_row.site_id,quote_row.submitted_by,'market_quote',quote_row.id,'employee_contact_match',35,jsonb_build_object('contactHash',phone_hash)); urgent:=true;
 END IF;
 IF urgent THEN INSERT INTO public.integrity_verification_calls(quote_id,country_code,site_id,reason_code,priority)
  VALUES(quote_row.id,quote_row.country_code,quote_row.site_id,'shared_contact','urgent') ON CONFLICT(quote_id) DO NOTHING; END IF;
END $$;
REVOKE ALL ON FUNCTION private.score_integrity_quote(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.phase4_quote_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM private.score_integrity_quote(NEW.id); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.phase4_quote_event() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS zz_phase4_quote_event ON public.market_pulse_quotes;
CREATE TRIGGER zz_phase4_quote_event AFTER INSERT ON public.market_pulse_quotes FOR EACH ROW EXECUTE FUNCTION private.phase4_quote_event();

CREATE OR REPLACE FUNCTION private.phase4_quote_status_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.eligibility_status='pending_verification' AND OLD.eligibility_status IS DISTINCT FROM NEW.eligibility_status THEN
  INSERT INTO public.integrity_verification_calls(quote_id,country_code,site_id,reason_code,priority)
  VALUES(NEW.id,NEW.country_code,NEW.site_id,'outlier','high') ON CONFLICT(quote_id) DO NOTHING;
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.phase4_quote_status_event() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS zz_phase4_quote_status_event ON public.market_pulse_quotes;
CREATE TRIGGER zz_phase4_quote_status_event AFTER UPDATE OF eligibility_status ON public.market_pulse_quotes FOR EACH ROW EXECUTE FUNCTION private.phase4_quote_status_event();

CREATE OR REPLACE FUNCTION public.refresh_integrity_engine(p_country text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; row_value record; queued integer; cases_count integer; rewards_count integer;
BEGIN
 actor:=private.phase1_actor(ARRAY['group_ceo'],upper(p_country));
 FOR row_value IN SELECT q.id FROM public.market_pulse_quotes q WHERE q.country_code=upper(p_country) LOOP PERFORM private.score_integrity_quote(row_value.id); END LOOP;
 INSERT INTO public.integrity_verification_calls(quote_id,country_code,site_id,reason_code,priority)
 SELECT id,country_code,site_id,'outlier','high' FROM public.market_pulse_quotes WHERE country_code=upper(p_country) AND eligibility_status='pending_verification' ON CONFLICT(quote_id) DO NOTHING;
 WITH candidates AS (SELECT q.*,row_number() OVER(PARTITION BY q.product_master_id ORDER BY md5(q.id::text)) rn FROM public.market_pulse_quotes q
   WHERE q.country_code=upper(p_country) AND q.eligibility_status='eligible' AND q.stock_available)
 INSERT INTO public.integrity_verification_calls(quote_id,country_code,site_id,reason_code,priority)
 SELECT id,country_code,site_id,'random_winner','normal' FROM candidates WHERE rn<=2 ON CONFLICT(quote_id) DO NOTHING;
 GET DIAGNOSTICS queued=ROW_COUNT;
 INSERT INTO private.integrity_signals(fingerprint,country_code,site_id,actor_employee_id,entity_type,entity_id,signal_type,severity,details)
 SELECT 'razor-thin:'||d.id,d.country_code,o.destination_site_id,o.submitted_by,'sourcing_offer',o.id,'razor_thin_win',20,
  jsonb_build_object('decisionId',d.id) FROM private.sourcing_lane_decisions d JOIN public.competitive_sourcing_offers o ON o.id=d.final_offer_id
 WHERE d.country_code=upper(p_country) AND d.lane='green' AND least(coalesce(d.store_floor,d.historical_benchmark),coalesce(d.historical_benchmark,d.store_floor)) IS NOT NULL
 AND d.final_landed_cost<least(coalesce(d.store_floor,d.historical_benchmark),coalesce(d.historical_benchmark,d.store_floor))
 AND d.final_landed_cost>=round(least(coalesce(d.store_floor,d.historical_benchmark),coalesce(d.historical_benchmark,d.store_floor))*0.99)
 ON CONFLICT(fingerprint) DO NOTHING;
 WITH yellow AS (SELECT o.submitted_by,o.destination_site_id,max(o.id::text)::uuid entity_id,date_trunc('month',d.decided_at) month_value,count(*) count_value
  FROM private.sourcing_lane_decisions d JOIN public.competitive_sourcing_offers o ON o.id=d.final_offer_id
  WHERE d.country_code=upper(p_country) AND d.lane='yellow' GROUP BY o.submitted_by,o.destination_site_id,date_trunc('month',d.decided_at) HAVING count(*)>=3)
 INSERT INTO private.integrity_signals(fingerprint,country_code,site_id,actor_employee_id,entity_type,entity_id,signal_type,severity,details)
 SELECT 'yellow-surf:'||upper(p_country)||':'||submitted_by||':'||month_value::date,upper(p_country),destination_site_id,submitted_by,'sourcing_offer',entity_id,'yellow_lane_surfing',25,
  jsonb_build_object('month',month_value::date,'decisionCount',count_value) FROM yellow ON CONFLICT(fingerprint) DO NOTHING;
 INSERT INTO private.integrity_signals(fingerprint,country_code,site_id,actor_employee_id,entity_type,entity_id,signal_type,severity,details)
 SELECT 'split-po:'||least(a.id::text,b.id::text)||':'||greatest(a.id::text,b.id::text),a.country_code,a.destination_site_id,a.submitted_by,'sourcing_offer',b.id,'split_po_window',25,
  jsonb_build_object('windowHours',72) FROM public.competitive_sourcing_offers a JOIN public.competitive_sourcing_offers b ON b.submitted_by=a.submitted_by
   AND b.country_code=a.country_code AND b.supplier_id=a.supplier_id AND b.destination_site_id=a.destination_site_id AND b.po_id<>a.po_id AND b.id>a.id
   AND b.submitted_at BETWEEN a.submitted_at AND a.submitted_at+interval '72 hours' WHERE a.country_code=upper(p_country) ON CONFLICT(fingerprint) DO NOTHING;
 INSERT INTO private.integrity_signals(fingerprint,country_code,site_id,actor_employee_id,entity_type,entity_id,signal_type,severity,details)
 SELECT 'warehouse-reject:'||e.id||':'||o.submitted_by,e.country_code,e.site_id,o.submitted_by,'custody_evidence',e.id,'warehouse_quality_rejection',45,
  jsonb_build_object('reason',e.rejection_reason) FROM public.custody_evidence e JOIN public.competitive_sourcing_offers o ON o.po_id=e.reference_id AND o.status='finalized'
 WHERE e.country_code=upper(p_country) AND e.stage='warehouse_receiving' AND e.outcome='rejected' AND e.rejection_reason IN ('counterfeit','short_weight','near_expiry')
 ON CONFLICT(fingerprint) DO NOTHING;
 INSERT INTO private.integrity_reward_ledger(source_key,country_code,site_id,employee_id,zone,entry_type,amount,reason_code,related_entity_type,related_entity_id,vest_after)
 SELECT 'zone2:'||d.id,d.country_code,o.destination_site_id,o.submitted_by,'zone2','bonus',
 greatest(0,round((least(coalesce(d.store_floor,d.historical_benchmark),coalesce(d.historical_benchmark,d.store_floor))-d.final_landed_cost)*0.05))::bigint,
 'verified_sourcing_savings','sourcing_offer',o.id,clock_timestamp()+interval '7 days'
 FROM private.sourcing_lane_decisions d JOIN public.competitive_sourcing_offers o ON o.id=d.final_offer_id
 WHERE d.country_code=upper(p_country) AND d.lane='green' AND coalesce(d.store_floor,d.historical_benchmark) IS NOT NULL ON CONFLICT(source_key) DO NOTHING;
 INSERT INTO private.integrity_reward_ledger(source_key,country_code,site_id,employee_id,zone,entry_type,reason_code,related_entity_type,related_entity_id,vest_after)
 SELECT 'zone3:'||e.id,e.country_code,e.site_id,e.employee_id,'zone3','eligibility','warehouse_catch','custody_evidence',e.id,clock_timestamp()+interval '7 days'
 FROM public.custody_evidence e WHERE e.country_code=upper(p_country) AND e.stage='warehouse_receiving' AND e.outcome='rejected' ON CONFLICT(source_key) DO NOTHING;
 INSERT INTO private.integrity_reward_ledger(source_key,country_code,site_id,employee_id,zone,entry_type,reason_code,related_entity_type,related_entity_id,vest_after)
 SELECT 'zone4:'||e.id,e.country_code,e.site_id,e.employee_id,'zone4','eligibility','store_custody_window','custody_evidence',e.id,clock_timestamp()+interval '14 days'
 FROM public.custody_evidence e WHERE e.country_code=upper(p_country) AND e.stage='store_transfer' AND e.outcome='accepted' ON CONFLICT(source_key) DO NOTHING;
 FOR row_value IN SELECT DISTINCT actor_employee_id FROM private.integrity_signals WHERE country_code=upper(p_country) LOOP PERFORM private.rebuild_integrity_case(p_country,row_value.actor_employee_id); END LOOP;
 UPDATE private.integrity_reward_ledger r SET status='payable',updated_at=clock_timestamp() WHERE r.country_code=upper(p_country) AND r.entry_type='bonus' AND r.status='pending' AND r.vest_after<=clock_timestamp()
 AND NOT EXISTS(SELECT 1 FROM private.integrity_reward_ledger s WHERE s.country_code=r.country_code AND s.employee_id=r.employee_id AND s.entry_type='strike' AND s.created_at>=r.created_at);
 UPDATE public.purchase_orders po SET sourcing_release_status='held',updated_at=clock_timestamp() FROM private.sourcing_lane_decisions d
 JOIN public.competitive_sourcing_offers o ON o.id=d.final_offer_id JOIN private.integrity_cases c ON c.actor_employee_id=o.submitted_by AND c.country_code=d.country_code
 WHERE po.id=d.po_id AND d.country_code=upper(p_country) AND c.enforcement_mode='block';
 SELECT count(*) INTO cases_count FROM private.integrity_cases WHERE country_code=upper(p_country) AND status<>'closed';
 SELECT count(*) INTO rewards_count FROM private.integrity_reward_ledger WHERE country_code=upper(p_country) AND status IN ('pending','payable');
 RETURN jsonb_build_object('queued',queued,'activeCases',cases_count,'openRewards',rewards_count,'refreshedAt',clock_timestamp());
END $$;
REVOKE ALL ON FUNCTION public.refresh_integrity_engine(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.refresh_integrity_engine(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_integrity_verification_queue(p_country text,p_limit integer DEFAULT 25,p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; result jsonb;
BEGIN
 actor:=private.phase1_actor(ARRAY['group_ceo','country_compliance_manager','regional_compliance_manager','auditor','loss_prevention'],upper(p_country));
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO result FROM (SELECT c.id AS "callId",c.status,c.priority,c.reason_code AS "reasonCode",c.result,
  c.assigned_to AS "assignedTo",q.wholesaler_name AS "traderName",q.wholesaler_phone AS "traderPhone",q.market_area AS "marketArea",
  q.goods_unit_price AS "declaredPrice",q.stock_available AS "stockAvailable",p.name AS "productName",p.sku,c.created_at AS "createdAt"
  FROM public.integrity_verification_calls c JOIN public.market_pulse_quotes q ON q.id=c.quote_id JOIN public.product_master p ON p.id=q.product_master_id
  WHERE c.country_code=upper(p_country) AND c.status<>'completed' ORDER BY CASE c.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 ELSE 3 END,c.created_at
  LIMIT least(greatest(p_limit,1),25) OFFSET greatest(p_offset,0)) x;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.list_integrity_verification_queue(text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_integrity_verification_queue(text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_integrity_verification_call(p_call uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.integrity_verification_calls%ROWTYPE; actor public.employees%ROWTYPE;
BEGIN
 SELECT * INTO c FROM public.integrity_verification_calls WHERE id=p_call FOR UPDATE;
 actor:=private.phase1_actor(ARRAY['group_ceo','country_compliance_manager','regional_compliance_manager','auditor','loss_prevention'],c.country_code);
 IF c.id IS NULL OR c.status<>'pending' THEN RAISE EXCEPTION 'Pending verification call required'; END IF;
 UPDATE public.integrity_verification_calls SET status='in_progress',assigned_to=actor.id,started_at=clock_timestamp() WHERE id=c.id;
 RETURN jsonb_build_object('callId',c.id,'status','in_progress','assignedTo',actor.id);
END $$;
REVOKE ALL ON FUNCTION public.claim_integrity_verification_call(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_integrity_verification_call(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.resolve_integrity_verification_call(p_call uuid,p_result text,p_notes text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.integrity_verification_calls%ROWTYPE; q public.market_pulse_quotes%ROWTYPE; actor public.employees%ROWTYPE; median_cost numeric; bonus bigint;
BEGIN
 SELECT * INTO c FROM public.integrity_verification_calls WHERE id=p_call FOR UPDATE; SELECT * INTO q FROM public.market_pulse_quotes WHERE id=c.quote_id FOR UPDATE;
 actor:=private.phase1_actor(ARRAY['group_ceo','country_compliance_manager','regional_compliance_manager','auditor','loss_prevention'],c.country_code);
 IF c.id IS NULL OR c.status<>'in_progress' OR c.assigned_to<>actor.id OR p_result NOT IN ('confirmed','discrepancy','fake','unreachable') THEN RAISE EXCEPTION 'Claimed verification call and valid result required'; END IF;
 IF p_result<>'confirmed' AND length(btrim(coalesce(p_notes,'')))<10 THEN RAISE EXCEPTION 'Observed discrepancy notes are required'; END IF;
 UPDATE public.integrity_verification_calls SET status='completed',result=p_result,notes=nullif(btrim(p_notes),''),completed_at=clock_timestamp() WHERE id=c.id;
 UPDATE public.market_pulse_quotes SET eligibility_status=CASE WHEN p_result='confirmed' THEN 'eligible' ELSE 'excluded' END WHERE id=q.id;
 IF p_result='confirmed' THEN
  SELECT percentile_cont(0.5) WITHIN GROUP(ORDER BY goods_unit_price+transport_fee) INTO median_cost FROM public.market_pulse_quotes WHERE product_master_id=q.product_master_id AND country_code=q.country_code;
  bonus:=greatest(0,round((coalesce(median_cost,q.goods_unit_price+q.transport_fee)-(q.goods_unit_price+q.transport_fee))*0.05))::bigint;
  INSERT INTO private.integrity_reward_ledger(source_key,country_code,site_id,employee_id,zone,entry_type,amount,reason_code,related_entity_type,related_entity_id,vest_after)
  VALUES('zone1:'||q.id,q.country_code,q.site_id,q.submitted_by,'zone1','bonus',bonus,'verified_market_scout','market_quote',q.id,clock_timestamp()+interval '7 days') ON CONFLICT(source_key) DO NOTHING;
 ELSE
  PERFORM private.record_integrity_signal('call-result:'||c.id,q.country_code,q.site_id,q.submitted_by,'market_quote',q.id,'verification_'||p_result,
   CASE p_result WHEN 'fake' THEN 55 WHEN 'discrepancy' THEN 35 ELSE 20 END,jsonb_build_object('callId',c.id,'result',p_result));
  INSERT INTO private.integrity_reward_ledger(source_key,country_code,site_id,employee_id,zone,entry_type,reason_code,related_entity_type,related_entity_id)
  VALUES('strike:'||c.id,q.country_code,q.site_id,q.submitted_by,'zone1','strike','verification_'||p_result,'market_quote',q.id) ON CONFLICT(source_key) DO NOTHING;
  UPDATE private.integrity_reward_ledger SET status='forfeited',updated_at=clock_timestamp() WHERE country_code=q.country_code AND employee_id=q.submitted_by AND status IN ('pending','payable') AND entry_type='bonus';
 END IF;
 RETURN jsonb_build_object('callId',c.id,'status','completed','result',p_result);
END $$;
REVOKE ALL ON FUNCTION public.resolve_integrity_verification_call(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resolve_integrity_verification_call(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_integrity_vault(p_country text,p_limit integer DEFAULT 25,p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; result jsonb;
BEGIN
 actor:=private.phase1_actor(ARRAY['group_ceo'],upper(p_country));
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO result FROM (SELECT c.id AS "caseId",c.risk_score AS "riskScore",c.incident_count AS "incidentCount",
  c.enforcement_mode AS "enforcementMode",c.status,e.id AS "employeeId",e.name AS "employeeName",e.code AS "employeeCode",e.role,
  c.first_observed_at AS "firstObservedAt",c.last_observed_at AS "lastObservedAt"
  FROM private.integrity_cases c JOIN public.employees e ON e.id=c.actor_employee_id WHERE c.country_code=upper(p_country)
  ORDER BY c.risk_score DESC,c.last_observed_at DESC LIMIT least(greatest(p_limit,1),25) OFFSET greatest(p_offset,0)) x;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.list_integrity_vault(text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_integrity_vault(text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_integrity_rewards(p_country text,p_limit integer DEFAULT 25,p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; result jsonb;
BEGIN
 actor:=private.phase1_actor(ARRAY['group_ceo'],upper(p_country));
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO result FROM (SELECT r.id AS "rewardId",r.zone,r.entry_type AS "entryType",r.amount,r.status,r.reason_code AS "reasonCode",
  r.employee_id AS "employeeId",e.name AS "employeeName",r.created_at AS "createdAt",r.vest_after AS "vestAfter"
  FROM private.integrity_reward_ledger r JOIN public.employees e ON e.id=r.employee_id WHERE r.country_code=upper(p_country)
  ORDER BY r.created_at DESC LIMIT least(greatest(p_limit,1),25) OFFSET greatest(p_offset,0)) x; RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.list_integrity_rewards(text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_integrity_rewards(text,integer,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_integrity_evidence_packet(p_case uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; c private.integrity_cases%ROWTYPE; packet_value jsonb; packet_id uuid; hash_value text;
BEGIN
 SELECT * INTO c FROM private.integrity_cases WHERE id=p_case; actor:=private.phase1_actor(ARRAY['group_ceo'],c.country_code);
 IF c.id IS NULL THEN RAISE EXCEPTION 'Integrity case not found'; END IF;
 packet_value:=jsonb_build_object('case',to_jsonb(c),'employee',(SELECT jsonb_build_object('id',e.id,'code',e.code,'name',e.name,'role',e.role,'siteId',e.site_id) FROM public.employees e WHERE e.id=c.actor_employee_id),
  'signals',(SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.observed_at),'[]') FROM private.integrity_signals s WHERE s.country_code=c.country_code AND s.actor_employee_id=c.actor_employee_id),
  'verificationCalls',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'quoteId',v.quote_id,'result',v.result,'notes',v.notes,'completedAt',v.completed_at)),'[]') FROM public.integrity_verification_calls v JOIN public.market_pulse_quotes q ON q.id=v.quote_id WHERE q.submitted_by=c.actor_employee_id AND q.country_code=c.country_code),
  'custodyEvidence',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'stage',e.stage,'referenceId',e.reference_id,'objectPath',e.object_path,'latitude',e.latitude,'longitude',e.longitude,'distanceM',e.distance_m,'outcome',e.outcome,'rejectionReason',e.rejection_reason,'capturedAt',e.captured_at)),'[]') FROM public.custody_evidence e WHERE e.employee_id=c.actor_employee_id AND e.country_code=c.country_code),
  'ledger',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at),'[]') FROM private.integrity_reward_ledger r WHERE r.employee_id=c.actor_employee_id AND r.country_code=c.country_code),
  'policyReferences',jsonb_build_array('RMP-BUY-038','SIIFMART zero-trust and anti-fraud policy'),'generatedAt',clock_timestamp());
 hash_value:=encode(extensions.digest(packet_value::text,'sha256'),'hex');
 INSERT INTO private.integrity_evidence_packets(case_id,country_code,packet,packet_sha256,created_by) VALUES(c.id,c.country_code,packet_value,hash_value,actor.id) RETURNING id INTO packet_id;
 RETURN jsonb_build_object('packetId',packet_id,'sha256',hash_value,'createdAt',clock_timestamp(),'packet',packet_value);
END $$;
REVOKE ALL ON FUNCTION public.create_integrity_evidence_packet(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_integrity_evidence_packet(uuid) TO authenticated;
