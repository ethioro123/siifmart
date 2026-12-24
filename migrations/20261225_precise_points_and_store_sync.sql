-- Fix worker points period resets, running averages, country timezone in store performance,
-- and auto-sync public.store_points from private.store_performance_events.

CREATE OR REPLACE FUNCTION private.award_completed_warehouse_job(p_job_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
 j public.wms_jobs%ROWTYPE; e public.employees%ROWTYPE; actor public.employees%ROWTYPE;
 w public.worker_points%ROWTYPE; cfg jsonb; rules jsonb; tiers jsonb; tier jsonb; lvl record; ach record;
 pts integer; base integer; item_bonus integer; acc_bonus integer; accuracy numeric; count_items integer;
 jobs_done integer; prev_jobs integer; streak integer; achievements jsonb;
 today_pts integer; weekly_pts integer; monthly integer; total integer;
 avg_accuracy numeric; avg_time numeric; job_minutes numeric;
 country text; local_tz text; clock timestamptz; workplace_type text; eligible_roles jsonb;
 same_day boolean; same_week boolean; same_month boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 SELECT * INTO j FROM public.wms_jobs WHERE id=p_job_id FOR SHARE;
 IF actor.id IS NULL OR j.id IS NULL OR j.status<>'Completed' OR j.type NOT IN ('PICK','PACK','PUTAWAY','TRANSFER','DISPATCH')
  OR j.completed_at IS NULL THEN RAISE EXCEPTION 'Completed warehouse job required' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM public.employees WHERE id::text=j.completed_by AND site_id=j.site_id AND lower(status)='active';
 SELECT upper(s.country), s.type INTO country, workplace_type FROM public.sites s WHERE s.id=j.site_id AND s.type IN ('Warehouse','Distribution Center');
 IF e.id IS NULL OR country IS DISTINCT FROM upper(j.country_code)
  OR NOT public.is_site_in_my_authorized_scope(j.site_id::text,j.country_code)
  OR NOT (public.is_manager() OR public.is_ceo() OR (actor.id=e.id AND actor.site_id=j.site_id
    AND j.assigned_to=e.id::text AND EXISTS(SELECT 1 FROM public.job_assignments a WHERE a.job_id=j.id AND a.employee_id=e.id))) THEN
  RAISE EXCEPTION 'Only the completing worker or scoped supervisor may claim this award' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(j.line_items) i WHERE coalesce(i->>'status','Pending') NOT IN ('Completed','Picked','Short','Discontinued')) THEN
  RAISE EXCEPTION 'All job lines must be processed before points are awarded'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(e.id::text,0));
 SELECT * INTO w FROM public.worker_points WHERE employee_id=e.id::text FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.points_transactions WHERE employee_id=e.id::text AND job_id=j.id::text AND type='JOB_COMPLETE') THEN RETURN to_jsonb(w); END IF;
 IF w.id IS NOT NULL AND w.site_id IS DISTINCT FROM j.site_id::text THEN RAISE EXCEPTION 'Worker points belong to another site' USING ERRCODE='42501'; END IF;
 SELECT coalesce(s.country_configs->country,'{}'::jsonb) INTO cfg FROM public.system_config s WHERE id='00000000-0000-0000-0000-000000000001';
 cfg:=coalesce(cfg,'{}'::jsonb);
 IF NOT private.workplace_points_enabled(j.site_id) OR j.completed_at < coalesce(
   (cfg->>(CASE WHEN workplace_type='Distribution Center' THEN 'dcPointsEnabledSince' ELSE 'bonusEnabledSince' END))::timestamptz,
   '-infinity'::timestamptz) THEN RETURN NULL; END IF;
 IF workplace_type='Distribution Center' THEN
  rules:=cfg->'dcPointRules'; tiers:=cfg->'dcBonusTiers'; eligible_roles:=cfg->'dcPointsEligibleRoles';
 ELSE
  rules:=cfg->'warehousePointRules'; tiers:=cfg->'bonusTiers'; eligible_roles:=cfg->'warehousePointsEligibleRoles';
 END IF;
 IF eligible_roles IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM jsonb_array_elements(eligible_roles) r
   WHERE public.normalize_role(r->>'role')=public.normalize_role(e.role) AND r->'enabled'='true'::jsonb
 ) THEN RETURN NULL; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(j.line_items) i WHERE i->>'status'='Short')
 THEN RETURN jsonb_build_object('pending_review',true,'job_id',j.id); END IF;
 IF rules IS NULL THEN rules:='[{"id":"wpr-1","action":"PICK","points":15,"description":"Base points for picking a job","enabled":true},{"id":"wpr-2","action":"PACK","points":10,"description":"Base points for packing a job","enabled":true},{"id":"wpr-3","action":"PUTAWAY","points":8,"description":"Base points for putaway a job","enabled":true},{"id":"wpr-4","action":"TRANSFER","points":10,"description":"Base points for transfer a job","enabled":true},{"id":"wpr-5","action":"DISPATCH","points":8,"description":"Base points for dispatch a job","enabled":true},{"id":"wpr-6","action":"ITEM_BONUS","points":2,"description":"Points per item processed","enabled":true},{"id":"wpr-7","action":"ACCURACY_100","points":50,"description":"Bonus for 100% accuracy","enabled":true},{"id":"wpr-8","action":"ACCURACY_95","points":25,"description":"Bonus for 95%+ accuracy","enabled":true},{"id":"wpr-9","action":"STREAK_3","points":25,"description":"Bonus for 3-day active streak","enabled":true},{"id":"wpr-10","action":"STREAK_7","points":75,"description":"Bonus for 7-day active streak","enabled":true},{"id":"wpr-11","action":"STREAK_30","points":300,"description":"Bonus for 30-day active streak","enabled":true}]'::jsonb; END IF;
 IF tiers IS NULL OR jsonb_array_length(tiers)=0 THEN tiers:='[{"id":"tier-1","minPoints":0,"maxPoints":99,"bonusAmount":0,"bonusPerPoint":0,"tierName":"Training","tierColor":"gray"},{"id":"tier-2","minPoints":100,"maxPoints":299,"bonusAmount":500,"bonusPerPoint":0.5,"tierName":"Bronze","tierColor":"amber"},{"id":"tier-3","minPoints":300,"maxPoints":599,"bonusAmount":1200,"bonusPerPoint":0.75,"tierName":"Silver","tierColor":"gray"},{"id":"tier-4","minPoints":600,"maxPoints":999,"bonusAmount":2500,"bonusPerPoint":1,"tierName":"Gold","tierColor":"yellow"},{"id":"tier-5","minPoints":1000,"maxPoints":1999,"bonusAmount":5000,"bonusPerPoint":1.25,"tierName":"Platinum","tierColor":"cyan"},{"id":"tier-6","minPoints":2000,"maxPoints":null,"bonusAmount":10000,"bonusPerPoint":1.5,"tierName":"Diamond","tierColor":"purple"}]'::jsonb; END IF;
 SELECT count(*),coalesce(round(100.0*count(*) FILTER(WHERE i->>'status'<>'Short')/nullif(count(*),0)),100)
 INTO count_items,accuracy FROM jsonb_array_elements(j.line_items) i;
 SELECT coalesce((r->>'points')::integer,10) INTO base FROM jsonb_array_elements(rules) r WHERE r->>'action'=j.type AND (r->>'enabled')::boolean LIMIT 1;
 base:=coalesce(base,0); IF j.priority IN ('High','Critical') THEN base:=round(base*1.5); END IF;
 SELECT coalesce((r->>'points')::integer,0) INTO item_bonus FROM jsonb_array_elements(rules) r WHERE r->>'action'='ITEM_BONUS' AND (r->>'enabled')::boolean LIMIT 1;
 SELECT coalesce((r->>'points')::integer,0) INTO acc_bonus FROM jsonb_array_elements(rules) r WHERE r->>'action'=CASE WHEN accuracy>=100 THEN 'ACCURACY_100' WHEN accuracy>=95 THEN 'ACCURACY_95' END AND (r->>'enabled')::boolean LIMIT 1;
 pts:=greatest(0,base+count_items*greatest(0,coalesce(item_bonus,0))+coalesce(acc_bonus,0));
 IF pts=0 THEN RETURN NULL; END IF;

 local_tz := CASE country WHEN 'ET' THEN 'Africa/Addis_Ababa' WHEN 'KE' THEN 'Africa/Nairobi' ELSE 'UTC' END;
 clock:=j.completed_at;
 prev_jobs:=coalesce(w.total_jobs_completed,0);
 jobs_done:=prev_jobs+1;
 same_day := w.last_job_completed_at IS NOT NULL AND date_trunc('day', w.last_job_completed_at AT TIME ZONE local_tz) = date_trunc('day', clock AT TIME ZONE local_tz);
 same_week := w.last_job_completed_at IS NOT NULL AND date_trunc('week', w.last_job_completed_at AT TIME ZONE local_tz) = date_trunc('week', clock AT TIME ZONE local_tz);
 same_month := w.last_job_completed_at IS NOT NULL AND date_trunc('month', w.last_job_completed_at AT TIME ZONE local_tz) = date_trunc('month', clock AT TIME ZONE local_tz);

 streak:=CASE
  WHEN same_day THEN greatest(1,coalesce(w.current_streak,0))
  WHEN w.last_job_completed_at IS NOT NULL AND (w.last_job_completed_at AT TIME ZONE local_tz)::date = (clock AT TIME ZONE local_tz)::date - 1 THEN coalesce(w.current_streak,0)+1
  ELSE 1 END;
 IF NOT same_day THEN
  SELECT pts+coalesce((r->>'points')::integer,0) INTO total FROM jsonb_array_elements(rules) r
   WHERE r->>'action'='STREAK_'||streak AND (r->>'enabled')::boolean AND streak IN (3,7,30) LIMIT 1;
  pts:=coalesce(total,pts);
 END IF;
 achievements:=coalesce(w.achievements,'[]'::jsonb);
 FOR ach IN SELECT * FROM (VALUES
  ('first_job','First Mission','Rocket',25,jobs_done>=1),('centurion','Centurion','Award',150,jobs_done>=100),
  ('veteran','Warehouse Veteran','Medal',500,jobs_done>=500),('legend','Mythic Operator','Star',1000,jobs_done>=1000),
  ('streak_3','On Fire','Flame',25,streak>=3),('streak_7','Unstoppable','Shield',75,streak>=7),
  ('streak_30','Warehouse Legend','Crown',300,streak>=30),('perfect_accuracy','Eagle Eye','Target',75,accuracy>=100 AND jobs_done>=3)
 ) AS a(kind,title,icon,points,unlocked) LOOP
  IF ach.unlocked AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(achievements) a WHERE a->>'type'=ach.kind) THEN
   achievements:=achievements||jsonb_build_array(jsonb_build_object('id','ach-'||ach.kind||'-'||j.id::text,'type',ach.kind,'name',ach.title,'icon',ach.icon,'description',ach.title,'unlockedAt',clock,'pointsAwarded',ach.points)); pts:=pts+ach.points;
  END IF;
 END LOOP;

 total:=coalesce(w.total_points,0)+pts;
 today_pts:=CASE WHEN same_day THEN coalesce(w.today_points,0)+pts ELSE pts END;
 weekly_pts:=CASE WHEN same_week THEN coalesce(w.weekly_points,0)+pts ELSE pts END;
 monthly:=CASE WHEN same_month THEN coalesce(w.monthly_points,0)+pts ELSE pts END;

 avg_accuracy:=round(((coalesce(w.average_accuracy,accuracy)*prev_jobs)+accuracy)/jobs_done,2);
 job_minutes:=greatest(0,extract(epoch from (clock - j.created_at))/60.0);
 avg_time:=round(((coalesce(w.average_time_per_job,job_minutes)*prev_jobs)+job_minutes)/jobs_done,2);

 SELECT r INTO tier FROM jsonb_array_elements(tiers) r WHERE monthly>=(r->>'minPoints')::integer AND (r->>'maxPoints' IS NULL OR monthly<=(r->>'maxPoints')::integer) LIMIT 1;
 tier:=coalesce(tier,tiers->0);
 SELECT * INTO lvl FROM (VALUES (1,0,'Rookie'),(2,100,'Apprentice'),(3,300,'Worker'),(4,600,'Skilled'),(5,1000,'Expert'),(6,2000,'Pro'),(7,4000,'Master'),(8,7000,'Elite'),(9,12000,'Champion'),(10,20000,'Legend')) l(level,threshold,title) WHERE threshold<=total ORDER BY threshold DESC LIMIT 1;
 INSERT INTO public.worker_points(employee_id,site_id,employee_name,employee_avatar,total_points,weekly_points,monthly_points,today_points,total_jobs_completed,total_items_picked,average_accuracy,average_time_per_job,current_streak,longest_streak,last_job_completed_at,last_updated,achievements,level,level_title,current_bonus_tier,estimated_bonus,bonus_period_points)
 VALUES(e.id::text,j.site_id::text,e.name,e.avatar,total,weekly_pts,monthly,today_pts,jobs_done,
 coalesce(w.total_items_picked,0)+CASE WHEN j.type='PICK' THEN coalesce((SELECT sum((i->>'pickedQty')::numeric) FROM jsonb_array_elements(j.line_items)i),0) ELSE 0 END,
 avg_accuracy,avg_time,streak,greatest(streak,coalesce(w.longest_streak,0)),clock,now(),achievements,lvl.level,lvl.title,tier->>'tierName',coalesce((tier->>'bonusAmount')::numeric,0)+monthly*coalesce((tier->>'bonusPerPoint')::numeric,0),monthly)
 ON CONFLICT(employee_id) DO UPDATE SET
  total_points=excluded.total_points, weekly_points=excluded.weekly_points,
  monthly_points=excluded.monthly_points, today_points=excluded.today_points,
  total_jobs_completed=excluded.total_jobs_completed, total_items_picked=excluded.total_items_picked,
  average_accuracy=excluded.average_accuracy, average_time_per_job=excluded.average_time_per_job,
  current_streak=excluded.current_streak, longest_streak=excluded.longest_streak,
  last_job_completed_at=excluded.last_job_completed_at, last_updated=excluded.last_updated,
  achievements=excluded.achievements, level=excluded.level, level_title=excluded.level_title,
  current_bonus_tier=excluded.current_bonus_tier, estimated_bonus=excluded.estimated_bonus,
  bonus_period_points=excluded.bonus_period_points
 RETURNING * INTO w;
 INSERT INTO public.points_transactions(employee_id,job_id,points,type,description) VALUES(e.id::text,j.id::text,pts,'JOB_COMPLETE','Completed '||j.type||' job: '||coalesce(j.job_number,j.id::text));
 RETURN to_jsonb(w);
END;
$function$;

CREATE OR REPLACE FUNCTION private.read_store_performance(p_site uuid, p_country text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE actor public.employees%ROWTYPE; month_start timestamptz; enabled boolean; local_tz text;
BEGIN
    SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
    IF actor.id IS NULL OR NOT public.is_site_in_my_authorized_scope(p_site::text,p_country)
       OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id=p_site AND country=p_country AND type='Store')
       OR NOT (public.get_my_role() IN ('group_ceo','country_managing_director','country_operations_director',
            'country_finance_director','regional_operations_manager','regional_finance_manager','area_operations_manager')
         OR (actor.site_id=p_site AND public.get_my_role() IN ('store_manager','assistant_store_manager','shift_supervisor')))
    THEN RAISE EXCEPTION 'Store performance is outside this account scope' USING ERRCODE='42501'; END IF;
    enabled:=private.workplace_points_enabled(p_site);
    local_tz:=CASE upper(p_country) WHEN 'ET' THEN 'Africa/Addis_Ababa' WHEN 'KE' THEN 'Africa/Nairobi' ELSE 'UTC' END;
    month_start:=date_trunc('month',now() AT TIME ZONE local_tz) AT TIME ZONE local_tz;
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
END $function$;

CREATE OR REPLACE FUNCTION private.sync_store_points_from_performance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_site_id uuid; v_country text; v_site_name text; v_local_tz text;
    v_day_start timestamptz; v_week_start timestamptz; v_month_start timestamptz;
    v_total_points integer := 0; v_today_points integer := 0;
    v_weekly_points integer := 0; v_monthly_points integer := 0;
    v_tx_count integer := 0; v_total_revenue numeric := 0;
    v_avg_ticket numeric := 0; v_estimated_bonus numeric := 0; v_last_tx timestamptz;
BEGIN
    v_site_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.site_id ELSE NEW.site_id END;
    v_country := upper(CASE WHEN TG_OP = 'DELETE' THEN OLD.country_code ELSE NEW.country_code END);

    SELECT name INTO v_site_name FROM public.sites WHERE id = v_site_id;
    IF v_site_name IS NULL THEN RETURN NULL; END IF;

    v_local_tz := CASE v_country WHEN 'ET' THEN 'Africa/Addis_Ababa' WHEN 'KE' THEN 'Africa/Nairobi' ELSE 'UTC' END;
    v_day_start := date_trunc('day', now() AT TIME ZONE v_local_tz) AT TIME ZONE v_local_tz;
    v_week_start := date_trunc('week', now() AT TIME ZONE v_local_tz) AT TIME ZONE v_local_tz;
    v_month_start := date_trunc('month', now() AT TIME ZONE v_local_tz) AT TIME ZONE v_local_tz;

    SELECT
        coalesce(sum(e.points), 0)::integer,
        coalesce(sum(e.points) FILTER (WHERE e.recorded_at >= v_day_start), 0)::integer,
        coalesce(sum(e.points) FILTER (WHERE e.recorded_at >= v_week_start), 0)::integer,
        coalesce(sum(e.points) FILTER (WHERE e.recorded_at >= v_month_start), 0)::integer,
        count(*) FILTER (WHERE e.source_type = 'sale')::integer,
        greatest(0, round(coalesce(sum(e.points::numeric * e.commission_per_point) FILTER (WHERE e.recorded_at >= v_month_start), 0))),
        max(e.recorded_at) FILTER (WHERE e.source_type = 'sale')
    INTO v_total_points, v_today_points, v_weekly_points, v_monthly_points, v_tx_count, v_estimated_bonus, v_last_tx
    FROM private.store_performance_events e
    WHERE e.site_id = v_site_id AND upper(e.country_code) = v_country;

    SELECT coalesce(sum(s.total), 0) INTO v_total_revenue
    FROM public.sales s
    WHERE s.site_id = v_site_id AND upper(s.country_code) = v_country AND s.status NOT IN ('Cancelled', 'Refunded');

    v_avg_ticket := CASE WHEN v_tx_count > 0 THEN round(v_total_revenue / v_tx_count, 2) ELSE 0 END;

    INSERT INTO public.store_points (
        site_id, site_name, total_points, weekly_points, monthly_points, today_points,
        total_transactions, total_revenue, average_ticket_size, customer_satisfaction,
        last_transaction_at, last_updated, estimated_bonus
    )
    VALUES (
        v_site_id::text, v_site_name, v_total_points, v_weekly_points, v_monthly_points, v_today_points,
        v_tx_count, v_total_revenue, v_avg_ticket, 0, v_last_tx, now(), v_estimated_bonus
    )
    ON CONFLICT (site_id) DO UPDATE SET
        site_name = EXCLUDED.site_name,
        total_points = EXCLUDED.total_points,
        weekly_points = EXCLUDED.weekly_points,
        monthly_points = EXCLUDED.monthly_points,
        today_points = EXCLUDED.today_points,
        total_transactions = EXCLUDED.total_transactions,
        total_revenue = EXCLUDED.total_revenue,
        average_ticket_size = EXCLUDED.average_ticket_size,
        last_transaction_at = EXCLUDED.last_transaction_at,
        last_updated = EXCLUDED.last_updated,
        estimated_bonus = EXCLUDED.estimated_bonus;

    RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS sync_store_points_from_performance_event ON private.store_performance_events;
CREATE TRIGGER sync_store_points_from_performance_event
    AFTER INSERT OR UPDATE OR DELETE ON private.store_performance_events
    FOR EACH ROW EXECUTE FUNCTION private.sync_store_points_from_performance();
