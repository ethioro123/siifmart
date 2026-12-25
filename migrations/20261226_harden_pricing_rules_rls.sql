-- Harden public.pricing_rules RLS policies:
-- 1. Restrict SELECT, INSERT, UPDATE, DELETE strictly TO authenticated (no TO public).
-- 2. Enforce authorized country scope via is_country_in_my_authorized_scope(country_code::text).
-- 3. Normalize role checks with lower(COALESCE(get_my_role(), '')) and align SELECT
--    roles with /pricing sidebar access plus country_managing_director on DELETE.

DROP POLICY IF EXISTS pricing_rules_select ON public.pricing_rules;
CREATE POLICY pricing_rules_select
  ON public.pricing_rules
  FOR SELECT
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope(country_code::text)
    AND (
      public.is_ceo()
      OR public.is_admin()
      OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
        'country_commercial_director',
        'country_operations_director',
        'country_supply_chain_director',
        'country_finance_director',
        'country_compliance_manager',
        'regional_merchandising_manager',
        'merchandising_specialist',
        'merchandiser',
        'regional_operations_manager',
        'area_operations_manager',
        'regional_finance_manager',
        'regional_procurement_manager',
        'regional_compliance_manager',
        'vendor_relations_manager',
        'store_operations_auditor'
      ])
    )
  );

DROP POLICY IF EXISTS pricing_rules_insert ON public.pricing_rules;
CREATE POLICY pricing_rules_insert
  ON public.pricing_rules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_country_in_my_authorized_scope(country_code::text)
    AND (
      public.is_ceo()
      OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
        'country_commercial_director',
        'regional_merchandising_manager',
        'merchandising_specialist',
        'regional_operations_manager'
      ])
    )
  );

DROP POLICY IF EXISTS pricing_rules_update ON public.pricing_rules;
CREATE POLICY pricing_rules_update
  ON public.pricing_rules
  FOR UPDATE
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope(country_code::text)
    AND (
      public.is_ceo()
      OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
        'country_commercial_director',
        'regional_merchandising_manager',
        'merchandising_specialist',
        'regional_operations_manager'
      ])
    )
  )
  WITH CHECK (
    public.is_country_in_my_authorized_scope(country_code::text)
    AND (
      public.is_ceo()
      OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
        'country_commercial_director',
        'regional_merchandising_manager',
        'merchandising_specialist',
        'regional_operations_manager'
      ])
    )
  );

DROP POLICY IF EXISTS pricing_rules_delete ON public.pricing_rules;
CREATE POLICY pricing_rules_delete
  ON public.pricing_rules
  FOR DELETE
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope(country_code::text)
    AND (
      public.is_ceo()
      OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
        'country_commercial_director',
        'country_managing_director'
      ])
    )
  );
