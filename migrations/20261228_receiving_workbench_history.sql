BEGIN;

CREATE OR REPLACE FUNCTION private.receiving_workbench_history(
  p_site uuid, p_country text, p_before timestamptz, p_before_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE team boolean;
BEGIN
  PERFORM private.blind_receipt_scope(p_site, p_country);
  team := private.blind_receipt_manager(p_site, p_country);

  RETURN coalesce((
    SELECT jsonb_agg(to_jsonb(receipt) ORDER BY receipt.created_at DESC, receipt.id DESC)
    FROM (
      SELECT r.id, po.po_number, i.product_name, i.sku,
        coalesce(snapshot.employee_name, employee.name) AS employee_name, r.created_at
      FROM private.fulfillment_receipts r
      JOIN public.purchase_orders po ON po.id = r.po_id
      JOIN public.po_items i ON i.id = r.item_id AND i.po_id = po.id
      LEFT JOIN private.blind_receipt_counts snapshot ON snapshot.id = r.id
      LEFT JOIN public.employees employee ON employee.id = r.employee_id
      WHERE po.site_id = p_site AND po.country_code = p_country
        AND (team OR r.employee_id = auth.uid())
        AND (p_before IS NULL OR (r.created_at, r.id) < (p_before, p_before_id))
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT 25
    ) receipt
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION private.receiving_workbench_po(p_site uuid, p_country text, p_reference text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE reference text := upper(btrim(p_reference));
BEGIN
  PERFORM private.blind_receipt_scope(p_site, p_country);
  IF reference IS NULL OR length(reference) NOT BETWEEN 1 AND 64 THEN RETURN '[]'::jsonb; END IF;
  IF NOT private.procurement_store_receipt_scope(p_site, p_country) AND NOT EXISTS (
    SELECT 1 FROM public.employees e WHERE e.id = auth.uid() AND lower(e.status) = 'active'
      AND public.normalize_role(e.role) IN ('group_ceo', 'warehouse_manager', 'country_operations_director', 'country_managing_director')
  ) THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(to_jsonb(header) ORDER BY header.id)
    FROM (
      SELECT po.id, po.po_number, po.site_id, po.country_code, po.supplier_name, po.status
      FROM public.purchase_orders po
      WHERE po.site_id = p_site AND po.country_code = p_country
        AND po.status IN ('Approved', 'Ordered', 'Partially Received')
        AND (upper(po.po_number) = reference OR upper(po.id::text) = reference)
      ORDER BY po.id
      LIMIT 2
    ) header
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.receiving_workbench_history(
  p_site uuid, p_country text, p_before timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.receiving_workbench_history(p_site, p_country, p_before, p_before_id); $$;

CREATE OR REPLACE FUNCTION public.receiving_workbench_po(p_site uuid, p_country text, p_reference text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.receiving_workbench_po(p_site, p_country, p_reference); $$;

REVOKE ALL ON FUNCTION private.receiving_workbench_history(uuid,text,timestamptz,uuid),
  public.receiving_workbench_history(uuid,text,timestamptz,uuid),
  private.receiving_workbench_po(uuid,text,text), public.receiving_workbench_po(uuid,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.receiving_workbench_history(uuid,text,timestamptz,uuid),
  public.receiving_workbench_history(uuid,text,timestamptz,uuid),
  private.receiving_workbench_po(uuid,text,text), public.receiving_workbench_po(uuid,text,text)
  TO authenticated;

-- Direct-store intake posts stock in the receipt transaction and creates no putaway jobs.
CREATE OR REPLACE FUNCTION private.capture_blind_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  po public.purchase_orders%ROWTYPE;
  item public.po_items%ROWTYPE;
  saved_lines jsonb;
  qty numeric;
  mode text;
BEGIN
  SELECT * INTO STRICT po FROM public.purchase_orders WHERE id = NEW.po_id;
  SELECT country_configs->po.country_code->>'receivingLogic' INTO mode FROM public.system_config LIMIT 1;
  IF mode = 'verified' THEN RETURN NEW; END IF;
  SELECT * INTO STRICT item FROM public.po_items WHERE id = NEW.item_id AND po_id = po.id;

  IF cardinality(NEW.job_ids) = 0
     AND EXISTS (SELECT 1 FROM public.sites WHERE id = po.site_id AND type = 'Store') THEN
    SELECT jsonb_agg(jsonb_build_object('jobId', NULL, 'quantity', (line->>'quantity')::numeric,
             'condition', line->>'condition', 'batch', line->>'batchNumber', 'expiry', line->>'expiryDate') ORDER BY ord),
           sum((line->>'quantity')::numeric)
    INTO saved_lines, qty
    FROM jsonb_array_elements(NEW.inspection_lines) WITH ORDINALITY AS inspection(line, ord);
  ELSE
    SELECT jsonb_agg(jsonb_build_object('jobId', j.id, 'quantity', (l->>'expectedQty')::numeric,
        'condition', coalesce(l->>'condition', 'Good'), 'batch', l->>'batchNumber', 'expiry', l->>'expiryDate') ORDER BY j.id),
      sum((l->>'expectedQty')::numeric) INTO saved_lines, qty
    FROM public.wms_jobs j CROSS JOIN LATERAL jsonb_array_elements(j.line_items) l WHERE j.id = ANY(NEW.job_ids);
  END IF;

  IF qty IS NULL OR qty <= 0 THEN RAISE EXCEPTION 'Physical receipt evidence is required'; END IF;
  INSERT INTO private.blind_receipt_counts(id, po_id, item_id, site_id, country_code, po_number, product_name, sku,
    employee_id, employee_name, expected_qty, previous_qty, physical_qty, lines)
  SELECT NEW.id, po.id, item.id, po.site_id, po.country_code, po.po_number, item.product_name, item.sku,
    NEW.employee_id, e.name, private.po_expected_sellable_units(item), item.received_qty - qty, qty, saved_lines
  FROM public.employees e WHERE e.id = NEW.employee_id;
  RETURN NEW;
END;
$$;

COMMIT;
