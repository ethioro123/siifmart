-- RMP-BUY-038: keep direct-store and warehouse receipts behind the same custody boundary.
ALTER TABLE private.fulfillment_receipts
 ADD COLUMN evidence_id uuid UNIQUE REFERENCES public.custody_evidence(id),
 ADD COLUMN accepted_qty numeric CHECK (accepted_qty >= 0),
 ADD COLUMN inspection_lines jsonb;

CREATE OR REPLACE FUNCTION public.begin_custody_capture(p_stage text, p_reference uuid)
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
 IF NOT EXISTS(SELECT 1 FROM public.sites s WHERE s.id=target_site AND s.country=target_country
   AND s.custody_latitude IS NOT NULL AND s.custody_longitude IS NOT NULL) THEN
  RAISE EXCEPTION 'Facility custody coordinates must be configured before capture'; END IF;
 path:=upper(target_country)||'/'||target_site::text||'/'||p_stage||'/'||p_reference::text||'/'||challenge_id::text||'.webp';
 INSERT INTO private.custody_capture_challenges(id,stage,reference_id,site_id,country_code,employee_id,session_id,object_path)
 VALUES(challenge_id,p_stage,p_reference,target_site,upper(target_country),actor.id,session_value,path);
 RETURN jsonb_build_object('challengeId',challenge_id,'objectPath',path,'expiresAt',clock_timestamp()+interval '5 minutes','serverTime',clock_timestamp());
END $function$;

CREATE OR REPLACE FUNCTION private.save_receiving_split(p_request uuid, p_po uuid, p_item uuid, p_jobs jsonb, p_previous numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 actor public.employees%ROWTYPE; po public.purchase_orders%ROWTYPE; item public.po_items%ROWTYPE;
 destination public.sites%ROWTYPE; saved private.fulfillment_receipts%ROWTYPE;
 draft jsonb; line jsonb; product public.products%ROWTYPE;
 quantity numeric; total numeric:=0; stocked numeric:=0; accepted numeric:=0; expected numeric; tolerance numeric:=0;
 ids uuid[]:='{}'; job uuid; fingerprint text:=md5(p_jobs::text); direct_store boolean:=false;
 inspection jsonb:='[]'; expiry date;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 SELECT * INTO po FROM public.purchase_orders WHERE id=p_po FOR UPDATE;
 IF po.id IS NOT NULL THEN
  SELECT * INTO destination FROM public.sites WHERE id=po.site_id;
  direct_store:=destination.type='Store';
 END IF;
 IF actor.id IS NULL OR po.id IS NULL OR destination.id IS NULL
 OR destination.country IS DISTINCT FROM po.country_code
 OR destination.type NOT IN('Store','Warehouse','Distribution Center') OR lower(coalesce(destination.status,'active'))<>'active'
 OR NOT public.is_site_in_my_authorized_scope(po.site_id::text,po.country_code)
 OR (actor.role<>'group_ceo' AND (actor.site_id IS DISTINCT FROM po.site_id OR public.get_my_country_code_strict() IS DISTINCT FROM po.country_code))
 OR actor.role NOT IN('group_ceo','warehouse_manager','store_manager','country_operations_director','country_managing_director','picker','packer','receiver','inventory_specialist','forklift_operator','stock_clerk','driver','receiving_operator','putaway_operator','inbound_qc_inspector','returns_operator','returns_clerk') THEN
  RAISE EXCEPTION 'Receiving requires an authorized employee at the PO facility' USING ERRCODE='42501';
 END IF;
 SELECT * INTO saved FROM private.fulfillment_receipts WHERE id=p_request;
 IF saved.id IS NOT NULL THEN
  IF saved.po_id<>p_po OR saved.item_id<>p_item OR saved.employee_id<>actor.id OR saved.fingerprint<>fingerprint THEN RAISE EXCEPTION 'Receipt retry does not match its original input'; END IF;
  RETURN jsonb_build_object('jobIds',saved.job_ids,'saved',true,'directStore',direct_store,'stockedQty',CASE WHEN direct_store THEN saved.accepted_qty ELSE 0 END);
 END IF;
 IF p_request IS NULL OR po.status NOT IN('Approved','Ordered','Partially Received') OR jsonb_typeof(p_jobs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_jobs) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Open PO and valid receipt splits required'; END IF;
 SELECT * INTO item FROM public.po_items WHERE id=p_item AND po_id=po.id FOR UPDATE;
 IF item.id IS NULL OR p_previous IS NULL OR coalesce(item.received_qty,0)<>p_previous THEN RAISE EXCEPTION 'Receipt counts changed. Refresh the manifest before confirming' USING ERRCODE='40001'; END IF;
 expected:=private.po_expected_sellable_units(item);
 SELECT least(100,greatest(0,coalesce((country_configs->po.country_code->>'overReceiveTolerancePct')::numeric,0))) INTO tolerance FROM public.system_config LIMIT 1;
 tolerance:=coalesce(tolerance,0);
 FOR draft IN SELECT value FROM jsonb_array_elements(p_jobs) LOOP
  IF jsonb_typeof(draft->'lineItems') IS DISTINCT FROM 'array' OR jsonb_array_length(draft->'lineItems') IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'One physical split per receipt line required'; END IF;
  line:=draft->'lineItems'->0; quantity:=(line->>'expectedQty')::numeric;
  IF quantity IS NULL OR quantity::text IN('NaN','Infinity','-Infinity') OR quantity<=0 THEN RAISE EXCEPTION 'Positive physical counts required'; END IF;
  SELECT * INTO product FROM public.products WHERE id=(line->>'productId')::uuid AND site_id=po.site_id;
  IF product.id IS NULL OR product.sku IS DISTINCT FROM line->>'sku' OR coalesce(line->>'condition','Good') NOT IN('Good','Damaged','Expired','Rejected','Missing Parts') THEN RAISE EXCEPTION 'Receipt product or condition is invalid'; END IF;
  expiry:=coalesce(nullif(line->>'expiryDate','')::date,product.expiry_date);
  IF coalesce(line->>'condition','Good')='Good' THEN
   IF expiry<current_date
      OR lower(product.status) IN ('quarantined','damaged','expired') THEN
    RAISE EXCEPTION 'Expired or unavailable goods cannot be accepted';
   END IF;
   accepted:=accepted+quantity;
  END IF;
  inspection:=inspection||jsonb_build_array(jsonb_build_object(
   'productId',product.id,'sku',product.sku,'quantity',quantity,'condition',coalesce(line->>'condition','Good'),
   'expiryDate',expiry,'batchNumber',nullif(line->>'batchNumber','')
  ));
  total:=total+quantity;
 END LOOP;
 IF expected IS NULL OR expected<=0 OR coalesce(item.received_qty,0)+total>expected*(1+tolerance/100) THEN RAISE EXCEPTION 'Physical receipt exceeds the permitted remaining intake. Receiving review required'; END IF;
 FOR draft IN SELECT value FROM jsonb_array_elements(p_jobs) LOOP
  line:=draft->'lineItems'->0; quantity:=(line->>'expectedQty')::numeric;
  IF direct_store THEN
   IF coalesce(line->>'condition','Good')='Good' THEN
    UPDATE public.products
       SET stock=coalesce(stock,0)+quantity,
           expiry_date=CASE WHEN coalesce(stock,0)=0 THEN coalesce(nullif(line->>'expiryDate','')::date,expiry_date)
            ELSE least(expiry_date,nullif(line->>'expiryDate','')::date) END,
           location=CASE WHEN nullif(location,'') IS NULL OR location IN('On Order','Receiving Dock') THEN 'Store Backroom' ELSE location END
     WHERE id=(line->>'productId')::uuid AND site_id=po.site_id
     RETURNING * INTO product;
    IF product.id IS NULL THEN RAISE EXCEPTION 'Store receipt product could not be stocked'; END IF;
    INSERT INTO public.stock_movements(site_id,product_id,product_name,type,quantity,movement_date,performed_by,reason,batch_number)
    VALUES(po.site_id,product.id,product.name,'IN',quantity,clock_timestamp(),actor.name,
      'Direct store receipt '||coalesce(po.po_number,po.id::text)||' receipt '||p_request::text,nullif(line->>'batchNumber',''));
    stocked:=stocked+quantity;
   END IF;
  ELSE
   line:=line||jsonb_build_object('pickedQty',0,'status','Pending','poItemId',item.id);
   INSERT INTO public.wms_jobs(site_id,country_code,type,status,priority,items_count,order_ref,location,line_items)
   VALUES(po.site_id,po.country_code,'PUTAWAY','Pending','Normal',1,po.id::text,'Receiving Dock',jsonb_build_array(line)) RETURNING id INTO job;
   ids:=array_append(ids,job);
  END IF;
 END LOOP;
 UPDATE public.po_items SET received_qty=coalesce(received_qty,0)+total WHERE id=item.id;
 INSERT INTO private.fulfillment_receipts(id,po_id,item_id,employee_id,fingerprint,job_ids,accepted_qty,inspection_lines)
 VALUES(p_request,po.id,item.id,actor.id,fingerprint,ids,accepted,inspection);
 IF accepted < total THEN
  UPDATE public.purchase_orders SET sourcing_release_status='held' WHERE id=po.id;
  UPDATE private.sourcing_lane_decisions SET lane='red',release_status='held' WHERE po_id=po.id;
 END IF;
 INSERT INTO public.system_logs(action,module,user_name,employee_id,site_id,country_code,entity_type,entity_id,details)
 VALUES(CASE WHEN direct_store THEN 'DIRECT_STORE_RECEIPT_CONFIRMED' ELSE 'PO_SPLIT_RECEIVE_CONFIRMED' END,
  'Fulfillment',actor.name,actor.id,po.site_id,po.country_code,'purchase_order',po.id::text,
  jsonb_build_object('receiptId',p_request,'itemId',item.id,'jobs',ids,'physicalQty',total,'stockedQty',stocked,'rejectedQty',total-accepted,'directStore',direct_store));
 RETURN jsonb_build_object('saved',true,'jobIds',ids,'directStore',direct_store,'stockedQty',stocked);
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_receiving_split_with_custody(
 p_request uuid,p_po uuid,p_item uuid,p_jobs jsonb,p_previous numeric,p_evidence uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE saved private.fulfillment_receipts%ROWTYPE; result jsonb;
BEGIN
 -- Lock in PO -> evidence order to serialize same-PO receipts and exact retries.
 PERFORM 1 FROM public.purchase_orders WHERE id=p_po FOR UPDATE;
 SELECT * INTO saved FROM private.fulfillment_receipts WHERE id=p_request;
 IF saved.id IS NOT NULL THEN
  IF saved.evidence_id IS DISTINCT FROM p_evidence OR NOT EXISTS (
   SELECT 1 FROM public.custody_evidence e WHERE e.id=p_evidence AND e.employee_id=auth.uid()
    AND e.session_id=private.current_custody_session() AND e.consumed_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Receipt evidence does not match this session' USING ERRCODE='42501'; END IF;
  RETURN private.save_receiving_split(p_request,p_po,p_item,p_jobs,p_previous);
 END IF;
 PERFORM private.consume_custody_evidence('warehouse_receiving',p_po,p_evidence);
 result:=private.save_receiving_split(p_request,p_po,p_item,p_jobs,p_previous);
 UPDATE private.fulfillment_receipts SET evidence_id=p_evidence WHERE id=p_request;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.save_receiving_split(uuid,uuid,uuid,jsonb,numeric) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION private.save_receiving_split(uuid,uuid,uuid,jsonb,numeric) FROM PUBLIC,anon,authenticated;

-- Restore the bounded PO reader used by the release. Keep store managers on a
-- separate receiving projection so their role does not gain procurement costs.
CREATE OR REPLACE FUNCTION private.can_view_po_expected() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(public.get_my_role() IN (
  'group_ceo','group_coo','group_cfo','group_csco','country_managing_director','country_operations_director',
  'country_finance_director','country_supply_chain_director','country_commercial_director','regional_operations_manager',
  'regional_supply_chain_manager','regional_procurement_manager','regional_finance_manager','warehouse_manager',
  'buyer','demand_planner','replenishment_planner','accountant','auditor'
 ),false);
$$;
REVOKE ALL ON FUNCTION private.can_view_po_expected() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.can_view_po_expected() TO authenticated;
DROP POLICY IF EXISTS blind_po_expected_guard ON public.po_items;
CREATE POLICY blind_po_expected_guard ON public.po_items AS RESTRICTIVE
 FOR SELECT TO authenticated USING (private.can_view_po_expected());

CREATE FUNCTION private.procurement_store_receipt_scope(p_site uuid,p_country text) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.employees e JOIN public.sites s ON s.id=e.site_id
  WHERE e.id=auth.uid() AND lower(e.status)='active' AND public.normalize_role(e.role)='store_manager'
   AND s.id=p_site AND s.country=p_country AND s.type='Store' AND lower(coalesce(s.status,'active'))='active'
 );
$$;
REVOKE ALL ON FUNCTION private.procurement_store_receipt_scope(uuid,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.store_procurement_receiving_headers(p_site uuid,p_country text,p_po uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(header) ORDER BY header.order_date DESC,header.id),'[]')
 FROM (
  SELECT po.id,po.po_number,po.site_id,po.country_code,po.currency,po.supplier_id,po.supplier_name,po.status,
   po.order_date,po.expected_delivery,po.items_count,po.priority
  FROM public.purchase_orders po
  WHERE (p_site IS NULL OR po.site_id=p_site) AND (p_country IS NULL OR po.country_code=p_country)
   AND private.procurement_store_receipt_scope(po.site_id,po.country_code)
   AND ((p_po IS NULL AND po.site_id=p_site AND po.country_code=p_country
     AND po.status IN ('Approved','Ordered','Partially Received'))
    OR (po.id=p_po AND po.status IN ('Approved','Ordered','Partially Received','Received')))
  ORDER BY po.order_date DESC,po.id
  LIMIT 25
 ) header;
$$;
REVOKE ALL ON FUNCTION public.store_procurement_receiving_headers(uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.store_procurement_receiving_headers(uuid,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.purchase_order_items_safe(p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE actor_role text:=public.normalize_role(public.get_my_role()); result jsonb;
BEGIN
 IF NOT private.has_active_operational_employee() OR p_ids IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 25 THEN
  RAISE EXCEPTION 'Bounded authenticated purchase-order scope required' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(jsonb_agg(
  CASE WHEN private.can_view_po_expected() THEN to_jsonb(i)
   ELSE (to_jsonb(i)-ARRAY['quantity','unit_cost','total_cost','retail_price'])
    ||jsonb_build_object('quantity_hidden',true,'receipt_complete',coalesce(i.received_qty,0)>=private.po_expected_sellable_units(i))
  END ORDER BY i.id
 ),'[]') INTO result
 FROM public.po_items i JOIN public.purchase_orders po ON po.id=i.po_id
 WHERE po.id=ANY(p_ids) AND (
  (actor_role='store_manager' AND po.status IN ('Approved','Ordered','Partially Received','Received')
   AND private.procurement_store_receipt_scope(po.site_id,po.country_code))
  OR (actor_role IN (
   'group_ceo','country_managing_director','country_commercial_director','country_supply_chain_director',
   'country_operations_director','country_finance_director','country_compliance_manager','auditor',
   'regional_operations_manager','area_operations_manager','regional_supply_chain_manager',
   'regional_procurement_manager','regional_logistics_manager','regional_finance_manager','buyer',
   'vendor_relations_manager','demand_planner','customs_import_specialist','inbound_qc_inspector',
   'replenishment_planner','warehouse_manager','receiver','inventory_specialist'
  ) AND private.procurement_site_scope(po.site_id::text,po.country_code)
   AND public.is_country_in_my_authorized_scope(po.country_code))
 );
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.purchase_order_items_safe(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.purchase_order_items_safe(uuid[]) TO authenticated;
