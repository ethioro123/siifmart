-- Phase 3: session-bound live custody evidence and store acceptance PIN.
ALTER TABLE public.sites
  ADD COLUMN IF NOT EXISTS custody_latitude double precision,
  ADD COLUMN IF NOT EXISTS custody_longitude double precision,
  ADD COLUMN IF NOT EXISTS custody_geofence_tolerance_m integer NOT NULL DEFAULT 150;

ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS sites_custody_coordinates_check;
ALTER TABLE public.sites ADD CONSTRAINT sites_custody_coordinates_check CHECK (
  (custody_latitude IS NULL AND custody_longitude IS NULL)
  OR (custody_latitude BETWEEN -90 AND 90 AND custody_longitude BETWEEN -180 AND 180)
);
ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS sites_custody_tolerance_check;
ALTER TABLE public.sites ADD CONSTRAINT sites_custody_tolerance_check
  CHECK (custody_geofence_tolerance_m BETWEEN 25 AND 1000);

CREATE TABLE IF NOT EXISTS private.custody_capture_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stage text NOT NULL CHECK (stage IN ('warehouse_receiving','store_transfer')),
  reference_id uuid NOT NULL,
  site_id uuid NOT NULL REFERENCES public.sites(id),
  country_code varchar(2) NOT NULL,
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  session_id uuid NOT NULL,
  object_path text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '5 minutes'),
  completed_at timestamptz,
  CONSTRAINT custody_challenge_country_check CHECK (country_code ~ '^[A-Z]{2}$')
);
REVOKE ALL ON private.custody_capture_challenges FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.custody_acceptance_pins (
  employee_id uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  updated_session_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON private.custody_acceptance_pins FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.custody_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL UNIQUE REFERENCES private.custody_capture_challenges(id),
  stage text NOT NULL CHECK (stage IN ('warehouse_receiving','store_transfer')),
  reference_id uuid NOT NULL,
  site_id uuid NOT NULL REFERENCES public.sites(id),
  country_code varchar(2) NOT NULL,
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  session_id uuid NOT NULL,
  object_path text NOT NULL UNIQUE,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m integer NOT NULL CHECK (accuracy_m BETWEEN 0 AND 250),
  distance_m integer NOT NULL CHECK (distance_m >= 0),
  outcome text NOT NULL CHECK (outcome IN ('accepted','rejected')),
  rejection_reason text CHECK (rejection_reason IN ('counterfeit','short_weight','near_expiry','seal_broken','other')),
  notes text,
  captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  consumed_at timestamptz,
  CONSTRAINT custody_evidence_country_check CHECK (country_code ~ '^[A-Z]{2}$'),
  CONSTRAINT custody_rejection_reason_check CHECK (
    (outcome='accepted' AND rejection_reason IS NULL)
    OR (outcome='rejected' AND rejection_reason IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS custody_evidence_reference_idx
  ON public.custody_evidence(country_code,site_id,stage,reference_id,captured_at DESC);
ALTER TABLE public.custody_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.custody_evidence FROM PUBLIC, anon;
GRANT SELECT ON public.custody_evidence TO authenticated;
DROP POLICY IF EXISTS custody_evidence_scoped_read ON public.custody_evidence;
CREATE POLICY custody_evidence_scoped_read ON public.custody_evidence FOR SELECT TO authenticated USING (
  employee_id=auth.uid() OR public.is_site_in_my_authorized_scope(site_id::text,country_code)
);

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('custody-evidence','custody-evidence',false,1500000,ARRAY['image/jpeg','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=1500000,allowed_mime_types=ARRAY['image/jpeg','image/webp'];

CREATE OR REPLACE FUNCTION private.custody_upload_allowed(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.custody_capture_challenges c
  WHERE c.object_path=p_name AND c.employee_id=auth.uid()
   AND c.session_id=(auth.jwt()->>'session_id')::uuid
   AND c.completed_at IS NULL AND c.expires_at>clock_timestamp())
$$;
REVOKE ALL ON FUNCTION private.custody_upload_allowed(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.custody_upload_allowed(text) TO authenticated;

DROP POLICY IF EXISTS custody_evidence_upload ON storage.objects;
CREATE POLICY custody_evidence_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id='custody-evidence' AND private.custody_upload_allowed(name)
);
DROP POLICY IF EXISTS custody_evidence_object_read ON storage.objects;
CREATE POLICY custody_evidence_object_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id='custody-evidence' AND EXISTS(
    SELECT 1 FROM public.custody_evidence e WHERE e.object_path=name
      AND (e.employee_id=auth.uid() OR public.is_site_in_my_authorized_scope(e.site_id::text,e.country_code))
  )
);

CREATE OR REPLACE FUNCTION private.current_custody_session() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT CASE WHEN auth.jwt()->>'session_id' ~ '^[0-9a-fA-F-]{36}$'
    THEN (auth.jwt()->>'session_id')::uuid ELSE NULL END
$$;
REVOKE ALL ON FUNCTION private.current_custody_session() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.begin_custody_capture(p_stage text,p_reference uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; target_site uuid; target_country text; session_value uuid;
 challenge_id uuid:=gen_random_uuid(); path text; normalized_role text;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,'active'))='active';
 session_value:=private.current_custody_session(); normalized_role:=public.normalize_role(actor.role);
 IF actor.id IS NULL OR session_value IS NULL THEN RAISE EXCEPTION 'An active authenticated session is required' USING ERRCODE='42501'; END IF;
 IF p_stage='warehouse_receiving' THEN
  SELECT site_id,country_code INTO target_site,target_country FROM public.purchase_orders WHERE id=p_reference;
  IF normalized_role NOT IN('warehouse_manager','receiver','receiving_operator','inbound_qc_inspector','inventory_specialist','group_ceo','country_managing_director') THEN
   RAISE EXCEPTION 'Warehouse receiving authority required' USING ERRCODE='42501'; END IF;
 ELSIF p_stage='store_transfer' THEN
  SELECT dest_site_id,country_code INTO target_site,target_country FROM public.wms_jobs
   WHERE id=p_reference AND type='TRANSFER' AND transfer_status IN('Delivered','Partially Delivered');
  IF normalized_role NOT IN('store_manager','group_ceo') THEN RAISE EXCEPTION 'Store Manager authority required' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'Unsupported custody stage'; END IF;
 IF target_site IS NULL OR NOT public.is_site_in_my_authorized_scope(target_site::text,target_country) THEN
  RAISE EXCEPTION 'Custody reference is outside the active facility' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sites s WHERE s.id=target_site AND s.country=target_country
   AND s.custody_latitude IS NOT NULL AND s.custody_longitude IS NOT NULL) THEN
  RAISE EXCEPTION 'Facility custody coordinates must be configured before capture'; END IF;
 path:=upper(target_country)||'/'||target_site::text||'/'||p_stage||'/'||p_reference::text||'/'||challenge_id::text||'.webp';
 INSERT INTO private.custody_capture_challenges(id,stage,reference_id,site_id,country_code,employee_id,session_id,object_path)
 VALUES(challenge_id,p_stage,p_reference,target_site,upper(target_country),actor.id,session_value,path);
 RETURN jsonb_build_object('challengeId',challenge_id,'objectPath',path,'expiresAt',clock_timestamp()+interval '5 minutes','serverTime',clock_timestamp());
END $$;
REVOKE ALL ON FUNCTION public.begin_custody_capture(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.begin_custody_capture(text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_custody_capture(
 p_challenge uuid,p_object_path text,p_latitude double precision,p_longitude double precision,
 p_accuracy_m integer,p_outcome text,p_rejection_reason text DEFAULT NULL,p_notes text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.custody_capture_challenges%ROWTYPE; s public.sites%ROWTYPE; distance_value integer; evidence_id uuid;
 po_id uuid; normalized_reason text:=lower(nullif(trim(p_rejection_reason),''));
BEGIN
 SELECT * INTO c FROM private.custody_capture_challenges WHERE id=p_challenge FOR UPDATE;
 IF c.id IS NULL OR c.employee_id<>auth.uid() OR c.session_id<>private.current_custody_session()
 OR c.completed_at IS NOT NULL OR c.expires_at<=clock_timestamp() OR c.object_path<>p_object_path THEN
  RAISE EXCEPTION 'Capture challenge is invalid or expired' USING ERRCODE='42501'; END IF;
 IF p_accuracy_m NOT BETWEEN 0 AND 250 OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
  RAISE EXCEPTION 'A precise live facility location is required'; END IF;
 IF p_outcome NOT IN('accepted','rejected') OR (p_outcome='accepted' AND normalized_reason IS NOT NULL)
 OR (p_outcome='rejected' AND normalized_reason NOT IN('counterfeit','short_weight','near_expiry','seal_broken','other')) THEN
  RAISE EXCEPTION 'Select a valid inspection outcome'; END IF;
 IF length(coalesce(p_notes,''))>1200 THEN RAISE EXCEPTION 'Inspection notes are too long'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='custody-evidence' AND o.name=p_object_path AND o.owner_id=auth.uid()::text) THEN
  RAISE EXCEPTION 'The live camera image was not uploaded'; END IF;
 SELECT * INTO s FROM public.sites WHERE id=c.site_id;
 distance_value:=round(6371000*acos(least(1,greatest(-1,
   cos(radians(s.custody_latitude))*cos(radians(p_latitude))*cos(radians(p_longitude)-radians(s.custody_longitude))
   +sin(radians(s.custody_latitude))*sin(radians(p_latitude))))));
 IF distance_value>s.custody_geofence_tolerance_m THEN RAISE EXCEPTION 'Capture is outside the configured facility boundary'; END IF;
 INSERT INTO public.custody_evidence(challenge_id,stage,reference_id,site_id,country_code,employee_id,session_id,
  object_path,latitude,longitude,accuracy_m,distance_m,outcome,rejection_reason,notes)
 VALUES(c.id,c.stage,c.reference_id,c.site_id,c.country_code,c.employee_id,c.session_id,p_object_path,p_latitude,p_longitude,
  p_accuracy_m,distance_value,p_outcome,normalized_reason,nullif(trim(p_notes),'')) RETURNING id INTO evidence_id;
 UPDATE private.custody_capture_challenges SET completed_at=clock_timestamp() WHERE id=c.id;
 IF p_outcome='rejected' THEN
  IF c.stage='warehouse_receiving' THEN po_id:=c.reference_id;
  ELSE SELECT po.id INTO po_id FROM public.wms_jobs j JOIN public.purchase_orders po
    ON po.id::text=j.order_ref OR po.po_number=j.order_ref WHERE j.id=c.reference_id LIMIT 1; END IF;
  IF po_id IS NOT NULL THEN
   UPDATE public.purchase_orders SET sourcing_release_status='held' WHERE id=po_id;
   UPDATE private.sourcing_lane_decisions SET lane='red',release_status='held' WHERE po_id=po_id;
  END IF;
 END IF;
 RETURN jsonb_build_object('evidenceId',evidence_id,'capturedAt',clock_timestamp(),'distanceM',distance_value,'outcome',p_outcome);
END $$;
REVOKE ALL ON FUNCTION public.complete_custody_capture(uuid,text,double precision,double precision,integer,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.complete_custody_capture(uuid,text,double precision,double precision,integer,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_custody_acceptance_pin(p_pin text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; session_value uuid:=private.current_custody_session();
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,'active'))='active';
 IF actor.id IS NULL OR public.normalize_role(actor.role) NOT IN('store_manager','group_ceo') OR session_value IS NULL THEN
  RAISE EXCEPTION 'Store Manager authority required' USING ERRCODE='42501'; END IF;
 IF p_pin !~ '^[0-9]{4}$' THEN RAISE EXCEPTION 'Enter exactly four digits'; END IF;
 INSERT INTO private.custody_acceptance_pins(employee_id,pin_hash,updated_session_id)
 VALUES(actor.id,extensions.crypt(p_pin,extensions.gen_salt('bf',10)),session_value)
 ON CONFLICT(employee_id) DO UPDATE SET pin_hash=excluded.pin_hash,updated_session_id=excluded.updated_session_id,updated_at=clock_timestamp();
 RETURN jsonb_build_object('configured',true);
END $$;
REVOKE ALL ON FUNCTION public.set_custody_acceptance_pin(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_custody_acceptance_pin(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_custody_pin_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('configured',EXISTS(
  SELECT 1 FROM private.custody_acceptance_pins p
  WHERE p.employee_id=auth.uid() AND p.updated_session_id=private.current_custody_session()
 ))
$$;
REVOKE ALL ON FUNCTION public.get_custody_pin_status() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_custody_pin_status() TO authenticated;

CREATE OR REPLACE FUNCTION private.consume_custody_evidence(p_stage text,p_reference uuid,p_evidence uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.custody_evidence SET consumed_at=clock_timestamp() WHERE id=p_evidence AND stage=p_stage AND reference_id=p_reference
  AND employee_id=auth.uid() AND session_id=private.current_custody_session() AND outcome='accepted' AND consumed_at IS NULL
  AND captured_at>clock_timestamp()-interval '10 minutes';
 IF NOT FOUND THEN RAISE EXCEPTION 'Fresh live custody evidence from this session is required'; END IF;
END $$;
REVOKE ALL ON FUNCTION private.consume_custody_evidence(text,uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.save_receiving_split_with_custody(
 p_request uuid,p_po uuid,p_item uuid,p_jobs jsonb,p_previous numeric,p_evidence uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM private.consume_custody_evidence('warehouse_receiving',p_po,p_evidence);
 result:=private.save_receiving_split(p_request,p_po,p_item,p_jobs,p_previous);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.save_receiving_split_with_custody(uuid,uuid,uuid,jsonb,numeric,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_receiving_split_with_custody(uuid,uuid,uuid,jsonb,numeric,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.configure_site_custody_geofence(p_site uuid,p_latitude double precision,p_longitude double precision,p_tolerance_m integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(coalesce(status,'active'))='active';
 IF actor.id IS NULL OR public.normalize_role(actor.role) NOT IN('group_ceo','country_managing_director','country_operations_director')
 OR NOT public.is_site_in_my_authorized_scope(p_site::text,(SELECT country FROM public.sites WHERE id=p_site)) THEN
  RAISE EXCEPTION 'Country operations authority required' USING ERRCODE='42501'; END IF;
 IF p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 OR p_tolerance_m NOT BETWEEN 25 AND 1000 THEN
  RAISE EXCEPTION 'Valid facility coordinates and tolerance are required'; END IF;
 UPDATE public.sites SET custody_latitude=p_latitude,custody_longitude=p_longitude,custody_geofence_tolerance_m=p_tolerance_m WHERE id=p_site;
 RETURN jsonb_build_object('saved',true,'siteId',p_site);
END $$;
REVOKE ALL ON FUNCTION public.configure_site_custody_geofence(uuid,double precision,double precision,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.configure_site_custody_geofence(uuid,double precision,double precision,integer) TO authenticated;

CREATE TABLE IF NOT EXISTS private.transfer_intake_posts (
 job_id uuid PRIMARY KEY REFERENCES public.wms_jobs(id), site_id uuid NOT NULL REFERENCES public.sites(id),
 country_code text NOT NULL, employee_id uuid NOT NULL REFERENCES public.employees(id),
 posted_at timestamptz NOT NULL DEFAULT transaction_timestamp(), items jsonb NOT NULL DEFAULT '[]',
 confirmation jsonb NOT NULL DEFAULT '{}'
);
ALTER TABLE private.transfer_intake_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.transfer_intake_posts FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.accept_verified_transfer(p_job uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; job public.wms_jobs%ROWTYPE;
 check_row public.transfer_receipt_verifications%ROWTYPE; prior private.transfer_intake_posts%ROWTYPE;
 source public.products%ROWTYPE; dest public.products%ROWTYPE; original jsonb; counted jsonb; line jsonb;
 manifest jsonb; received_lines jsonb:='[]'; idx integer:=0; qty numeric; stamp timestamptz:=clock_timestamp();
 result jsonb; batch text; expiry date; role_name text; posted jsonb:='[]';
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 SELECT * INTO job FROM public.wms_jobs WHERE id=p_job AND type='TRANSFER' FOR UPDATE;
 role_name:=public.normalize_role(actor.role);
 IF actor.id IS NULL OR job.id IS NULL OR job.dest_site_id IS NULL
 OR NOT public.is_site_in_my_authorized_scope(job.dest_site_id::text,job.country_code)
 OR role_name NOT IN('store_manager','group_ceo') THEN
  RAISE EXCEPTION 'Authenticated Store Manager authority required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sites d JOIN public.sites s ON s.id=coalesce(job.source_site_id,job.site_id)
  WHERE d.id=job.dest_site_id AND d.country=job.country_code AND s.country=d.country) THEN
  RAISE EXCEPTION 'Transfer route must remain within its country' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM private.transfer_intake_posts WHERE job_id=job.id;
 IF prior.job_id IS NOT NULL THEN RETURN prior.confirmation; END IF;
 IF job.transfer_status NOT IN('Delivered','Partially Delivered') OR job.status IN('Cancelled','Deleted') THEN
  RAISE EXCEPTION 'Recorded arrival required; completed legacy receipts require reconciliation'; END IF;
 SELECT * INTO check_row FROM public.transfer_receipt_verifications WHERE job_id=job.id FOR UPDATE;
 IF check_row.status IS DISTINCT FROM 'verified' OR coalesce(check_row.second_counter_id,check_row.first_counter_id) IS DISTINCT FROM actor.id
 OR check_row.site_id IS DISTINCT FROM job.dest_site_id OR check_row.country_code IS DISTINCT FROM job.country_code THEN
  RAISE EXCEPTION 'Accept the saved count as its authenticated receiving custodian' USING ERRCODE='42501'; END IF;
 SELECT items INTO manifest FROM private.transfer_receipt_manifests WHERE job_id=job.id;
 IF jsonb_typeof(manifest) IS DISTINCT FROM 'array' OR jsonb_array_length(manifest)=0
 OR jsonb_array_length(manifest) IS DISTINCT FROM jsonb_array_length(check_row.final_counts) THEN
  RAISE EXCEPTION 'Complete saved arrival and physical count required'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('transfer-intake:'||job.dest_site_id::text||':'||job.country_code,0));
 INSERT INTO private.transfer_intake_posts(job_id,site_id,country_code,employee_id) VALUES(job.id,job.dest_site_id,job.country_code,actor.id);
 PERFORM set_config('siifmart.transfer_intake_job',job.id::text,true);
 FOR original IN SELECT value FROM jsonb_array_elements(manifest) LOOP
  counted:=check_row.final_counts->idx;
  IF coalesce(job.line_items->idx->>'productId',job.line_items->idx->>'product_id',job.line_items->idx->>'id','')
   IS DISTINCT FROM coalesce(original->>'productId',original->>'product_id',original->>'id','')
   OR job.line_items->idx->>'sku' IS DISTINCT FROM original->>'sku' THEN
   RAISE EXCEPTION 'Transfer identity changed after recorded arrival'; END IF;
  IF coalesce(counted->>'productId','') IS DISTINCT FROM coalesce(original->>'productId',original->>'product_id',original->>'id','') THEN
   RAISE EXCEPTION 'Saved count identity does not match arrival'; END IF;
  qty:=(counted->>'receivedQty')::numeric;
  IF qty IS NULL OR qty::text IN('NaN','Infinity','-Infinity') OR qty<0 OR qty>100000000
  OR coalesce(counted->>'condition','Good') NOT IN('Good','Damaged','Short') THEN RAISE EXCEPTION 'Invalid saved physical count'; END IF;
  line:=coalesce(job.line_items->idx,'{}')||jsonb_build_object('receivedQty',qty,'received_qty',qty,
   'condition',coalesce(counted->>'condition','Good'),'status',CASE WHEN check_row.has_discrepancy THEN 'Discrepancy' ELSE 'Completed' END);
  received_lines:=received_lines||jsonb_build_array(line);
  IF qty>0 AND coalesce(counted->>'condition','Good')<>'Damaged' THEN
   SELECT p.* INTO source FROM public.products p WHERE p.id=coalesce(original->>'productId',original->>'product_id',original->>'id')::uuid
    AND p.site_id=coalesce(job.source_site_id,job.site_id) AND p.sku=original->>'sku' FOR SHARE;
   IF source.id IS NULL THEN RAISE EXCEPTION 'Trusted source product is missing'; END IF;
   batch:=coalesce(nullif(original->>'batchNumber',''),source.batch_number);
   expiry:=coalesce(nullif(original->>'expiryDate','')::date,source.expiry_date);
   IF expiry<current_date THEN RAISE EXCEPTION 'Expired arrivals require a supervised hold before stock intake'; END IF;
   SELECT p.* INTO dest FROM public.products p WHERE p.site_id=job.dest_site_id AND p.sku=source.sku
    AND p.batch_number IS NOT DISTINCT FROM batch AND p.expiry_date IS NOT DISTINCT FROM expiry
    AND p.status<>'archived' ORDER BY p.id LIMIT 1 FOR UPDATE;
   IF dest.id IS NULL THEN
    INSERT INTO public.products(site_id,name,sku,category,price,cost_price,stock,status,location,barcode,barcodes,brand,size,unit,
     image,description,custom_attributes,min_stock,max_stock,pack_quantity,product_id,master_id,approval_status,batch_number,expiry_date,created_by)
    VALUES(job.dest_site_id,source.name,source.sku,source.category,source.price,source.cost_price,0,'active','Receiving Dock',source.barcode,
     source.barcodes,source.brand,source.size,source.unit,source.image,source.description,source.custom_attributes,source.min_stock,
     source.max_stock,source.pack_quantity,source.product_id,source.master_id,source.approval_status,batch,expiry,actor.name) RETURNING * INTO dest;
   END IF;
   posted:=posted||jsonb_build_array(jsonb_build_object('productId',dest.id,'quantity',qty));
   UPDATE private.transfer_intake_posts SET items=posted WHERE job_id=job.id;
   UPDATE public.products SET stock=coalesce(stock,0)+qty,status='active',pos_received_at=stamp,pos_received_by=actor.name WHERE id=dest.id;
   INSERT INTO public.stock_movements(site_id,product_id,product_name,type,quantity,movement_date,performed_by,reason,batch_number)
   VALUES(job.dest_site_id,dest.id,dest.name,'IN',qty,stamp,actor.name,
    'Transfer receipt '||coalesce(job.job_number,job.id::text)||' line '||(idx+1),batch);
  END IF;
  idx:=idx+1;
 END LOOP;
 UPDATE public.wms_jobs SET transfer_status='Received',status='Completed',received_at=stamp,received_by=actor.name,
  line_items=received_lines,has_discrepancy=coalesce(check_row.has_discrepancy,false),
  discrepancy_details=CASE WHEN check_row.has_discrepancy THEN 'Saved physical receipt variance' ELSE NULL END WHERE id=job.id;
 result:=jsonb_build_object('saved',true,'jobId',job.id,'siteId',job.dest_site_id,'countryCode',job.country_code,
  'receivedAt',stamp,'hasDiscrepancy',coalesce(check_row.has_discrepancy,false));
 UPDATE private.transfer_intake_posts SET confirmation=result WHERE job_id=job.id;
 INSERT INTO public.system_logs(action,module,user_name,employee_id,site_id,country_code,entity_type,entity_id,details)
 VALUES('VERIFIED_TRANSFER_INTAKE','Fulfillment',actor.name,actor.id::text,job.dest_site_id::text,job.country_code,'wms_job',job.id::text,result::text);
 PERFORM set_config('siifmart.transfer_intake_job','',true);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION private.accept_verified_transfer(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.accept_transfer_with_custody(p_job uuid,p_evidence uuid,p_pin text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE pin_row private.custody_acceptance_pins%ROWTYPE; result jsonb;
BEGIN
 IF private.current_custody_session() IS NULL THEN RAISE EXCEPTION 'An active authenticated session is required' USING ERRCODE='42501'; END IF;
 SELECT * INTO pin_row FROM private.custody_acceptance_pins WHERE employee_id=auth.uid();
 IF pin_row.employee_id IS NULL OR pin_row.updated_session_id<>private.current_custody_session()
 OR p_pin !~ '^[0-9]{4}$' OR extensions.crypt(p_pin,pin_row.pin_hash)<>pin_row.pin_hash THEN
  RAISE EXCEPTION 'Acceptance PIN was not verified' USING ERRCODE='42501'; END IF;
 PERFORM private.consume_custody_evidence('store_transfer',p_job,p_evidence);
 result:=private.accept_verified_transfer(p_job);
 RETURN result||jsonb_build_object('custodyEvidenceId',p_evidence,'acceptanceSessionId',private.current_custody_session());
END $$;
REVOKE ALL ON FUNCTION public.accept_transfer_with_custody(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.accept_transfer_with_custody(uuid,uuid,text) TO authenticated;

