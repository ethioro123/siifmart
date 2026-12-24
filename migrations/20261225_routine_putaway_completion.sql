-- The first confirmed placement claims an open putaway job under its existing row lock.
CREATE OR REPLACE FUNCTION private.place_putaway_stock(p_job_id uuid, p_item_index integer, p_quantity numeric, p_location text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor public.employees%ROWTYPE; job public.wms_jobs%ROWTYPE;
 source public.products%ROWTYPE; destination public.products%ROWTYPE;
 line jsonb; expected numeric; item_sku text; bin_code text := upper(btrim(p_location)); country text;
 next_line jsonb; manager boolean; job_ref text; receiving_day date;
 target_zone public.warehouse_zones%ROWTYPE; zone_count integer; used numeric; required_storage text; actual_storage text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authenticated warehouse employee required' USING ERRCODE='42501'; END IF;
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 IF actor.id IS NULL THEN RAISE EXCEPTION 'Active warehouse employee required' USING ERRCODE='42501'; END IF;
 SELECT * INTO job FROM public.wms_jobs WHERE id=p_job_id FOR UPDATE;
 IF job.id IS NULL OR job.type<>'PUTAWAY' OR job.status NOT IN ('Pending','In-Progress') THEN
  RAISE EXCEPTION 'Active PUTAWAY job required'; END IF;
 SELECT upper(s.country) INTO country FROM public.sites s WHERE s.id=job.site_id AND s.type IN ('Warehouse','Distribution Center');
 manager := actor.role IN ('group_ceo','warehouse_manager','country_operations_director','country_managing_director');
 IF NOT manager AND actor.role NOT IN ('picker','packer','receiver','receiving_operator','putaway_operator','replenishment_operator','inventory_controller','stock_counter','dispatch_operator','returns_operator','fleet_mechanic','inventory_specialist','forklift_operator','stock_clerk','inbound_qc_inspector','returns_clerk','driver') THEN
  RAISE EXCEPTION 'Warehouse floor role required' USING ERRCODE='42501'; END IF;
 IF country IS NULL OR country IS DISTINCT FROM upper(job.country_code)
  OR NOT public.is_site_in_my_authorized_scope(job.site_id::text,country)
  OR (actor.role<>'group_ceo' AND (actor.site_id IS DISTINCT FROM job.site_id OR country IS DISTINCT FROM public.get_my_country_code_strict()))
  OR (NOT manager AND nullif(job.assigned_to,'') IS NOT NULL AND (job.assigned_to IS DISTINCT FROM actor.id::text OR NOT EXISTS
    (SELECT 1 FROM public.job_assignments a WHERE a.job_id=job.id AND a.employee_id=actor.id))) THEN
  RAISE EXCEPTION 'Putaway requires the assigned worker at this facility' USING ERRCODE='42501'; END IF;
 IF p_item_index IS NULL OR p_item_index<0 OR p_item_index>=jsonb_array_length(job.line_items) THEN RAISE EXCEPTION 'Invalid job line'; END IF;
 line:=job.line_items->p_item_index;
 IF coalesce(line->>'status','Pending') IN ('Picked','Completed','Short') THEN RAISE EXCEPTION 'Placement already recorded; refresh the job'; END IF;
 expected:=coalesce((line->>'expectedQty')::numeric,0); item_sku:=nullif(btrim(line->>'sku'),'');
 IF item_sku IS NULL OR p_quantity IS NULL OR p_quantity::text IN ('NaN','Infinity','-Infinity') OR p_quantity<=0 OR p_quantity>expected THEN RAISE EXCEPTION 'Invalid physical placement quantity'; END IF;
 IF bin_code IS NULL OR bin_code !~ '^[A-Z]-[0-9]{2}-[0-9]{2}$' OR bin_code ~ '-00' THEN RAISE EXCEPTION 'Scan a valid storage bin'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(job.site_id::text||':'||item_sku||':'||bin_code,0));
 IF coalesce(line->>'condition','Good') <> 'Good' THEN RAISE EXCEPTION 'Hold damaged or rejected goods for supervised resolution before putaway'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('putaway-capacity:'||job.site_id::text,0));
 SELECT p.* INTO source FROM public.products p WHERE p.site_id=job.site_id AND p.sku=item_sku
 ORDER BY (p.id::text=coalesce(line->>'productId','')) DESC,(coalesce(p.stock,0)=0 AND p.location='On Order') DESC,p.id LIMIT 1 FOR UPDATE;
 IF source.id IS NULL THEN RAISE EXCEPTION 'Receiving product is missing at this facility'; END IF;

 required_storage:=lower(coalesce(nullif(source.custom_attributes#>>'{storage,type}',''),source.category,''));
 required_storage:=CASE WHEN required_storage ~ 'froz|freez' THEN 'frozen' WHEN required_storage ~ 'chill|cold|refriger' THEN 'chilled' ELSE 'ambient' END;
 IF coalesce(nullif(line->>'expiryDate','')::date,source.expiry_date)<current_date OR lower(source.status) IN ('quarantined','damaged','expired') THEN
  RAISE EXCEPTION 'Hold expired or unavailable goods for supervised resolution'; END IF;
 SELECT count(*) INTO zone_count FROM public.warehouse_zones z WHERE z.site_id=job.site_id
 AND (upper(btrim(z.name)) ~ ('^(ZONE[[:space:]]+)?'||left(bin_code,1)||'($|[[:space:]-])')
 OR EXISTS(SELECT 1 FROM public.products p WHERE p.site_id=job.site_id AND p.zone_id=z.id AND upper(p.location) LIKE left(bin_code,1)||'-%'));
 IF zone_count>1 THEN RAISE EXCEPTION 'Storage zone mapping is ambiguous'; END IF;
 SELECT z.* INTO target_zone FROM public.warehouse_zones z WHERE z.site_id=job.site_id
 AND (upper(btrim(z.name)) ~ ('^(ZONE[[:space:]]+)?'||left(bin_code,1)||'($|[[:space:]-])')
 OR EXISTS(SELECT 1 FROM public.products p WHERE p.site_id=job.site_id AND p.zone_id=z.id AND upper(p.location) LIKE left(bin_code,1)||'-%')) FOR UPDATE;
 IF target_zone.id IS NULL THEN
  IF required_storage<>'ambient' OR EXISTS(SELECT 1 FROM public.warehouse_zones z WHERE z.site_id=job.site_id) THEN
   RAISE EXCEPTION 'Configure a compatible storage zone for this bin'; END IF;
 ELSE
  IF coalesce(target_zone.is_locked,false) OR target_zone.allow_putaway=false OR lower(target_zone.type) IN ('staging','damaged','secure') THEN
   RAISE EXCEPTION 'This zone is locked or unavailable for putaway'; END IF;
  actual_storage:=lower(coalesce(nullif(target_zone.temperature,''),target_zone.type,''));
  actual_storage:=CASE WHEN actual_storage ~ 'froz|freez' THEN 'frozen' WHEN actual_storage ~ 'chill|cold|refriger' THEN 'chilled' ELSE 'ambient' END;
  IF actual_storage<>required_storage THEN RAISE EXCEPTION 'Product storage requirement does not match the zone'; END IF;
  SELECT greatest(coalesce(target_zone.occupied,0),coalesce(sum(greatest(p.stock,0)),0)) INTO used FROM public.products p
   WHERE p.site_id=job.site_id AND (p.zone_id=target_zone.id OR upper(p.location) LIKE left(bin_code,1)||'-%');
  IF target_zone.capacity>0 AND used+p_quantity>target_zone.capacity THEN RAISE EXCEPTION 'Storage zone capacity would be exceeded'; END IF;
 END IF;

 IF NOT manager AND nullif(job.assigned_to,'') IS NULL THEN
  UPDATE public.wms_jobs SET assigned_to=actor.id::text WHERE id=job.id;
  INSERT INTO public.job_assignments(job_id,employee_id,employee_name,status)
  VALUES(job.id,actor.id,actor.name,'In-Progress');
 END IF;
 receiving_day:=private.putaway_receiving_day(job.id);
 PERFORM set_config('siifmart.putaway_job',job.id::text,true);
 IF EXISTS(SELECT 1 FROM public.products p WHERE p.site_id=job.site_id AND p.location=bin_code AND p.stock>0 AND
 (p.sku IS DISTINCT FROM item_sku OR lower(p.status) IN('quarantined','damaged','expired','inactive') OR p.expiry_date<current_date OR NOT (
 (p.batch_number IS NOT DISTINCT FROM coalesce(nullif(line->>'batchNumber',''),source.batch_number)
 AND p.expiry_date IS NOT DISTINCT FROM coalesce(nullif(line->>'expiryDate','')::date,source.expiry_date))
 OR (receiving_day IS NOT NULL AND p.received_on=receiving_day)))) THEN
  RAISE EXCEPTION 'The bin has stock from an incompatible lot or receiving day. Scan another bin.' USING ERRCODE='P0001',DETAIL='PUTAWAY_BIN_LOT_CONFLICT'; END IF;
 SELECT p.* INTO destination FROM public.products p WHERE p.site_id=job.site_id AND p.sku=item_sku AND p.location=bin_code
 AND ((p.batch_number IS NOT DISTINCT FROM coalesce(nullif(line->>'batchNumber',''),source.batch_number)
 AND p.expiry_date IS NOT DISTINCT FROM coalesce(nullif(line->>'expiryDate','')::date,source.expiry_date)
 AND p.received_on IS NOT DISTINCT FROM receiving_day) OR coalesce(p.stock,0)=0)
 ORDER BY (p.batch_number IS NOT DISTINCT FROM coalesce(nullif(line->>'batchNumber',''),source.batch_number)
 AND p.expiry_date IS NOT DISTINCT FROM coalesce(nullif(line->>'expiryDate','')::date,source.expiry_date)
 AND p.received_on IS NOT DISTINCT FROM receiving_day) DESC,p.id LIMIT 1 FOR UPDATE;
 IF destination.id IS NOT NULL THEN
  UPDATE public.products SET stock=coalesce(stock,0)+p_quantity,status='active',received_on=receiving_day,
    batch_number=coalesce(nullif(line->>'batchNumber',''),source.batch_number),
    expiry_date=coalesce(nullif(line->>'expiryDate','')::date,source.expiry_date)
  WHERE id=destination.id RETURNING * INTO destination;
 ELSIF coalesce(source.stock,0)=0 AND source.location IN ('On Order','Receiving Dock','Pending Putaway') THEN
  UPDATE public.products SET location=bin_code,stock=p_quantity,status='active',received_on=receiving_day,
    batch_number=coalesce(nullif(line->>'batchNumber',''),source.batch_number),
    expiry_date=coalesce(nullif(line->>'expiryDate','')::date,source.expiry_date)
  WHERE id=source.id RETURNING * INTO destination;
 ELSE
  INSERT INTO public.products SELECT (jsonb_populate_record(NULL::public.products,to_jsonb(source)||jsonb_build_object(
    'id',gen_random_uuid(),'received_on',receiving_day,'location',bin_code,'stock',p_quantity,'status','active','created_at',now(),'updated_at',now(),
    'batch_number',coalesce(nullif(line->>'batchNumber',''),source.batch_number),
    'expiry_date',coalesce(nullif(line->>'expiryDate','')::date,source.expiry_date)))).* RETURNING * INTO destination;
 END IF;
 IF destination.site_id IS DISTINCT FROM job.site_id OR destination.location IS DISTINCT FROM bin_code THEN
  RAISE EXCEPTION 'Placement location was changed before confirmation';
 END IF;
 IF target_zone.id IS NOT NULL THEN UPDATE public.products SET zone_id=target_zone.id WHERE id=destination.id; END IF;
 next_line:=line||jsonb_build_object('status',CASE WHEN p_quantity<expected THEN 'Short' ELSE 'Picked' END,
   'pickedQty',p_quantity,'location',bin_code);
 UPDATE public.wms_jobs SET line_items=jsonb_set(line_items,ARRAY[p_item_index::text],next_line),status='In-Progress' WHERE id=job.id;

 -- Use job's own readable job_number (separate from PO, similar to pick/pack)
 job_ref := coalesce(
   nullif(job.job_number, ''),
   upper(substr(replace(job.id::text, '-', ''), 1, 6))
 );

 INSERT INTO public.stock_movements(site_id,product_id,product_name,type,quantity,movement_date,performed_by,reason,batch_number)
 VALUES(job.site_id,destination.id,destination.name,'IN',p_quantity,now(),actor.name,'Putaway job '||job_ref||' line '||(p_item_index+1)||' to '||bin_code,destination.batch_number);
 PERFORM set_config('siifmart.putaway_job','',true);
 RETURN jsonb_build_object('product_id',destination.id,'job_id',job.id,'item_index',p_item_index,'quantity',p_quantity,'location',bin_code);
END;
$function$;

CREATE FUNCTION private.stamp_confirmed_putaway_completion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 IF actor.id IS NULL OR public.is_site_in_my_authorized_scope(OLD.site_id::text,OLD.country_code) IS NOT TRUE
  OR (actor.role<>'group_ceo' AND (actor.site_id IS DISTINCT FROM OLD.site_id
   OR public.get_my_country_code_strict() IS DISTINCT FROM OLD.country_code))
  OR (actor.role NOT IN ('group_ceo','warehouse_manager','country_operations_director','country_managing_director')
   AND (OLD.assigned_to IS DISTINCT FROM actor.id::text OR NOT EXISTS (
    SELECT 1 FROM public.job_assignments a WHERE a.job_id=OLD.id AND a.employee_id=actor.id
   ))) THEN
  RAISE EXCEPTION 'Putaway completion requires the scoped employee who performed the work' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(OLD.line_items) l WHERE l->>'status' IN ('Picked','Completed','Short'))
  OR EXISTS (SELECT 1 FROM jsonb_array_elements(OLD.line_items) l
   WHERE coalesce(l->>'status','Pending') NOT IN ('Picked','Completed','Short')) THEN
  RAISE EXCEPTION 'All putaway lines require recorded placement before completion';
 END IF;
 NEW.line_items:=OLD.line_items;
 NEW.completed_by:=actor.id::text;
 NEW.completed_at:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.stamp_confirmed_putaway_completion() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aa_confirm_putaway_completion BEFORE UPDATE OF status ON public.wms_jobs
 FOR EACH ROW WHEN (OLD.type='PUTAWAY' AND NEW.status='Completed' AND OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION private.stamp_confirmed_putaway_completion();

CREATE POLICY wms_routine_receipt_and_putaway_read ON public.wms_jobs FOR SELECT TO authenticated
USING (
 site_id=public.get_my_site_id() AND country_code=public.get_my_country_code_strict()
 AND (
  (type='RECEIVE' AND status='Completed' AND completed_by=auth.uid()::text AND line_items='[]'::jsonb)
  OR (type='PUTAWAY' AND status IN ('Pending','In-Progress') AND nullif(assigned_to,'') IS NULL
   AND public.normalize_role(public.get_my_role()) IN (
    'picker','packer','receiver','inventory_specialist','forklift_operator','stock_clerk','driver',
    'receiving_operator','putaway_operator','inbound_qc_inspector','returns_operator','returns_clerk'
   ))
 )
);
