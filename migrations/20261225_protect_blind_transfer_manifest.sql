BEGIN;

-- Project only the fields used to identify and measure a line during a blind count.
-- Keep ordinality for the private comparison against the original manifest.
CREATE OR REPLACE FUNCTION private.strip_transfer_quantities(p_items jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(coalesce((
    SELECT jsonb_object_agg(field.key, field.value)
    FROM jsonb_each(CASE WHEN jsonb_typeof(line.value) = 'object' THEN line.value ELSE '{}'::jsonb END) field
    WHERE field.key IN ('id', 'productId', 'product_id', 'sku', 'name', 'productName', 'product_name',
      'image', 'unit', 'measure_unit', 'uom', 'size', 'productSize', 'product_size',
      'batchNumber', 'batch_number', 'expiryDate', 'expiry_date', 'barcode')
      AND jsonb_typeof(field.value) IN ('string', 'number', 'null')
  ), '{}'::jsonb) ORDER BY line.position), '[]'::jsonb)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END)
    WITH ORDINALITY AS line(value, position);
$$;

-- These projections deliberately bypass base-table RLS. Their WHERE clauses
-- independently enforce active identity, assigned store, and matching country.
CREATE OR REPLACE VIEW public.blind_receiving_wms
WITH (security_invoker = false, security_barrier = true) AS
SELECT (jsonb_populate_record(NULL::public.wms_jobs, to_jsonb(j) || jsonb_build_object(
  'line_items', private.strip_transfer_quantities(j.line_items), 'items_count', 0,
  'notes', NULL, 'discrepancy_details', NULL
))).*
FROM public.wms_jobs j
WHERE private.has_active_operational_employee()
  AND private.is_blind_store_destination(j.dest_site_id, coalesce(j.source_site_id, j.site_id))
  AND upper(j.country_code) = upper(public.get_my_country_code())
  AND j.type IN ('TRANSFER', 'DISPATCH', 'DRIVER')
  AND public.is_site_in_my_authorized_scope(j.dest_site_id::text, j.country_code);

CREATE OR REPLACE VIEW public.blind_receiving_transfers
WITH (security_invoker = false, security_barrier = true) AS
SELECT (jsonb_populate_record(NULL::public.transfers, to_jsonb(t) || jsonb_build_object(
  'items', private.strip_transfer_quantities(t.items), 'notes', NULL, 'discrepancy_details', NULL
))).*
FROM public.transfers t
WHERE private.has_active_operational_employee()
  AND private.is_blind_store_destination(t.dest_site_id, t.source_site_id)
  AND upper(t.country_code) = upper(public.get_my_country_code())
  AND public.is_site_in_my_authorized_scope(t.dest_site_id::text, t.country_code);

REVOKE ALL ON public.blind_receiving_wms, public.blind_receiving_transfers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.blind_receiving_wms, public.blind_receiving_transfers TO authenticated;

-- Other SELECT policies may still authorize the row, so this gate is restrictive.
CREATE POLICY blind_inbound_wms_read ON public.wms_jobs AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  type NOT IN ('TRANSFER', 'DISPATCH', 'DRIVER')
  OR NOT private.is_blind_store_destination(dest_site_id, coalesce(source_site_id, site_id))
  OR transfer_status = 'Received'
);

CREATE POLICY blind_inbound_transfer_read ON public.transfers AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  NOT private.is_blind_store_destination(dest_site_id, source_site_id)
  OR status IN ('Received', 'Completed')
);

COMMIT;
