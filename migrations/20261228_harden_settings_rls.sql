-- #15 Settings (/settings) RLS & Sovereign Isolation Hardening
-- Fixes:
--   1. public.sites: tighten sites_update regional branch to regional_operations_manager + country match;
--      add strict country match to sites_read regional branch.
--   2. public.regions: add strict country match to regions_select regional branch.
--   3. public.logistics_zones: enforce is_country_in_my_authorized_scope on reads (restoring Group CEO KE access)
--      and on insert/update/delete writes with normalized role allowlist.
--   4. public.regional_delegation_rules: drop unscoped FOR ALL write policy; add country-scoped
--      insert/update/delete policies and deduplicated scoped select policy.
--   5. public.site_replenishment_sources: enforce site scope on both site_id and source_site_id for writes
--      and exclude area_operations_manager (matching read policy & governance rules).
--   6. public.discount_codes: replace raw auth.jwt()->>'role' with normalize_role(get_my_role()) and
--      is_country_in_my_authorized_scope(country_code) on insert/update/delete policies.
--   7. public.system_config: restrict config_update_authorized to Group CEO and country C-level directors.
--   8. public.system_logs: change logs_read role target from public to authenticated.

BEGIN;

-- 1. public.sites
DROP POLICY IF EXISTS sites_update ON public.sites;
CREATE POLICY sites_update ON public.sites
  FOR UPDATE TO authenticated
  USING (
    is_ceo()
    OR (is_hq_executive() AND upper(COALESCE((country)::text, ''::text)) = get_my_country_code_strict())
    OR (
      normalize_role(get_my_role()) = 'regional_operations_manager'::text
      AND region_code IS NOT NULL
      AND region_code = get_my_region_code()
      AND upper(COALESCE((country)::text, ''::text)) = get_my_country_code_strict()
    )
  )
  WITH CHECK (
    is_ceo()
    OR (is_hq_executive() AND upper(COALESCE((country)::text, ''::text)) = get_my_country_code_strict())
    OR (
      normalize_role(get_my_role()) = 'regional_operations_manager'::text
      AND region_code IS NOT NULL
      AND region_code = get_my_region_code()
      AND upper(COALESCE((country)::text, ''::text)) = get_my_country_code_strict()
    )
  );

DROP POLICY IF EXISTS sites_read ON public.sites;
CREATE POLICY sites_read ON public.sites
  FOR SELECT TO authenticated
  USING (
    is_ceo()
    OR (is_hq_executive() AND upper(COALESCE((country)::text, ''::text)) = get_my_country_code_strict())
    OR (
      region_code IS NOT NULL
      AND region_code = get_my_region_code()
      AND upper(COALESCE((country)::text, ''::text)) = get_my_country_code_strict()
    )
    OR (id = get_my_site_id())
    OR private.finance_hq_scope((country)::text)
    OR private.hr_hq_scope((country)::text)
  );

-- 2. public.regions
DROP POLICY IF EXISTS regions_select ON public.regions;
CREATE POLICY regions_select ON public.regions
  FOR SELECT TO authenticated
  USING (
    is_ceo()
    OR (is_hq_executive() AND upper(COALESCE(country, ''::text)) = get_my_country_code_strict())
    OR (
      code = get_my_region_code()
      AND upper(COALESCE(country, ''::text)) = get_my_country_code_strict()
    )
  );

-- 3. public.logistics_zones
DROP POLICY IF EXISTS logistics_zones_read_scoped ON public.logistics_zones;
CREATE POLICY logistics_zones_read_scoped ON public.logistics_zones
  FOR SELECT TO authenticated
  USING (
    is_country_in_my_authorized_scope((country)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'regional_supply_chain_manager'::text,
      'regional_logistics_manager'::text,
      'regional_operations_manager'::text,
      'warehouse_manager'::text,
      'store_manager'::text
    ])
  );

DROP POLICY IF EXISTS logistics_zones_insert ON public.logistics_zones;
CREATE POLICY logistics_zones_insert ON public.logistics_zones
  FOR INSERT TO authenticated
  WITH CHECK (
    is_country_in_my_authorized_scope((country)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'regional_operations_manager'::text,
      'regional_supply_chain_manager'::text,
      'regional_logistics_manager'::text
    ])
  );

DROP POLICY IF EXISTS logistics_zones_update ON public.logistics_zones;
CREATE POLICY logistics_zones_update ON public.logistics_zones
  FOR UPDATE TO authenticated
  USING (
    is_country_in_my_authorized_scope((country)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'regional_operations_manager'::text,
      'regional_supply_chain_manager'::text,
      'regional_logistics_manager'::text
    ])
  )
  WITH CHECK (
    is_country_in_my_authorized_scope((country)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'regional_operations_manager'::text,
      'regional_supply_chain_manager'::text,
      'regional_logistics_manager'::text
    ])
  );

DROP POLICY IF EXISTS logistics_zones_delete ON public.logistics_zones;
CREATE POLICY logistics_zones_delete ON public.logistics_zones
  FOR DELETE TO authenticated
  USING (
    is_country_in_my_authorized_scope((country)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text,
      'country_supply_chain_director'::text,
      'regional_operations_manager'::text,
      'regional_supply_chain_manager'::text,
      'regional_logistics_manager'::text
    ])
  );

-- 4. public.regional_delegation_rules
DROP POLICY IF EXISTS "Allow HQ write regional_delegation_rules" ON public.regional_delegation_rules;

DROP POLICY IF EXISTS regional_delegation_rules_read_scoped ON public.regional_delegation_rules;
CREATE POLICY regional_delegation_rules_read_scoped ON public.regional_delegation_rules
  FOR SELECT TO authenticated
  USING (
    is_country_in_my_authorized_scope((country_code)::text)
    AND (
      normalize_role(get_my_role()) = ANY (ARRAY[
        'group_ceo'::text,
        'country_managing_director'::text,
        'country_operations_director'::text
      ])
      OR (
        normalize_role(get_my_role()) = 'regional_operations_manager'::text
        AND region_code = get_my_region_code()
      )
    )
  );

DROP POLICY IF EXISTS regional_delegation_rules_insert ON public.regional_delegation_rules;
CREATE POLICY regional_delegation_rules_insert ON public.regional_delegation_rules
  FOR INSERT TO authenticated
  WITH CHECK (
    is_country_in_my_authorized_scope((country_code)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text
    ])
  );

DROP POLICY IF EXISTS regional_delegation_rules_update ON public.regional_delegation_rules;
CREATE POLICY regional_delegation_rules_update ON public.regional_delegation_rules
  FOR UPDATE TO authenticated
  USING (
    is_country_in_my_authorized_scope((country_code)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text
    ])
  )
  WITH CHECK (
    is_country_in_my_authorized_scope((country_code)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text
    ])
  );

DROP POLICY IF EXISTS regional_delegation_rules_delete ON public.regional_delegation_rules;
CREATE POLICY regional_delegation_rules_delete ON public.regional_delegation_rules
  FOR DELETE TO authenticated
  USING (
    is_country_in_my_authorized_scope((country_code)::text)
    AND normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_operations_director'::text
    ])
  );

-- 5. public.site_replenishment_sources
DROP POLICY IF EXISTS replenishment_sources_write ON public.site_replenishment_sources;
CREATE POLICY replenishment_sources_write ON public.site_replenishment_sources
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT is_admin())
    AND normalize_role(get_my_role()) <> 'area_operations_manager'::text
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
    AND is_site_in_my_authorized_scope((source_site_id)::text, NULL::text)
  );

DROP POLICY IF EXISTS replenishment_sources_update ON public.site_replenishment_sources;
CREATE POLICY replenishment_sources_update ON public.site_replenishment_sources
  FOR UPDATE TO authenticated
  USING (
    (SELECT is_admin())
    AND normalize_role(get_my_role()) <> 'area_operations_manager'::text
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
    AND is_site_in_my_authorized_scope((source_site_id)::text, NULL::text)
  )
  WITH CHECK (
    (SELECT is_admin())
    AND normalize_role(get_my_role()) <> 'area_operations_manager'::text
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
    AND is_site_in_my_authorized_scope((source_site_id)::text, NULL::text)
  );

DROP POLICY IF EXISTS replenishment_sources_delete ON public.site_replenishment_sources;
CREATE POLICY replenishment_sources_delete ON public.site_replenishment_sources
  FOR DELETE TO authenticated
  USING (
    (SELECT is_admin())
    AND normalize_role(get_my_role()) <> 'area_operations_manager'::text
    AND is_site_in_my_authorized_scope((site_id)::text, NULL::text)
    AND is_site_in_my_authorized_scope((source_site_id)::text, NULL::text)
  );

-- 6. public.discount_codes
DROP POLICY IF EXISTS discount_codes_insert_policy ON public.discount_codes;
CREATE POLICY discount_codes_insert_policy ON public.discount_codes
  FOR INSERT TO authenticated
  WITH CHECK (
    normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_finance_director'::text,
      'country_operations_director'::text
    ])
    AND is_country_in_my_authorized_scope(country_code)
  );

DROP POLICY IF EXISTS discount_codes_update_policy ON public.discount_codes;
CREATE POLICY discount_codes_update_policy ON public.discount_codes
  FOR UPDATE TO authenticated
  USING (
    normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_finance_director'::text,
      'country_operations_director'::text
    ])
    AND is_country_in_my_authorized_scope(country_code)
  )
  WITH CHECK (
    normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_finance_director'::text,
      'country_operations_director'::text
    ])
    AND is_country_in_my_authorized_scope(country_code)
  );

DROP POLICY IF EXISTS discount_codes_delete_policy ON public.discount_codes;
CREATE POLICY discount_codes_delete_policy ON public.discount_codes
  FOR DELETE TO authenticated
  USING (
    normalize_role(get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text
    ])
    AND is_country_in_my_authorized_scope(country_code)
  );

-- 7. public.system_config
DROP POLICY IF EXISTS config_update_authorized ON public.system_config;
CREATE POLICY config_update_authorized ON public.system_config
  FOR UPDATE TO authenticated
  USING (
    (SELECT is_ceo())
    OR normalize_role(get_my_role()) = ANY (ARRAY[
      'country_managing_director'::text,
      'country_finance_director'::text,
      'country_operations_director'::text,
      'country_technology_director'::text
    ])
  )
  WITH CHECK (
    (SELECT is_ceo())
    OR normalize_role(get_my_role()) = ANY (ARRAY[
      'country_managing_director'::text,
      'country_finance_director'::text,
      'country_operations_director'::text,
      'country_technology_director'::text
    ])
  );

-- 8. public.system_logs
DROP POLICY IF EXISTS logs_read ON public.system_logs;
CREATE POLICY logs_read ON public.system_logs
  FOR SELECT TO authenticated
  USING (
    is_ceo()
    OR (
      upper(COALESCE(country_code, ''::text)) = upper(get_my_country_code())
      AND (
        normalize_role(get_my_role()) = ANY (ARRAY[
          'group_ceo'::text,
          'country_managing_director'::text,
          'country_operations_director'::text,
          'country_compliance_manager'::text,
          'country_technology_director'::text,
          'auditor'::text
        ])
        OR (
          site_id IS NULL
          AND normalize_role(get_my_role()) = ANY (ARRAY[
            'regional_operations_manager'::text,
            'area_operations_manager'::text,
            'regional_security_manager'::text,
            'regional_it_manager'::text,
            'regional_compliance_manager'::text,
            'it_support'::text,
            'store_operations_auditor'::text
          ])
        )
        OR is_site_in_my_authorized_scope(site_id, country_code)
      )
    )
  );

COMMIT;
