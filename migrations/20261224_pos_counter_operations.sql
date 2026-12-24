-- Restore the counter commands used by the POS, including blind counts and
-- independent custody and reconciliation. Direct staff writes stay disabled.
REVOKE INSERT, UPDATE, DELETE ON public.shifts, public.pos_cash_drops, public.pos_shift_events FROM PUBLIC, anon, authenticated;
ALTER TABLE public.pos_cash_drops
    ALTER COLUMN supervisor_id DROP NOT NULL,
    ALTER COLUMN supervisor_name DROP NOT NULL,
    ALTER COLUMN supervisor_role DROP NOT NULL,
    DROP CONSTRAINT IF EXISTS pos_cash_drops_status_check;
ALTER TABLE public.pos_cash_drops ADD CONSTRAINT pos_cash_drops_status_check
    CHECK (status IN ('pending_supervisor','cancelled_at_close','deposited_in_safe',
                      'transferred_to_bank','audited','variance_flagged'));

CREATE OR REPLACE FUNCTION public.open_counter_shift(p_site uuid,p_counter text,p_float numeric,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.employees%ROWTYPE; s public.sites%ROWTYPE; r public.shifts%ROWTYPE; n integer;
BEGIN
 SELECT * INTO e FROM public.employees WHERE id=(SELECT auth.uid()) AND lower(coalesce(status,'active'))='active';
 SELECT * INTO s FROM public.sites WHERE id=p_site;
 IF e.id IS NULL OR NOT private.is_pos_counter_operator() OR NOT private.has_active_operational_employee() OR p_request IS NULL OR s.id IS NULL OR NOT public.is_site_in_my_authorized_scope(p_site::text,s.country) OR s.country NOT IN ('ET','KE') OR lower(coalesce(s.status,'')) NOT IN ('active','open')
 OR p_float IS NULL OR p_float<0 OR p_float>10000000 OR p_float::text IN ('NaN','Infinity','-Infinity')
 OR p_counter IS NULL OR p_counter !~ '^Counter [1-9][0-9]{0,5}$'
 THEN RAISE EXCEPTION 'Invalid or unauthorized counter opening' USING ERRCODE='42501'; END IF;
 n:=substring(p_counter FROM '[0-9]+$')::integer;
 IF n>coalesce(s.terminal_count,0) THEN RAISE EXCEPTION 'Counter is not configured for this site'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('open-counter-request:'||p_request::text,0));
 SELECT * INTO r FROM public.shifts WHERE id=p_request;
 IF FOUND THEN
 IF r.cashier_id IS DISTINCT FROM e.id OR r.site_id IS DISTINCT FROM p_site OR r.country_code IS DISTINCT FROM s.country THEN RAISE EXCEPTION 'Opening identifier already used'; END IF;
 RETURN to_jsonb(r); END IF;
 -- A cashier cannot own simultaneous drawers even at different sites.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cashier-open:'||e.id::text,0));
 IF EXISTS(SELECT 1 FROM public.shifts WHERE cashier_id=e.id AND status='Open') THEN RAISE EXCEPTION 'SHIFT_CASHIER_ALREADY_OPEN'; END IF;
 INSERT INTO public.shifts(id,site_id,country_code,cashier_id,cashier_name,cashier_code,counter_number,
 start_time,opening_float,expected_cash,cash_sales,actual_cash,variance,status,reconciliation_status,ledger_version)
 VALUES(p_request,p_site,s.country,e.id,e.name,e.code,p_counter,clock_timestamp(),round(p_float,2),round(p_float,2),0,0,0,'Open','Pending',1)
 RETURNING * INTO r;
 INSERT INTO public.pos_shift_events(shift_id,site_id,country_code,actor_id,action,details)
 VALUES(r.id,r.site_id,r.country_code,e.id,'OPENED',jsonb_build_object('openingFloat',r.opening_float,'counter',r.counter_number));
 RETURN to_jsonb(r);
END $$;

CREATE OR REPLACE FUNCTION private.counter_totals(p_shift uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH s AS (SELECT * FROM public.shifts WHERE id=p_shift), totals AS (
 SELECT coalesce(sum(total) FILTER(WHERE lower(payment_method)='cash' AND status='Completed'),0) cash,
 coalesce(sum(total) FILTER(WHERE lower(payment_method)='card' AND status='Completed'),0) card,
 coalesce(sum(total) FILTER(WHERE lower(payment_method) NOT IN ('cash','card') AND status='Completed'),0) mobile,
 count(*) FILTER(WHERE status IN ('Refunded','Partially Refunded')) unresolved_refunds
 FROM public.sales WHERE shift_id=p_shift
 ), drops AS (SELECT coalesce(sum(amount),0) amount,count(*) count FROM public.pos_cash_drops
 WHERE shift_id=p_shift::text AND status IN ('deposited_in_safe','transferred_to_bank','audited','variance_flagged'))
 SELECT jsonb_build_object('cash',t.cash,'card',t.card,'mobile',t.mobile,'drops',d.amount,'dropCount',d.count,
 'expenses',coalesce(s.expenses,0),'total',t.cash+t.card+t.mobile,
 'expected',s.opening_float+t.cash-d.amount-coalesce(s.expenses,0),'unresolvedRefunds',t.unresolved_refunds)
 FROM s CROSS JOIN totals t CROSS JOIN drops d;
$$;
REVOKE ALL ON FUNCTION private.counter_totals(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.submit_counter_count(p_shift uuid,p_denominations jsonb,p_reason text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.shifts%ROWTYPE; totals jsonb; actual numeric:=0; pair record; denom numeric; qty numeric;
BEGIN
 SELECT * INTO r FROM public.shifts WHERE id=p_shift FOR UPDATE;
 IF r.id IS NULL OR r.cashier_id IS DISTINCT FROM auth.uid() OR NOT public.is_site_in_my_authorized_scope(r.site_id::text,r.country_code)
 THEN RAISE EXCEPTION 'Only the assigned cashier can submit this count' USING ERRCODE='42501'; END IF;
 IF r.count_submitted_at IS NOT NULL THEN RETURN to_jsonb(r); END IF;
 IF r.status<>'Open' THEN RAISE EXCEPTION 'Counter is not open'; END IF;
 IF jsonb_typeof(p_denominations)<>'object' OR p_denominations IS NULL THEN RAISE EXCEPTION 'Denomination count required'; END IF;
 FOR pair IN SELECT * FROM jsonb_each_text(p_denominations) LOOP
 denom:=pair.key::numeric; qty:=pair.value::numeric;
 IF qty<0 OR qty<>trunc(qty) OR qty>100000 OR qty::text IN ('NaN','Infinity','-Infinity')
 OR NOT ((r.country_code='ET' AND denom=ANY(ARRAY[1,5,10,20,50,100,200]::numeric[]))
 OR (r.country_code='KE' AND denom=ANY(ARRAY[1,5,10,20,50,100,200,500,1000]::numeric[]))) THEN RAISE EXCEPTION 'Invalid denomination count'; END IF;
 actual:=actual+denom*qty;
 END LOOP;
 totals:=private.counter_totals(r.id);
 UPDATE public.shifts SET actual_cash=actual,expected_cash=(totals->>'expected')::numeric,
 variance=actual-(totals->>'expected')::numeric,cash_sales=(totals->>'cash')::numeric,
 card_sales=(totals->>'card')::numeric,mobile_sales=(totals->>'mobile')::numeric,
 cash_drops=(totals->>'drops')::numeric,drop_count=(totals->>'dropCount')::integer,
 denominations=p_denominations,discrepancy_reason=left(p_reason,2000),count_submitted_at=clock_timestamp(),
 end_time=clock_timestamp(),status='Closed',closed_by=r.cashier_name,reconciliation_status='Pending',
 variance_flagged=(actual<>(totals->>'expected')::numeric OR r.ledger_version=0 OR (totals->>'unresolvedRefunds')::integer>0)
 WHERE id=r.id RETURNING * INTO r;
 INSERT INTO public.pos_shift_events(shift_id,site_id,country_code,actor_id,action,details)
 VALUES(r.id,r.site_id,r.country_code,auth.uid(),'COUNT_SUBMITTED',jsonb_build_object('actual',r.actual_cash,'expected',r.expected_cash,'legacyLedger',r.ledger_version=0,'unresolvedRefunds',totals->'unresolvedRefunds'));
 RETURN to_jsonb(r);
END $$;

CREATE OR REPLACE FUNCTION public.review_counter_shift(p_shift uuid,p_stage text,p_action text,p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.employees%ROWTYPE; r public.shifts%ROWTYPE;
BEGIN
 SELECT * INTO e FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,'active'))='active';
 SELECT * INTO r FROM public.shifts WHERE id=p_shift FOR UPDATE;
 IF e.id IS NULL OR r.id IS NULL OR r.cashier_id=e.id OR NOT public.is_site_in_my_authorized_scope(r.site_id::text,r.country_code)
 OR r.status NOT IN ('Closed','Flagged') OR r.count_submitted_at IS NULL
 THEN RAISE EXCEPTION 'Independent scoped reviewer required' USING ERRCODE='42501'; END IF;
 IF length(btrim(coalesce(p_notes,'')))<5 THEN RAISE EXCEPTION 'Review reason required'; END IF;
 IF p_stage='supervisor' AND e.role IN ('store_manager','assistant_store_manager','head_cashier','shift_supervisor','regional_operations_manager','area_operations_manager','country_operations_director') THEN
 IF r.supervisor_id IS NOT NULL THEN RAISE EXCEPTION 'Supervisor review already recorded'; END IF;
 UPDATE public.shifts SET supervisor_id=e.id,supervisor_name=e.name,supervisor_role=e.role,
 supervisor_signed_at=clock_timestamp(),supervisor_co_sign_notes=left(p_notes,2000) WHERE id=r.id;
 ELSIF p_stage='finance' AND e.role IN ('country_finance_director','regional_finance_manager','group_cfo') THEN
 IF r.supervisor_id IS NULL OR r.supervisor_id=e.id THEN RAISE EXCEPTION 'Independent supervisor review must precede Finance'; END IF;
 IF p_action NOT IN ('Reconciled','Flagged') THEN RAISE EXCEPTION 'Invalid Finance decision'; END IF;
 IF p_action='Reconciled' AND (r.ledger_version=0 OR EXISTS(SELECT 1 FROM public.sales WHERE shift_id=r.id AND status IN ('Refunded','Partially Refunded')))
 THEN RAISE EXCEPTION 'Historical or refunded cash requires ledger reconciliation; keep this drawer flagged'; END IF;
 UPDATE public.shifts SET finance_sign_off_by=e.id,finance_sign_off_name=e.name,finance_sign_off_at=clock_timestamp(),
 hq_notes=left(p_notes,2000),reconciled_by=e.name,reconciled_at=clock_timestamp(),reconciliation_status=p_action,
 status=CASE WHEN p_action='Reconciled' THEN 'Audited' ELSE 'Flagged' END WHERE id=r.id;
 ELSE RAISE EXCEPTION 'Review role is not authorized' USING ERRCODE='42501'; END IF;
 INSERT INTO public.pos_shift_events(shift_id,site_id,country_code,actor_id,action,details)
 VALUES(r.id,r.site_id,r.country_code,e.id,upper(p_stage)||'_REVIEW',jsonb_build_object('decision',p_action,'notes',left(p_notes,2000)));
 SELECT * INTO r FROM public.shifts WHERE id=r.id; RETURN to_jsonb(r);
END $$;

CREATE OR REPLACE FUNCTION public.counter_shift_summary(p_shift uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.shifts%ROWTYPE;
BEGIN
 SELECT * INTO r FROM public.shifts WHERE id=p_shift;
 IF auth.uid() IS NULL OR r.id IS NULL OR NOT public.is_site_in_my_authorized_scope(r.site_id::text,r.country_code) THEN RAISE EXCEPTION 'Counter access denied' USING ERRCODE='42501'; END IF;
 IF r.cashier_id=auth.uid() AND r.count_submitted_at IS NULL THEN
 RETURN jsonb_build_object('cash',0,'card',0,'mobile',0,'drops',0,'total',0,'expected',0,'blind',true);
 END IF;
 RETURN private.counter_totals(r.id)||jsonb_build_object('blind',false);
END $$;

CREATE OR REPLACE FUNCTION public.request_counter_drop(p_shift uuid,p_amount numeric,p_bag text,p_reason text,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.shifts%ROWTYPE; d public.pos_cash_drops%ROWTYPE;
BEGIN
 SELECT * INTO r FROM public.shifts WHERE id=p_shift FOR UPDATE;
 IF NOT private.has_active_operational_employee() OR r.cashier_id IS DISTINCT FROM auth.uid()
 OR NOT public.is_site_in_my_authorized_scope(r.site_id::text,r.country_code)
 OR r.status<>'Open' OR r.id IS NULL OR p_request IS NULL
 OR nullif(btrim(p_bag),'') IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount>10000000
 OR p_amount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid cash drop request' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM public.pos_cash_drops WHERE id=p_request;
 IF FOUND THEN IF d.cashier_id IS DISTINCT FROM auth.uid()::text OR d.shift_id IS DISTINCT FROM p_shift::text THEN RAISE EXCEPTION 'Request identifier already used'; END IF; RETURN to_jsonb(d); END IF;
 INSERT INTO public.pos_cash_drops(id,site_id,country_code,shift_id,drop_number,amount,currency,safe_bag_number,reason,cashier_id,cashier_name,status)
 VALUES(p_request,r.site_id::text,r.country_code,r.id::text,'DROP-'||p_request::text,round(p_amount,2),CASE WHEN r.country_code='KE' THEN 'KES' ELSE 'ETB' END,
 left(btrim(p_bag),100),left(coalesce(p_reason,''),1000),r.cashier_id::text,r.cashier_name,'pending_supervisor') RETURNING * INTO d;
 RETURN to_jsonb(d);
END $$;
CREATE OR REPLACE FUNCTION public.approve_counter_drop(p_drop uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.employees%ROWTYPE; d public.pos_cash_drops%ROWTYPE; r public.shifts%ROWTYPE;
BEGIN
 SELECT * INTO e FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,'active'))='active';
 SELECT * INTO d FROM public.pos_cash_drops WHERE id=p_drop;
 SELECT * INTO r FROM public.shifts WHERE id=d.shift_id::uuid FOR UPDATE;
 SELECT * INTO d FROM public.pos_cash_drops WHERE id=p_drop FOR UPDATE;
 IF e.id IS NULL OR d.id IS NULL OR d.cashier_id=e.id::text OR r.status IS DISTINCT FROM 'Open'
 OR d.site_id IS DISTINCT FROM r.site_id::text OR d.country_code IS DISTINCT FROM r.country_code
 OR d.cashier_id IS DISTINCT FROM r.cashier_id::text
 OR NOT public.is_site_in_my_authorized_scope(r.site_id::text,r.country_code)
 OR e.role NOT IN ('store_manager','assistant_store_manager','head_cashier','shift_supervisor','regional_operations_manager','area_operations_manager','country_operations_director')
 THEN RAISE EXCEPTION 'Independent supervisor required' USING ERRCODE='42501'; END IF;
 IF d.status='deposited_in_safe' THEN RETURN to_jsonb(d); END IF;
 IF d.status<>'pending_supervisor' THEN RAISE EXCEPTION 'Drop is not awaiting approval'; END IF;
 IF d.amount>(private.counter_totals(r.id)->>'expected')::numeric THEN RAISE EXCEPTION 'Drop exceeds recorded available cash'; END IF;
 UPDATE public.pos_cash_drops SET supervisor_id=e.id::text,supervisor_name=e.name,supervisor_role=e.role,status='deposited_in_safe',updated_at=clock_timestamp()
 WHERE id=d.id RETURNING * INTO d;
 INSERT INTO public.pos_shift_events(shift_id,site_id,country_code,actor_id,action,details)
 VALUES(r.id,r.site_id,r.country_code,e.id,'DROP_APPROVED',jsonb_build_object('drop',d.id,'amount',d.amount));
 RETURN to_jsonb(d);
END $$;
REVOKE ALL ON FUNCTION public.open_counter_shift(uuid,text,numeric,uuid),public.submit_counter_count(uuid,jsonb,text),public.review_counter_shift(uuid,text,text,text),public.counter_shift_summary(uuid),public.request_counter_drop(uuid,numeric,text,text,uuid),public.approve_counter_drop(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_counter_shift(uuid,text,numeric,uuid),public.submit_counter_count(uuid,jsonb,text),public.review_counter_shift(uuid,text,text,text),public.counter_shift_summary(uuid),public.request_counter_drop(uuid,numeric,text,text,uuid),public.approve_counter_drop(uuid) TO authenticated;

-- Every counter mutation emits an event in its transaction. Enforce actor/country at that boundary.
CREATE OR REPLACE FUNCTION private.guard_counter_actor_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.actor_id IS DISTINCT FROM auth.uid() OR NOT EXISTS(
 SELECT 1 FROM public.employees e JOIN public.sites home ON home.id=e.site_id
 WHERE e.id=NEW.actor_id AND lower(coalesce(e.status,'active'))='active'
 AND (e.role='group_ceo' OR upper(home.country)=upper(NEW.country_code)))
 THEN RAISE EXCEPTION 'Counter actor country boundary denied' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_counter_actor_event() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS guard_counter_actor_event ON public.pos_shift_events;
CREATE TRIGGER guard_counter_actor_event BEFORE INSERT ON public.pos_shift_events FOR EACH ROW EXECUTE FUNCTION private.guard_counter_actor_event();
CREATE OR REPLACE FUNCTION public.counter_shift_summary(p_shift uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.shifts%ROWTYPE; actor_role text;
BEGIN
 SELECT * INTO r FROM public.shifts WHERE id=p_shift;
 SELECT e.role INTO actor_role FROM public.employees e JOIN public.sites home ON home.id=e.site_id
 WHERE e.id=auth.uid() AND lower(coalesce(e.status,'active'))='active' AND (e.role='group_ceo' OR upper(home.country)=upper(r.country_code));
 IF actor_role IS NULL OR r.id IS NULL OR NOT public.is_site_in_my_authorized_scope(r.site_id::text,r.country_code)
 OR (r.cashier_id<>auth.uid() AND actor_role NOT IN ('store_manager','assistant_store_manager','head_cashier','shift_supervisor','regional_operations_manager','area_operations_manager','country_operations_director','country_finance_director','regional_finance_manager','group_cfo','group_ceo'))
 THEN RAISE EXCEPTION 'Counter access denied' USING ERRCODE='42501'; END IF;
 IF r.cashier_id=auth.uid() AND r.count_submitted_at IS NULL THEN
 RETURN jsonb_build_object('cash',0,'card',0,'mobile',0,'drops',0,'total',0,'expected',0,'blind',true);
 END IF;
 RETURN private.counter_totals(r.id)||jsonb_build_object('blind',false);
END $$;

-- Pending drops never alter the cash balance. Cancel them atomically on count submission.
CREATE OR REPLACE FUNCTION public.guard_pending_counter_drops() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.count_submitted_at IS NOT NULL AND OLD.count_submitted_at IS NULL THEN
 UPDATE public.pos_cash_drops SET status='cancelled_at_close',updated_at=clock_timestamp()
 WHERE shift_id=NEW.id::text AND status='pending_supervisor';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_pending_counter_drops() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS counter_cancel_pending_drops ON public.shifts;
CREATE TRIGGER counter_cancel_pending_drops BEFORE UPDATE ON public.shifts FOR EACH ROW EXECUTE FUNCTION public.guard_pending_counter_drops();
-- Review reads must apply exact authorized site/country, irrespective of legacy drop policies.
CREATE OR REPLACE FUNCTION public.counter_review_queue(p_site uuid,p_country text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,'active'))='active'
 AND role IN ('store_manager','assistant_store_manager','head_cashier','shift_supervisor','regional_operations_manager','area_operations_manager','country_operations_director'))
 OR NOT public.is_site_in_my_authorized_scope(p_site::text,p_country)
 OR NOT EXISTS(SELECT 1 FROM public.sites WHERE id=p_site AND upper(country)=upper(p_country))
 THEN RAISE EXCEPTION 'Supervisor queue denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('shifts',coalesce((SELECT jsonb_agg(to_jsonb(s)) FROM (
 SELECT id,cashier_id,cashier_name,counter_number,variance,variance_flagged,ledger_version FROM public.shifts
 WHERE site_id=p_site AND country_code=p_country AND status='Closed' AND supervisor_id IS NULL
 AND count_submitted_at IS NOT NULL AND cashier_id<>auth.uid() ORDER BY end_time LIMIT 25) s),'[]'),
 'drops',coalesce((SELECT jsonb_agg(to_jsonb(d)) FROM (
 SELECT id,cashier_id,cashier_name,amount,currency,safe_bag_number FROM public.pos_cash_drops
 WHERE site_id=p_site::text AND country_code=p_country AND status='pending_supervisor' AND cashier_id<>auth.uid()::text
 ORDER BY created_at LIMIT 25) d),'[]'));
END $$;
REVOKE ALL ON FUNCTION public.counter_review_queue(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.counter_review_queue(uuid,text) TO authenticated;

-- Pending requests carry no supervisor identity. Confirmed custody derives from auth.uid().
CREATE OR REPLACE FUNCTION public.validate_pos_cash_drop_custody()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.employees%ROWTYPE;
BEGIN
 IF NEW.status IN ('pending_supervisor','cancelled_at_close') THEN
 IF NEW.supervisor_id IS NOT NULL THEN RAISE EXCEPTION 'Pending drop cannot claim supervisor approval'; END IF;
 RETURN NEW;
 END IF;
 SELECT * INTO e FROM public.employees WHERE id::text=NEW.supervisor_id AND lower(coalesce(status,'active'))='active';
 IF e.id IS NULL OR NEW.cashier_id=e.id::text
 OR e.role NOT IN ('store_manager','assistant_store_manager','head_cashier','shift_supervisor','regional_operations_manager','area_operations_manager','country_operations_director')
 OR NOT EXISTS(SELECT 1 FROM public.sites s JOIN public.sites home ON home.id=e.site_id
 WHERE s.id::text=NEW.site_id AND s.country=NEW.country_code AND home.country=s.country
 AND (e.site_id=s.id OR (coalesce(e.region_code,home.region_code) IS NOT NULL AND coalesce(e.region_code,home.region_code)=s.region_code)
 OR e.role='country_operations_director'))
 THEN RAISE EXCEPTION 'Independent scoped supervisor custody is required' USING ERRCODE='42501'; END IF;
 NEW.supervisor_name:=e.name; NEW.supervisor_role:=e.role;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_pos_cash_drop_custody() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.transfer_counter_safe_bags(p_drops uuid[],p_manifest text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.employees%ROWTYPE; d public.pos_cash_drops%ROWTYPE; country text; transferred integer:=0;
BEGIN
 SELECT * INTO e FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,'active'))='active';
 IF e.id IS NULL OR e.role NOT IN ('store_manager','country_finance_director','regional_finance_manager','country_operations_director','regional_operations_manager')
 OR coalesce(cardinality(p_drops),0) NOT BETWEEN 1 AND 100 OR length(btrim(coalesce(p_manifest,'')))<3
 THEN RAISE EXCEPTION 'Authorized custody actor and bank manifest required' USING ERRCODE='42501'; END IF;
 FOR d IN SELECT * FROM public.pos_cash_drops WHERE id=ANY(p_drops) ORDER BY id FOR UPDATE LOOP
 IF NOT public.is_site_in_my_authorized_scope(d.site_id,d.country_code) OR d.status<>'deposited_in_safe'
 THEN RAISE EXCEPTION 'Every bag must be confirmed in the actor scope'; END IF;
 IF country IS NOT NULL AND country<>d.country_code THEN RAISE EXCEPTION 'Cross-country manifests are prohibited'; END IF;
 country:=d.country_code;
 UPDATE public.pos_cash_drops SET status='transferred_to_bank',notes=left(p_manifest,2000),updated_at=clock_timestamp() WHERE id=d.id;
 INSERT INTO public.pos_shift_events(shift_id,site_id,country_code,actor_id,action,details)
 VALUES(d.shift_id::uuid,d.site_id::uuid,d.country_code,e.id,'BANK_TRANSFER',jsonb_build_object('drop',d.id,'manifest',left(p_manifest,2000)));
 transferred:=transferred+1;
 END LOOP;
 IF transferred<>(SELECT count(DISTINCT x) FROM unnest(p_drops) x) THEN RAISE EXCEPTION 'Manifest contains an unavailable bag'; END IF;
 RETURN transferred;
END $$;
REVOKE ALL ON FUNCTION public.transfer_counter_safe_bags(uuid[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.transfer_counter_safe_bags(uuid[],text) TO authenticated;
