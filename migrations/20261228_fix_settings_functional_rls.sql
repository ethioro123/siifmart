-- Settings Functional Alignment Migration
-- Fixes:
--   1. public.warehouse_zones: restore Group CEO cross-country reads on zones_read_scoped
--      using is_country_in_my_authorized_scope; move zones_update_scoped from public to authenticated.
--   2. public.category_zones: align role allowlist on category_zones_scoped to include
--      country_supply_chain_director and regional_operations_manager with normalize_role().
--   3. public.system_config: include country_supply_chain_director in config_update_authorized
--      so Country Supply Chain Directors can save WMS Settings without RLS failure.

BEGIN;

-- 1. public.warehouse_zones
DROP POLICY IF EXISTS zones_read_scoped ON public.warehouse_zones;
CREATE POLICY zones_read_scoped ON public.warehouse_zones
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sites s
      WHERE s.id = warehouse_zones.site_id
        AND is_country_in_my_authorized_scope((s.country)::text)
        AND (is_ceo() OR is_manager() OR (s.id = get_my_site_id()))
    )
  );

DROP POLICY IF EXISTS zones_update_scoped ON public.warehouse_zones;
CREATE POLICY zones_update_scoped ON public.warehouse_zones
  FOR UPDATE TO authenticated
  USING (
    can_manage_warehouse_zones()
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
  )
  WITH CHECK (
    can_manage_warehouse_zones()
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
  );

-- 2. public.category_zones
DROP POLICY IF EXISTS category_zones_scoped ON public.category_zones;
CREATE POLICY category_zones_scoped ON public.category_zones
  FOR ALL TO authenticated
  USING (
    normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'regional_operations_manager'::text,
      'warehouse_manager'::text,
      'inventory_manager'::text
    ])
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
  )
  WITH CHECK (
    normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'regional_operations_manager'::text,
      'warehouse_manager'::text,
      'inventory_manager'::text
    ])
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
  );

-- 3. public.system_config
DROP POLICY IF EXISTS config_update_authorized ON public.system_config;
CREATE POLICY config_update_authorized ON public.system_config
  FOR UPDATE TO authenticated
  USING (
    (SELECT is_ceo())
    OR normalize_role(get_my_role()) = ANY (ARRAY[
      'country_managing_director'::text,
      'country_finance_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'country_technology_director'::text
    ])
  )
  WITH CHECK (
    (SELECT is_ceo())
    OR normalize_role(get_my_role()) = ANY (ARRAY[
      'country_managing_director'::text,
      'country_finance_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'country_technology_director'::text
    ])
  );

COMMIT;
