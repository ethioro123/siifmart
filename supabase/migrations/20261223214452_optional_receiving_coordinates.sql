-- Keep the original RPC contract for released clients that require a numeric distance.
ALTER TABLE public.custody_evidence ALTER COLUMN distance_m DROP NOT NULL;

CREATE FUNCTION private.can_configure_facility_custody_geofence(p_site uuid, p_country text, p_region text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.employees e
  LEFT JOIN public.sites home ON home.id=e.site_id
  WHERE e.id=auth.uid() AND lower(e.status)='active'
   AND public.is_site_in_my_authorized_scope(p_site::text,p_country) IS TRUE
   AND (
    public.normalize_role(e.role) IN ('group_ceo','country_managing_director','country_operations_director')
    OR (public.normalize_role(e.role)='regional_operations_manager'
        AND upper(home.country)=upper(p_country)
        AND lower(nullif(btrim(coalesce(e.region_code,home.region_code)),''))=lower(nullif(btrim(p_region),'')))
   )
 );
$$;
REVOKE ALL ON FUNCTION private.can_configure_facility_custody_geofence(uuid,text,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.begin_facility_custody_capture(p_stage text, p_reference uuid, p_require_boundary boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor public.employees%ROWTYPE; target_site uuid; target_country text; destination_type text; session_value uuid;
 challenge_id uuid:=gen_random_uuid(); path text; normalized_role text;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 session_value:=private.current_custody_session(); normalized_role:=public.normalize_role(actor.role);
 IF actor.id IS NULL OR session_value IS NULL THEN RAISE EXCEPTION 'An active authenticated session is required' USING ERRCODE='42501'; END IF;
 IF p_stage='warehouse_receiving' THEN
  SELECT po.site_id,po.country_code,s.type INTO target_site,target_country,destination_type
  FROM public.purchase_orders po JOIN public.sites s ON s.id=po.site_id AND s.country=po.country_code
  WHERE po.id=p_reference AND po.status IN ('Approved','Ordered','Partially Received')
    AND lower(coalesce(s.status,'active'))='active';
  IF normalized_role NOT IN('warehouse_manager','receiver','receiving_operator','inbound_qc_inspector','inventory_specialist','group_ceo','country_managing_director')
     AND NOT (normalized_role='store_manager' AND destination_type IS NOT DISTINCT FROM 'Store') THEN
   RAISE EXCEPTION 'Warehouse receiving authority required' USING ERRCODE='42501'; END IF;
  IF normalized_role<>'group_ceo' AND actor.site_id IS DISTINCT FROM target_site THEN
   RAISE EXCEPTION 'Receiving authority at this facility required' USING ERRCODE='42501'; END IF;
 ELSIF p_stage='store_transfer' THEN
  SELECT dest_site_id,country_code INTO target_site,target_country FROM public.wms_jobs
   WHERE id=p_reference AND type='TRANSFER' AND transfer_status IN('Delivered','Partially Delivered');
  IF normalized_role NOT IN('store_manager','group_ceo') THEN RAISE EXCEPTION 'Store Manager authority required' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'Unsupported custody stage'; END IF;
 IF target_site IS NULL OR NOT public.is_site_in_my_authorized_scope(target_site::text,target_country) THEN
  RAISE EXCEPTION 'Custody reference is outside the active facility' USING ERRCODE='42501'; END IF;
 IF p_require_boundary AND NOT EXISTS(SELECT 1 FROM public.sites s WHERE s.id=target_site AND s.country=target_country
   AND s.custody_latitude IS NOT NULL AND s.custody_longitude IS NOT NULL) THEN
  RAISE EXCEPTION 'Facility custody coordinates must be configured before capture'; END IF;
 path:=upper(target_country)||'/'||target_site::text||'/'||p_stage||'/'||p_reference::text||'/'||challenge_id::text||'.webp';
 INSERT INTO private.custody_capture_challenges(id,stage,reference_id,site_id,country_code,employee_id,session_id,object_path)
 VALUES(challenge_id,p_stage,p_reference,target_site,upper(target_country),actor.id,session_value,path);
 RETURN jsonb_build_object('challengeId',challenge_id,'objectPath',path,'expiresAt',clock_timestamp()+interval '5 minutes','serverTime',clock_timestamp());
END $function$;

CREATE FUNCTION private.complete_facility_custody_capture(p_challenge uuid, p_object_path text, p_latitude double precision, p_longitude double precision, p_accuracy_m integer, p_outcome text, p_rejection_reason text, p_notes text, p_require_boundary boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c private.custody_capture_challenges%ROWTYPE; s public.sites%ROWTYPE; distance_value integer; evidence_id uuid;
 rejected_po_id uuid; normalized_reason text:=lower(nullif(trim(p_rejection_reason),''));
BEGIN
 SELECT * INTO c FROM private.custody_capture_challenges WHERE id=p_challenge FOR UPDATE;
 IF c.id IS NULL OR c.employee_id IS DISTINCT FROM auth.uid() OR c.session_id IS DISTINCT FROM private.current_custody_session()
 OR c.completed_at IS NOT NULL OR c.expires_at<=clock_timestamp() OR c.object_path IS DISTINCT FROM p_object_path THEN
  RAISE EXCEPTION 'Capture challenge is invalid or expired' USING ERRCODE='42501'; END IF;
 IF p_accuracy_m IS NULL OR p_latitude IS NULL OR p_longitude IS NULL OR p_accuracy_m NOT BETWEEN 0 AND 250 OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
  RAISE EXCEPTION 'A precise live facility location is required'; END IF;
 IF p_outcome IS NULL OR p_outcome NOT IN('accepted','rejected') OR (p_outcome='accepted' AND normalized_reason IS NOT NULL)
 OR (p_outcome='rejected' AND (normalized_reason IS NULL OR normalized_reason NOT IN('counterfeit','short_weight','near_expiry','seal_broken','other'))) THEN
  RAISE EXCEPTION 'Select a valid inspection outcome'; END IF;
 IF length(coalesce(p_notes,''))>1200 THEN RAISE EXCEPTION 'Inspection notes are too long'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='custody-evidence' AND o.name=p_object_path AND o.owner_id=auth.uid()::text) THEN
  RAISE EXCEPTION 'The live camera image was not uploaded'; END IF;
 SELECT * INTO s FROM public.sites WHERE id=c.site_id AND country=c.country_code
  AND lower(coalesce(status,'active'))='active' FOR SHARE;
 IF s.id IS NULL
  OR public.is_site_in_my_authorized_scope(c.site_id::text,c.country_code) IS NOT TRUE
  OR NOT EXISTS(SELECT 1 FROM public.employees e WHERE e.id=auth.uid() AND lower(e.status)='active') THEN
  RAISE EXCEPTION 'An active scoped receiving facility is required' USING ERRCODE='42501';
 END IF;
 IF s.custody_latitude IS NOT NULL AND s.custody_longitude IS NOT NULL THEN
  distance_value:=round(6371000*acos(least(1,greatest(-1,
    cos(radians(s.custody_latitude))*cos(radians(p_latitude))*cos(radians(p_longitude)-radians(s.custody_longitude))
    +sin(radians(s.custody_latitude))*sin(radians(p_latitude))))));
  IF distance_value>s.custody_geofence_tolerance_m THEN RAISE EXCEPTION 'Capture is outside the configured facility boundary'; END IF;
 ELSIF p_require_boundary OR (s.custody_latitude IS NULL) <> (s.custody_longitude IS NULL) THEN
  RAISE EXCEPTION 'Facility custody coordinates must be configured before capture';
 END IF;
 INSERT INTO public.custody_evidence(challenge_id,stage,reference_id,site_id,country_code,employee_id,session_id,
  object_path,latitude,longitude,accuracy_m,distance_m,outcome,rejection_reason,notes)
 VALUES(c.id,c.stage,c.reference_id,c.site_id,c.country_code,c.employee_id,c.session_id,p_object_path,p_latitude,p_longitude,
  p_accuracy_m,distance_value,p_outcome,normalized_reason,nullif(trim(p_notes),'')) RETURNING id INTO evidence_id;
 UPDATE private.custody_capture_challenges SET completed_at=clock_timestamp() WHERE id=c.id;
 IF p_outcome='rejected' THEN
  IF c.stage='warehouse_receiving' THEN rejected_po_id:=c.reference_id;
  ELSE SELECT po.id INTO rejected_po_id FROM public.wms_jobs j JOIN public.purchase_orders po
    ON (po.id::text=j.order_ref OR po.po_number=j.order_ref)
    AND po.country_code=j.country_code AND po.site_id=coalesce(j.source_site_id,j.site_id)
    WHERE j.id=c.reference_id AND j.country_code=c.country_code AND j.dest_site_id=c.site_id LIMIT 1; END IF;
  IF rejected_po_id IS NOT NULL THEN
   UPDATE public.purchase_orders SET sourcing_release_status='held' WHERE id=rejected_po_id AND country_code=c.country_code;
   UPDATE private.sourcing_lane_decisions SET lane='red',release_status='held' WHERE po_id=rejected_po_id AND country_code=c.country_code;
  END IF;
 END IF;
 RETURN jsonb_build_object('evidenceId',evidence_id,'capturedAt',clock_timestamp(),'distanceM',distance_value,'outcome',p_outcome);
END $function$;

CREATE OR REPLACE FUNCTION public.begin_custody_capture(p_stage text, p_reference uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
 SELECT private.begin_facility_custody_capture(p_stage,p_reference,true);
$$;
CREATE FUNCTION public.begin_optional_location_custody_capture(p_stage text, p_reference uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
 SELECT private.begin_facility_custody_capture(p_stage,p_reference,false);
$$;

CREATE OR REPLACE FUNCTION public.complete_custody_capture(p_challenge uuid, p_object_path text,
 p_latitude double precision, p_longitude double precision, p_accuracy_m integer, p_outcome text,
 p_rejection_reason text DEFAULT NULL, p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
 SELECT private.complete_facility_custody_capture(p_challenge,p_object_path,p_latitude,p_longitude,
  p_accuracy_m,p_outcome,p_rejection_reason,p_notes,true);
$$;
CREATE FUNCTION public.complete_optional_location_custody_capture(p_challenge uuid, p_object_path text,
 p_latitude double precision, p_longitude double precision, p_accuracy_m integer, p_outcome text,
 p_rejection_reason text DEFAULT NULL, p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
 SELECT private.complete_facility_custody_capture(p_challenge,p_object_path,p_latitude,p_longitude,
  p_accuracy_m,p_outcome,p_rejection_reason,p_notes,false);
$$;

REVOKE ALL ON FUNCTION private.begin_facility_custody_capture(text,uuid,boolean),
 private.complete_facility_custody_capture(uuid,text,double precision,double precision,integer,text,text,text,boolean),
 public.begin_optional_location_custody_capture(text,uuid),
 public.complete_optional_location_custody_capture(uuid,text,double precision,double precision,integer,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.begin_facility_custody_capture(text,uuid,boolean),
 private.complete_facility_custody_capture(uuid,text,double precision,double precision,integer,text,text,text,boolean),
 public.begin_optional_location_custody_capture(text,uuid),
 public.complete_optional_location_custody_capture(uuid,text,double precision,double precision,integer,text,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.configure_site_custody_geofence(p_site uuid, p_latitude double precision, p_longitude double precision, p_tolerance_m integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor public.employees%ROWTYPE; facility public.sites%ROWTYPE; new_tolerance integer; configured boolean;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 SELECT * INTO facility FROM public.sites WHERE id=p_site FOR UPDATE;
 IF facility.id IS NULL OR facility.type NOT IN ('Store','Warehouse','Distribution Center')
 OR lower(coalesce(facility.status,'active'))<>'active' OR actor.id IS NULL
 OR NOT private.can_configure_facility_custody_geofence(p_site,facility.country,facility.region_code) THEN
  RAISE EXCEPTION 'Scoped operations authority required' USING ERRCODE='42501'; END IF;
 configured:=p_latitude IS NOT NULL AND p_longitude IS NOT NULL;
 IF (p_latitude IS NULL) <> (p_longitude IS NULL)
 OR (configured AND (p_tolerance_m IS NULL OR p_latitude NOT BETWEEN -90 AND 90
 OR p_longitude NOT BETWEEN -180 AND 180 OR p_tolerance_m NOT BETWEEN 25 AND 1000)) THEN
  RAISE EXCEPTION 'Enter valid coordinates and a radius, or clear both coordinates'; END IF;
 new_tolerance:=CASE WHEN configured THEN p_tolerance_m ELSE facility.custody_geofence_tolerance_m END;
 PERFORM set_config('siifmart.custody_geofence_site',p_site::text,true);
 UPDATE public.sites SET custody_latitude=p_latitude,custody_longitude=p_longitude,custody_geofence_tolerance_m=new_tolerance WHERE id=p_site;
 PERFORM set_config('siifmart.custody_geofence_site','',true);
 INSERT INTO public.system_logs(action,module,user_name,employee_id,site_id,country_code,entity_type,entity_id,details)
 VALUES(CASE WHEN configured THEN 'CUSTODY_GEOFENCE_CONFIGURED' ELSE 'CUSTODY_GEOFENCE_CLEARED' END,'Settings',actor.name,actor.id,p_site,facility.country,'site',p_site::text,
   jsonb_build_object('previouslyConfigured',facility.custody_latitude IS NOT NULL AND facility.custody_longitude IS NOT NULL,'configured',configured,'toleranceM',new_tolerance)::text);
 RETURN jsonb_build_object('saved',true,'siteId',p_site);
END $function$;

CREATE OR REPLACE FUNCTION private.guard_custody_geofence_configuration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.role()='service_role' OR auth.role() IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.custody_latitude IS NULL AND NEW.custody_longitude IS NULL
     AND NEW.custody_geofence_tolerance_m=150 THEN RETURN NEW; END IF;
 ELSIF (NEW.custody_latitude,NEW.custody_longitude,NEW.custody_geofence_tolerance_m)
     IS NOT DISTINCT FROM (OLD.custody_latitude,OLD.custody_longitude,OLD.custody_geofence_tolerance_m) THEN
  RETURN NEW;
 END IF;
 IF current_setting('siifmart.custody_geofence_site',true) IS DISTINCT FROM NEW.id::text
  OR NOT private.can_configure_facility_custody_geofence(NEW.id,NEW.country,NEW.region_code) THEN
  RAISE EXCEPTION 'Use the authorized facility receiving-coordinate configuration' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
