-- Suppliers may deliver approved purchase orders directly to active stores.
-- Warehouse/DC receipts retain the independent PUTAWAY stage. Store receipts
-- post good units directly to the destination store because stores have no WMS bins.

CREATE OR REPLACE FUNCTION public.check_po_destination_is_warehouse_or_dc()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_site_type text;
    v_site_name text;
    v_site_status text;
BEGIN
    IF NEW.site_id IS NOT NULL THEN
        SELECT type, name, status
          INTO v_site_type, v_site_name, v_site_status
          FROM public.sites
         WHERE id = NEW.site_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Procurement destination does not exist.' USING ERRCODE = '23503';
        END IF;
        IF v_site_type NOT IN ('Store', 'Warehouse', 'Distribution Center')
           OR lower(coalesce(v_site_status, 'active')) <> 'active' THEN
            RAISE EXCEPTION 'Procurement policy violation: Purchase orders can only be routed to an active Store, Warehouse or Distribution Center. Selected site "%" (%) is not an authorized receiving facility.',
                COALESCE(v_site_name, NEW.site_id::text), v_site_type;
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_purchase_requisition_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor public.employees%ROWTYPE;
    v_home public.sites%ROWTYPE;
    v_destination public.sites%ROWTYPE;
BEGIN
    SELECT * INTO v_actor FROM public.employees
     WHERE id = (SELECT auth.uid()) AND COALESCE(lower(status), 'active') = 'active';
    SELECT * INTO v_home FROM public.sites WHERE id = v_actor.site_id;
    SELECT * INTO v_destination FROM public.sites WHERE id = NEW.destination_site_id;
    IF v_actor.id IS NULL OR v_actor.site_id IS DISTINCT FROM NEW.requester_site_id
       OR upper(v_home.country) IS DISTINCT FROM upper(v_destination.country)
       OR v_destination.type NOT IN ('Store', 'Warehouse', 'Distribution Center')
       OR lower(coalesce(v_destination.status, 'active')) <> 'active'
       OR (v_actor.region_code IS NOT NULL AND v_destination.region_code IS NOT NULL
           AND v_actor.region_code IS DISTINCT FROM v_destination.region_code) THEN
        RAISE EXCEPTION 'Purchase request destination is outside your authorized country or region' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(NEW.items) <> 'array' OR jsonb_array_length(NEW.items) = 0
       OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(NEW.items) item
            WHERE length(btrim(coalesce(item->>'product_name', ''))) = 0
               OR coalesce(item->>'quantity', '') !~ '^[1-9][0-9]*$'
               OR (item ? 'unit_cost' AND coalesce(item->>'unit_cost', '') <> ''
                   AND coalesce(item->>'unit_cost', '') !~ '^[0-9]+(\.[0-9]{1,2})?$')
       ) THEN
        RAISE EXCEPTION 'Purchase request items are invalid' USING ERRCODE = '22023';
    END IF;
    NEW.requester_employee_id := v_actor.id;
    NEW.requester_name := v_actor.name;
    NEW.country_code := upper(v_destination.country);
    NEW.region_code := v_destination.region_code;
    NEW.currency := CASE upper(v_destination.country) WHEN 'KE' THEN 'KES' ELSE 'ETB' END;
    NEW.estimated_total := (
      SELECT COALESCE(sum((item->>'quantity')::numeric * COALESCE(NULLIF(item->>'unit_cost', '')::numeric, 0)), 0)
        FROM jsonb_array_elements(NEW.items) item
    );
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.save_receiving_split(
    p_request uuid,
    p_po uuid,
    p_item uuid,
    p_jobs jsonb,
    p_previous numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
 actor public.employees%ROWTYPE; po public.purchase_orders%ROWTYPE; item public.po_items%ROWTYPE;
 destination public.sites%ROWTYPE; saved private.fulfillment_receipts%ROWTYPE;
 draft jsonb; line jsonb; product public.products%ROWTYPE;
 quantity numeric; total numeric:=0; stocked numeric:=0; expected numeric; tolerance numeric:=0;
 ids uuid[]:='{}'; job uuid; fingerprint text:=md5(p_jobs::text); direct_store boolean:=false;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 SELECT * INTO po FROM public.purchase_orders WHERE id=p_po FOR UPDATE;
 IF po.id IS NOT NULL THEN
  SELECT * INTO destination FROM public.sites WHERE id=po.site_id;
  direct_store:=destination.type='Store';
 END IF;
 IF actor.id IS NULL OR po.id IS NULL OR destination.id IS NULL
 OR destination.type NOT IN('Store','Warehouse','Distribution Center') OR lower(coalesce(destination.status,'active'))<>'active'
 OR NOT public.is_site_in_my_authorized_scope(po.site_id::text,po.country_code)
 OR (actor.role<>'group_ceo' AND (actor.site_id IS DISTINCT FROM po.site_id OR public.get_my_country_code_strict() IS DISTINCT FROM po.country_code))
 OR actor.role NOT IN('group_ceo','warehouse_manager','store_manager','country_operations_director','country_managing_director','picker','packer','receiver','inventory_specialist','forklift_operator','stock_clerk','driver','receiving_operator','putaway_operator','inbound_qc_inspector','returns_operator','returns_clerk') THEN
  RAISE EXCEPTION 'Receiving requires an authorized employee at the PO facility' USING ERRCODE='42501';
 END IF;
 SELECT * INTO saved FROM private.fulfillment_receipts WHERE id=p_request;
 IF saved.id IS NOT NULL THEN
  IF saved.po_id<>p_po OR saved.item_id<>p_item OR saved.employee_id<>actor.id OR saved.fingerprint<>fingerprint THEN RAISE EXCEPTION 'Receipt retry does not match its original input'; END IF;
  RETURN jsonb_build_object('jobIds',saved.job_ids,'saved',true,'directStore',direct_store);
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
  IF product.id IS NULL OR product.sku IS DISTINCT FROM line->>'sku' OR coalesce(line->>'condition','Good') NOT IN('Good','Damaged','Expired','Rejected') THEN RAISE EXCEPTION 'Receipt product or condition is invalid'; END IF;
  total:=total+quantity;
 END LOOP;
 IF expected IS NULL OR expected<=0 OR coalesce(item.received_qty,0)+total>expected*(1+tolerance/100) THEN RAISE EXCEPTION 'Physical receipt exceeds the permitted remaining intake. Receiving review required'; END IF;
 FOR draft IN SELECT value FROM jsonb_array_elements(p_jobs) LOOP
  line:=draft->'lineItems'->0; quantity:=(line->>'expectedQty')::numeric;
  IF direct_store THEN
   IF coalesce(line->>'condition','Good')='Good' THEN
    UPDATE public.products
       SET stock=coalesce(stock,0)+quantity,
           location=CASE WHEN nullif(location,'') IS NULL OR location IN('On Order','Receiving Dock') THEN 'Store Backroom' ELSE location END
     WHERE id=(line->>'productId')::uuid AND site_id=po.site_id
     RETURNING * INTO product;
    IF product.id IS NULL THEN RAISE EXCEPTION 'Store receipt product could not be stocked'; END IF;
    INSERT INTO public.stock_movements(site_id,product_id,product_name,type,quantity,movement_date,performed_by,reason)
    VALUES(po.site_id,product.id,product.name,'IN',quantity,clock_timestamp(),actor.name,
      'Direct store receipt '||coalesce(po.po_number,po.id::text)||' receipt '||p_request::text);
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
 INSERT INTO private.fulfillment_receipts(id,po_id,item_id,employee_id,fingerprint,job_ids) VALUES(p_request,po.id,item.id,actor.id,fingerprint,ids);
 INSERT INTO public.system_logs(action,module,user_name,employee_id,site_id,country_code,entity_type,entity_id,details)
 VALUES(CASE WHEN direct_store THEN 'DIRECT_STORE_RECEIPT_CONFIRMED' ELSE 'PO_SPLIT_RECEIVE_CONFIRMED' END,
  'Fulfillment',actor.name,actor.id,po.site_id,po.country_code,'purchase_order',po.id::text,
  jsonb_build_object('receiptId',p_request,'itemId',item.id,'jobs',ids,'physicalQty',total,'stockedQty',stocked,'directStore',direct_store));
 RETURN jsonb_build_object('saved',true,'jobIds',ids,'directStore',direct_store,'stockedQty',stocked);
END;
$function$;
