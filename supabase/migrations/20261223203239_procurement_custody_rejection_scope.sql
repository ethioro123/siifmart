-- Restrict custody rejection holds to the referenced PO and country, and reject incomplete capture inputs.
CREATE OR REPLACE FUNCTION public.complete_custody_capture(p_challenge uuid, p_object_path text, p_latitude double precision, p_longitude double precision, p_accuracy_m integer, p_outcome text, p_rejection_reason text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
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
  AND lower(coalesce(status,'active'))='active';
 IF s.id IS NULL OR s.custody_latitude IS NULL OR s.custody_longitude IS NULL
  OR public.is_site_in_my_authorized_scope(c.site_id::text,c.country_code) IS NOT TRUE
  OR NOT EXISTS(SELECT 1 FROM public.employees e WHERE e.id=auth.uid() AND lower(e.status)='active') THEN
  RAISE EXCEPTION 'An active scoped receiving facility is required' USING ERRCODE='42501';
 END IF;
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

CREATE OR REPLACE FUNCTION public.configure_site_custody_geofence(p_site uuid, p_latitude double precision, p_longitude double precision, p_tolerance_m integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor public.employees%ROWTYPE; facility public.sites%ROWTYPE;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 SELECT * INTO facility FROM public.sites WHERE id=p_site FOR UPDATE;
 IF facility.id IS NULL OR facility.type NOT IN ('Store','Warehouse','Distribution Center')
 OR lower(coalesce(facility.status,'active'))<>'active' OR actor.id IS NULL OR public.normalize_role(actor.role) NOT IN('group_ceo','country_managing_director','country_operations_director')
 OR public.is_site_in_my_authorized_scope(p_site::text,facility.country) IS NOT TRUE THEN
  RAISE EXCEPTION 'Country operations authority required' USING ERRCODE='42501'; END IF;
 IF p_latitude IS NULL OR p_longitude IS NULL OR p_tolerance_m IS NULL OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 OR p_tolerance_m NOT BETWEEN 25 AND 1000 THEN
  RAISE EXCEPTION 'Valid facility coordinates and tolerance are required'; END IF;
 PERFORM set_config('siifmart.custody_geofence_site',p_site::text,true);
 UPDATE public.sites SET custody_latitude=p_latitude,custody_longitude=p_longitude,custody_geofence_tolerance_m=p_tolerance_m WHERE id=p_site;
 PERFORM set_config('siifmart.custody_geofence_site','',true);
 INSERT INTO public.system_logs(action,module,user_name,employee_id,site_id,country_code,entity_type,entity_id,details)
 VALUES('CUSTODY_GEOFENCE_CONFIGURED','Settings',actor.name,actor.id,p_site,facility.country,'site',p_site::text,
   jsonb_build_object('previouslyConfigured',facility.custody_latitude IS NOT NULL AND facility.custody_longitude IS NOT NULL,'toleranceM',p_tolerance_m)::text);
 RETURN jsonb_build_object('saved',true,'siteId',p_site);
END $function$;

CREATE FUNCTION private.guard_custody_geofence_configuration() RETURNS trigger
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
  OR NOT EXISTS (SELECT 1 FROM public.employees e WHERE e.id=auth.uid() AND lower(e.status)='active'
    AND public.normalize_role(e.role) IN ('group_ceo','country_managing_director','country_operations_director'))
  OR public.is_site_in_my_authorized_scope(NEW.id::text,NEW.country) IS NOT TRUE THEN
  RAISE EXCEPTION 'Use the authorized facility receiving-coordinate configuration' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_custody_geofence_configuration() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_guard_custody_geofence_configuration
 BEFORE INSERT OR UPDATE OF custody_latitude,custody_longitude,custody_geofence_tolerance_m ON public.sites
 FOR EACH ROW EXECUTE FUNCTION private.guard_custody_geofence_configuration();
