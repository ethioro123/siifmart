-- RMP-BUY-038: use scoped, accepted procurement receipts for Finance release.
CREATE UNIQUE INDEX uq_vendor_invoice_supplier_reference
 ON public.vendor_invoices (country_code, lower(btrim(vendor_id)), lower(btrim(invoice_number)));
CREATE INDEX idx_vendor_invoices_po_match ON public.vendor_invoices (po_id, status);
CREATE INDEX idx_fulfillment_receipts_item_match ON private.fulfillment_receipts (item_id, po_id);

CREATE FUNCTION private.procurement_accepted_units(p_po uuid,p_item uuid) RETURNS numeric
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(sum(CASE WHEN s.type='Store' THEN r.accepted_qty ELSE placed.qty END),0)
 FROM private.fulfillment_receipts r
 JOIN public.purchase_orders po ON po.id=r.po_id
 JOIN public.sites s ON s.id=po.site_id AND s.country=po.country_code
 JOIN public.custody_evidence e ON e.id=r.evidence_id AND e.stage='warehouse_receiving'
  AND e.reference_id=po.id AND e.site_id=po.site_id AND e.country_code=po.country_code
  AND e.outcome='accepted' AND e.consumed_at IS NOT NULL
 LEFT JOIN LATERAL (
  SELECT sum(m.quantity) AS qty
  FROM public.wms_jobs j
  CROSS JOIN LATERAL jsonb_array_elements(j.line_items) WITH ORDINALITY AS l(line, position)
  JOIN public.stock_movements m ON m.site_id=po.site_id AND m.type='IN'
   AND m.reason IN (
    'Putaway job '||j.id::text||' line '||(l.position-1)||' to '||(l.line->>'location'),
    'Putaway job '||coalesce(nullif(j.job_number,''),upper(substr(replace(j.id::text,'-',''),1,6)))
     ||' line '||l.position||' to '||(l.line->>'location')
   )
  JOIN public.products p ON p.id=m.product_id AND p.site_id=po.site_id AND p.sku=l.line->>'sku'
  WHERE s.type IN ('Warehouse','Distribution Center')
   AND j.id=ANY(r.job_ids) AND j.site_id=po.site_id AND j.country_code=po.country_code
   AND j.type='PUTAWAY' AND j.status='Completed' AND j.order_ref IN (po.id::text,po.po_number)
   AND l.line->>'poItemId'=r.item_id::text AND l.line->>'condition'='Good'
   AND l.line->>'status' IN ('Picked','Completed','Short')
 ) placed ON true
 WHERE r.po_id=p_po AND r.item_id=p_item
  AND EXISTS (
   SELECT 1 FROM public.wms_jobs receive
   WHERE receive.type='RECEIVE' AND receive.status='Completed'
    AND receive.site_id=po.site_id AND receive.country_code=po.country_code
    AND receive.order_ref IN (po.id::text,po.po_number)
  );
$$;
REVOKE ALL ON FUNCTION private.procurement_accepted_units(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.invoice_match(p_invoice uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 inv public.vendor_invoices%ROWTYPE; po public.purchase_orders%ROWTYPE; line record;
 item public.po_items%ROWTYPE; matches integer; used numeric; accepted numeric;
 result text:='Matched'; has_lines boolean:=false;
BEGIN
 SELECT * INTO inv FROM public.vendor_invoices WHERE id=p_invoice;
 SELECT * INTO po FROM public.purchase_orders WHERE id=inv.po_id FOR NO KEY UPDATE;
 IF po.id IS NULL OR po.site_id::text IS DISTINCT FROM inv.site_id
   OR po.country_code IS DISTINCT FROM inv.country_code OR po.currency IS DISTINCT FROM inv.currency
   OR po.supplier_id IS NULL OR po.supplier_id::text IS DISTINCT FROM inv.vendor_id
   OR po.status NOT IN ('Received','Partially Received')
   OR po.sourcing_release_status IN ('held','pending') THEN RETURN 'Pending_Match'; END IF;

 FOR line IN SELECT sku,sum(invoiced_quantity) AS qty,max(invoiced_unit_price) AS price
  FROM public.invoice_items WHERE invoice_id=inv.id GROUP BY sku
 LOOP
  has_lines:=true;
  SELECT count(*) INTO matches FROM public.po_items WHERE po_id=po.id AND sku=line.sku;
  IF matches<>1 THEN RETURN 'Pending_Match'; END IF;
  SELECT * INTO item FROM public.po_items WHERE po_id=po.id AND sku=line.sku;
  accepted:=private.procurement_accepted_units(po.id,item.id)/private.po_sellable_units_per_order_unit(item);
  SELECT coalesce(sum(i.invoiced_quantity),0) INTO used
   FROM public.invoice_items i JOIN public.vendor_invoices v ON v.id=i.invoice_id
   WHERE v.po_id=po.id AND v.id<>inv.id AND v.status IN ('Approved','Partially_Paid','Paid') AND i.sku=line.sku;
  IF line.qty+used>least(item.quantity,accepted)+0.001 THEN RETURN 'Discrepancy_Quantity'; END IF;
  IF line.price>item.unit_cost+0.01 THEN result:='Discrepancy_Price'; END IF;
 END LOOP;
 RETURN CASE WHEN has_lines THEN result ELSE 'Pending_Match' END;
END $$;
REVOKE ALL ON FUNCTION private.invoice_match(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION private.phase2_ap_release_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE run public.payment_runs%ROWTYPE;
BEGIN
 IF NEW.payment_run_id IS NOT NULL AND NEW.payment_run_id IS DISTINCT FROM OLD.payment_run_id THEN
  SELECT * INTO run FROM public.payment_runs WHERE id=NEW.payment_run_id FOR SHARE;
  IF OLD.payment_run_id IS NOT NULL OR run.id IS NULL
   OR (run.country_code,run.currency) IS DISTINCT FROM (NEW.country_code,NEW.currency)
   OR run.created_by_id IS DISTINCT FROM auth.uid()
   OR run.status<>'Pending_Approval' OR NEW.status NOT IN ('Approved','Partially_Paid') THEN
   RAISE EXCEPTION 'Invoice requires an eligible payment run in its country and currency';
  END IF;
  IF private.invoice_match(NEW.id)<>'Matched' THEN
   RAISE EXCEPTION 'AP release requires a verified PO, accepted receipt and invoice match';
  END IF;
 END IF;
 IF NEW.amount_paid IS DISTINCT FROM OLD.amount_paid
  OR (NEW.status IN ('Paid','Partially_Paid') AND NEW.status IS DISTINCT FROM OLD.status) THEN
  IF NEW.payment_run_id IS NULL OR coalesce(current_setting('siifmart.payment_run_rpc',true),'')<>'1'
   OR private.invoice_match(NEW.id)<>'Matched' THEN
   RAISE EXCEPTION 'Settlement requires an atomic payment run and current receipt match';
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.phase2_ap_release_gate() FROM PUBLIC,anon,authenticated;
DROP TRIGGER zz_phase2_ap_release ON public.vendor_invoices;
CREATE TRIGGER zz_phase2_ap_release
 BEFORE UPDATE OF payment_run_id,status,amount_paid ON public.vendor_invoices
 FOR EACH ROW EXECUTE FUNCTION private.phase2_ap_release_gate();

-- Restore the atomic invoice entry point and its dependent validation triggers.
CREATE OR REPLACE FUNCTION private.guard_vendor_invoice_integrity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.employees%ROWTYPE; matched text; line_subtotal numeric; line_tax numeric;
BEGIN
 IF auth.role()='service_role' THEN RETURN NEW; END IF;
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND lower(status)='active';
 IF actor.id IS NULL OR NOT private.finance_site_scope(NEW.site_id,NEW.country_code) THEN RAISE EXCEPTION 'Invoice authority required' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' THEN
  IF (NEW.country_code,NEW.currency) NOT IN (('ET','ETB'),('KE','KES'))
     OR nullif(btrim(NEW.invoice_number),'') IS NULL THEN
   RAISE EXCEPTION 'Valid invoice reference and country currency required';
  END IF;
  IF NEW.status NOT IN('Draft','Pending_Approval') OR NEW.approved_by_id IS NOT NULL OR NEW.approved_at IS NOT NULL
   OR NEW.payment_run_id IS NOT NULL OR coalesce(NEW.amount_paid,0)<>0 THEN RAISE EXCEPTION 'Create an unapproved invoice first'; END IF;
  NEW.created_by_id:=actor.id; NEW.match_status:='Pending_Match'; NEW.override_reason:=NULL;
 ELSE
  IF (NEW.created_by_id,NEW.po_id,NEW.site_id,NEW.country_code,NEW.currency,NEW.vendor_id) IS DISTINCT FROM
   (OLD.created_by_id,OLD.po_id,OLD.site_id,OLD.country_code,OLD.currency,OLD.vendor_id) THEN RAISE EXCEPTION 'Invoice origin is immutable'; END IF;
  IF NEW.invoice_number IS DISTINCT FROM OLD.invoice_number THEN RAISE EXCEPTION 'Invoice reference is immutable'; END IF;
  IF OLD.status IN('Approved','Partially_Paid','Paid') AND
   (to_jsonb(NEW)-ARRAY['updated_at','payment_run_id','amount_paid','status']) IS DISTINCT FROM
   (to_jsonb(OLD)-ARRAY['updated_at','payment_run_id','amount_paid','status']) THEN RAISE EXCEPTION 'Approved invoice is immutable'; END IF;
  IF OLD.status IN('Approved','Partially_Paid','Paid') AND NEW.status NOT IN('Approved','Partially_Paid','Paid') THEN RAISE EXCEPTION 'Approved invoices cannot return to draft'; END IF;
  IF OLD.status NOT IN('Approved','Partially_Paid','Paid') AND NEW.status IN('Partially_Paid','Paid') THEN RAISE EXCEPTION 'Independent approval required before settlement'; END IF;
  SELECT coalesce(sum(invoiced_quantity*invoiced_unit_price),0),coalesce(sum(invoiced_quantity*invoiced_unit_price*tax_rate/100),0)
   INTO line_subtotal,line_tax FROM public.invoice_items WHERE invoice_id=NEW.id;
  IF OLD.status NOT IN('Approved','Partially_Paid','Paid') THEN NEW.subtotal:=line_subtotal;NEW.tax_amount:=line_tax;NEW.total_amount:=line_subtotal+line_tax; END IF;
  matched:=private.invoice_match(NEW.id);
  IF NEW.status='Approved' AND OLD.status NOT IN('Approved','Partially_Paid','Paid') THEN
   IF actor.id=OLD.created_by_id OR public.normalize_role(actor.role) NOT IN('group_ceo','country_managing_director','country_finance_director','cfo','regional_finance_manager') THEN
    RAISE EXCEPTION 'Independent finance approver required' USING ERRCODE='42501'; END IF;
   IF matched<>'Matched' AND NOT (NEW.match_status='Manual_Override' AND length(btrim(coalesce(NEW.override_reason,'')))>=10) THEN
    RAISE EXCEPTION 'Trusted PO and receipt match or justified independent override required'; END IF;
   NEW.approved_by_id:=actor.id;NEW.approved_at:=now();
   NEW.match_status:=CASE WHEN matched='Matched' THEN matched ELSE 'Manual_Override' END;
  ELSIF OLD.status NOT IN('Approved','Partially_Paid','Paid') THEN
   NEW.match_status:=matched;NEW.approved_by_id:=NULL;NEW.approved_at:=NULL;NEW.override_reason:=NULL;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_vendor_invoice_integrity() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE TRIGGER zz_vendor_invoice_integrity BEFORE INSERT OR UPDATE ON public.vendor_invoices FOR EACH ROW EXECUTE FUNCTION private.guard_vendor_invoice_integrity();

CREATE OR REPLACE FUNCTION private.guard_invoice_line_integrity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE inv public.vendor_invoices%ROWTYPE; line public.invoice_items%ROWTYPE; p public.po_items%ROWTYPE;
BEGIN
 IF auth.role()='service_role' THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='DELETE' THEN line:=OLD; ELSE line:=NEW; END IF;
 SELECT * INTO inv FROM public.vendor_invoices WHERE id=line.invoice_id FOR UPDATE;
 IF inv.id IS NULL OR inv.status NOT IN('Draft','Pending_Approval') OR NOT private.finance_site_scope(inv.site_id,inv.country_code)
 OR public.normalize_role(public.get_my_role()) NOT IN('group_ceo','country_managing_director','country_finance_director','cfo','regional_finance_manager','accountant','treasury_officer','country_commercial_director','vendor_relations_manager') THEN
 RAISE EXCEPTION 'Editable scoped invoice required' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN RAISE EXCEPTION 'Invoice line cannot move'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.invoiced_quantity IS NULL OR NEW.invoiced_quantity<=0 OR NEW.invoiced_unit_price IS NULL OR NEW.invoiced_unit_price<0
 OR NEW.invoiced_quantity::text IN('NaN','Infinity','-Infinity') OR NEW.invoiced_unit_price::text IN('NaN','Infinity','-Infinity')
 OR NEW.tax_rate IS NULL OR NEW.tax_rate<0 OR NEW.tax_rate>100 THEN RAISE EXCEPTION 'Invalid invoice quantities or price'; END IF;
 SELECT * INTO p FROM public.po_items WHERE po_id=inv.po_id AND sku=NEW.sku ORDER BY id LIMIT 1;
 NEW.po_quantity:=coalesce(p.quantity,0);
 NEW.received_quantity:=private.procurement_accepted_units(inv.po_id,p.id)/private.po_sellable_units_per_order_unit(p);
 NEW.po_unit_price:=coalesce(p.unit_cost,0);
 IF NEW.tax_rate>0 AND NOT coalesce((
  SELECT (country_configs->inv.country_code->>'taxOnPurchasing')::boolean FROM public.system_config LIMIT 1
 ),false) THEN RAISE EXCEPTION 'Purchase tax is disabled for the invoice country'; END IF;
 NEW.total_price:=NEW.invoiced_quantity*NEW.invoiced_unit_price;
 NEW.match_variance_pct:=CASE WHEN p.unit_cost>0 THEN (NEW.invoiced_unit_price-p.unit_cost)/p.unit_cost*100 ELSE 0 END;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_invoice_line_integrity() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE TRIGGER zz_invoice_line_integrity BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_items FOR EACH ROW EXECUTE FUNCTION private.guard_invoice_line_integrity();

CREATE OR REPLACE FUNCTION public.create_vendor_invoice_atomic(p_header jsonb,p_items jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE inv public.vendor_invoices%ROWTYPE; l jsonb; subtotal numeric; tax numeric;
BEGIN
 IF auth.uid() IS NULL OR nullif(btrim(p_header->>'invoice_number'),'') IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Authenticated invoice with lines required'; END IF;
 SELECT sum((x->>'invoiced_quantity')::numeric*(x->>'invoiced_unit_price')::numeric),
 sum((x->>'invoiced_quantity')::numeric*(x->>'invoiced_unit_price')::numeric*coalesce((x->>'tax_rate')::numeric,0)/100)
 INTO subtotal,tax FROM jsonb_array_elements(p_items)x;
 INSERT INTO public.vendor_invoices(invoice_number,vendor_id,vendor_name,po_id,po_number,site_id,country_code,invoice_date,due_date,subtotal,tax_amount,total_amount,currency,status,created_by_id)
 VALUES(btrim(p_header->>'invoice_number'),btrim(p_header->>'vendor_id'),p_header->>'vendor_name',(p_header->>'po_id')::uuid,p_header->>'po_number',p_header->>'site_id',p_header->>'country_code',
 coalesce((p_header->>'invoice_date')::date,current_date),(p_header->>'due_date')::date,subtotal,tax,subtotal+tax,p_header->>'currency','Draft',auth.uid()) RETURNING * INTO inv;
 FOR l IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  INSERT INTO public.invoice_items(invoice_id,product_id,sku,item_name,invoiced_quantity,invoiced_unit_price,tax_rate)
  VALUES(inv.id,l->>'product_id',l->>'sku',l->>'item_name',(l->>'invoiced_quantity')::numeric,(l->>'invoiced_unit_price')::numeric,coalesce((l->>'tax_rate')::numeric,0));
 END LOOP;
 UPDATE public.vendor_invoices SET status='Pending_Approval' WHERE id=inv.id RETURNING * INTO inv;
 RETURN jsonb_build_object('invoice',to_jsonb(inv),'items',(SELECT jsonb_agg(to_jsonb(i)) FROM public.invoice_items i WHERE invoice_id=inv.id));
END $$;
REVOKE ALL ON FUNCTION public.create_vendor_invoice_atomic(jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_vendor_invoice_atomic(jsonb,jsonb) TO authenticated;
