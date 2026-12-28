-- Harden request_forecast_replenishment:
-- 1. Reject missing product/destination or inactive/closed destination sites.
-- 2. Require replenishment source warehouses to be Active (exclude Closed/Maintenance hubs).

CREATE OR REPLACE FUNCTION public.request_forecast_replenishment(p_product uuid, p_quantity integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor public.employees%ROWTYPE;
  product public.products%ROWTYPE;
  destination public.sites%ROWTYPE;
  source public.sites%ROWTYPE;
  existing_id uuid;
  new_id uuid;
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = (SELECT auth.uid())
    AND lower(coalesce(status, 'active')) = 'active';

  SELECT * INTO product
  FROM public.products
  WHERE id = p_product;

  SELECT * INTO destination
  FROM public.sites
  WHERE id = product.site_id;

  IF actor.id IS NULL
    OR product.id IS NULL
    OR destination.id IS NULL
    OR lower(coalesce(destination.status, 'active')) <> 'active'
    OR actor.role NOT IN (
      'group_ceo','country_managing_director','country_operations_director','country_supply_chain_director',
      'country_commercial_director','regional_operations_manager','regional_supply_chain_manager',
      'regional_merchandising_manager','merchandising_specialist','merchandiser','store_manager','inventory_manager'
    )
    OR NOT (
      public.is_site_in_my_authorized_scope(destination.id::text, destination.country)
      OR private.merchandising_site_scope(destination.id::text, destination.country)
    )
    OR destination.type IN ('Warehouse','Distribution Center','Administration')
    OR p_quantity IS NULL
    OR p_quantity < 1
    OR p_quantity > 100000 THEN
    RAISE EXCEPTION 'Replenishment request is not authorized or invalid' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO source
  FROM public.sites s
  WHERE s.id IN (
    SELECT source_site_id FROM public.site_replenishment_sources WHERE site_id = destination.id
    UNION
    SELECT destination.replenishment_source_id
  )
    AND s.id <> destination.id
    AND s.country = destination.country
    AND s.type IN ('Warehouse','Distribution Center')
    AND lower(coalesce(s.status, 'active')) = 'active'
  ORDER BY s.id
  LIMIT 1;

  IF source.id IS NULL THEN
    RAISE EXCEPTION 'No authorized replenishment source is configured for this location';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(destination.id::text || ':' || product.sku, 0));

  SELECT t.id INTO existing_id
  FROM public.transfers t
  WHERE t.dest_site_id = destination.id
    AND t.country_code = destination.country
    AND coalesce(t.transfer_status, t.status) NOT IN ('Completed','Received','Cancelled','Rejected')
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(coalesce(t.items, '[]')) item
      WHERE upper(item->>'sku') = upper(product.sku)
    )
  LIMIT 1;

  IF existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('id', existing_id, 'existing', true);
  END IF;

  INSERT INTO public.transfers(
    source_site_id, dest_site_id, status, transfer_status, transfer_date, country_code,
    source_region_code, dest_region_code, is_inter_region, requested_by, items, notes
  ) VALUES (
    source.id, destination.id, 'Requested', 'Requested', current_date, destination.country,
    source.region_code, destination.region_code, source.region_code IS DISTINCT FROM destination.region_code, actor.id::text,
    jsonb_build_array(jsonb_build_object('productId', product.id, 'sku', product.sku, 'name', product.name, 'quantity', p_quantity, 'unit', product.unit)),
    'Demand forecast replenishment request; requires source approval and normal transfer handover.'
  ) RETURNING id INTO new_id;

  RETURN jsonb_build_object('id', new_id, 'existing', false);
END $function$;
