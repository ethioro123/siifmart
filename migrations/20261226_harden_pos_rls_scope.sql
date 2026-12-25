-- Harden POS RLS policies for branch scope, multi-country isolation, and
-- authenticated-only role grants.

BEGIN;

-- 1. sales: scope branch staff to their authorized site instead of whole country.
DROP POLICY IF EXISTS sales_isolation_select ON public.sales;
CREATE POLICY sales_isolation_select
  ON public.sales
  FOR SELECT
  TO authenticated
  USING (
    public.is_site_in_my_authorized_scope((site_id)::text, (country_code)::text)
  );

-- 2. discount_codes: allow Group CEO cross-country reads while keeping others isolated.
DROP POLICY IF EXISTS discount_codes_read_country_site ON public.discount_codes;
CREATE POLICY discount_codes_read_country_site
  ON public.discount_codes
  FOR SELECT
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND (
      cardinality(applicable_sites) IS NULL
      OR cardinality(applicable_sites) = 0
      OR (public.get_my_site_id())::text = ANY (applicable_sites)
      OR lower(public.get_my_role()) = ANY (ARRAY[
        'group_ceo'::text,
        'country_managing_director'::text,
        'country_operations_director'::text
      ])
    )
  );

-- 3. shifts: enforce country scope on DELETE and restrict SELECT/UPDATE to authenticated.
DROP POLICY IF EXISTS shifts_delete_policy ON public.shifts;
CREATE POLICY shifts_delete_policy
  ON public.shifts
  FOR DELETE
  TO authenticated
  USING (
    lower(public.get_my_role()) = ANY (ARRAY['group_ceo'::text, 'country_managing_director'::text])
    AND public.is_country_in_my_authorized_scope((country_code)::text)
  );

DROP POLICY IF EXISTS shifts_select_policy ON public.shifts;
CREATE POLICY shifts_select_policy
  ON public.shifts
  FOR SELECT
  TO authenticated
  USING (
    public.is_ceo()
    OR (
      upper((country_code)::text) = upper(public.get_my_country_code())
      AND (
        public.is_admin()
        OR public.normalize_role(public.get_my_role()) = ANY (ARRAY[
          'group_ceo'::text,
          'group_cfo'::text,
          'country_managing_director'::text,
          'country_finance_director'::text,
          'country_operations_director'::text,
          'country_compliance_manager'::text,
          'auditor'::text
        ])
        OR public.is_site_in_my_authorized_scope((site_id)::text, (country_code)::text)
        OR cashier_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS shifts_update_policy ON public.shifts;
CREATE POLICY shifts_update_policy
  ON public.shifts
  FOR UPDATE
  TO authenticated
  USING (
    public.is_ceo()
    OR (
      upper((country_code)::text) = upper(public.get_my_country_code())
      AND (
        public.is_admin()
        OR public.normalize_role(public.get_my_role()) = ANY (ARRAY[
          'group_ceo'::text,
          'group_cfo'::text,
          'country_managing_director'::text,
          'country_finance_director'::text,
          'country_operations_director'::text,
          'country_compliance_manager'::text,
          'auditor'::text
        ])
        OR (
          public.normalize_role(public.get_my_role()) = ANY (ARRAY[
            'regional_operations_manager'::text,
            'area_operations_manager'::text,
            'regional_finance_manager'::text,
            'regional_security_manager'::text,
            'store_manager'::text,
            'assistant_store_manager'::text,
            'head_cashier'::text,
            'shift_supervisor'::text
          ])
          AND public.is_site_in_my_authorized_scope((site_id)::text, (country_code)::text)
        )
        OR cashier_id = auth.uid()
      )
    )
  );

-- 4. pos_supervisory_overrides: restrict SELECT policy from public to authenticated.
DROP POLICY IF EXISTS pos_overrides_read_scoped ON public.pos_supervisory_overrides;
CREATE POLICY pos_overrides_read_scoped
  ON public.pos_supervisory_overrides
  FOR SELECT
  TO authenticated
  USING (
    public.is_ceo()
    OR (
      upper((country_code)::text) = upper(public.get_my_country_code())
      AND public.normalize_role(public.get_my_role()) = ANY (ARRAY[
        'group_ceo'::text,
        'country_managing_director'::text,
        'country_operations_director'::text,
        'country_finance_director'::text,
        'country_compliance_manager'::text,
        'auditor'::text,
        'store_operations_auditor'::text,
        'store_manager'::text,
        'regional_operations_manager'::text,
        'area_operations_manager'::text,
        'regional_finance_manager'::text,
        'regional_security_manager'::text,
        'regional_compliance_manager'::text
      ])
      AND public.is_site_in_my_authorized_scope(site_id, (country_code)::text)
    )
  );

COMMIT;
