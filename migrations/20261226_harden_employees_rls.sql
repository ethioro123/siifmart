-- Harden Employees & HR RLS policies:
-- 1. employees_delete: prohibit hard deletes at DB layer (record retention invariant).
-- 2. facility_headcount_quotas: scope HQ write policy by private.hr_site_scope; move read TO authenticated.
-- 3. headcount_quota_requests & employee_documents: move policies from TO public to TO authenticated.
-- 4. staff_schedules: use is_country_in_my_authorized_scope so Group CEO switched to KE can manage KE schedules.
-- 5. employees_insert & employees_update: require is_site_in_my_authorized_scope on regional branches
--    and require non-null site_id for non-CEO country directors on insert.

DROP POLICY IF EXISTS employees_delete ON public.employees;
CREATE POLICY employees_delete
  ON public.employees
  FOR DELETE
  TO authenticated
  USING (false);

DROP POLICY IF EXISTS "Allow HQ write facility_headcount_quotas" ON public.facility_headcount_quotas;
DROP POLICY IF EXISTS facility_headcount_quotas_write_scoped ON public.facility_headcount_quotas;
CREATE POLICY facility_headcount_quotas_write_scoped
  ON public.facility_headcount_quotas
  FOR ALL
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_hr_director', 'country_operations_director'
    ])
    AND private.hr_site_scope(site_id, country_code::text)
  )
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_hr_director', 'country_operations_director'
    ])
    AND private.hr_site_scope(site_id, country_code::text)
  );

DROP POLICY IF EXISTS facility_headcount_quotas_read_scoped ON public.facility_headcount_quotas;
CREATE POLICY facility_headcount_quotas_read_scoped
  ON public.facility_headcount_quotas
  FOR SELECT
  TO authenticated
  USING (
    (
      public.is_manager()
      OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
        'group_ceo', 'country_managing_director', 'country_hr_director', 'regional_hr_manager',
        'hr_generalist', 'talent_recruiter', 'country_operations_director',
        'regional_operations_manager', 'area_operations_manager'
      ])
    )
    AND private.hr_site_scope(site_id, country_code::text)
  );

DROP POLICY IF EXISTS headcount_quota_requests_scoped ON public.headcount_quota_requests;
CREATE POLICY headcount_quota_requests_scoped
  ON public.headcount_quota_requests
  FOR ALL
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_hr_director', 'regional_hr_manager',
      'hr_generalist', 'country_operations_director', 'regional_operations_manager',
      'area_operations_manager'
    ])
    AND private.hr_site_scope(site_id, country_code::text)
  )
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_hr_director', 'regional_hr_manager',
      'hr_generalist', 'country_operations_director', 'regional_operations_manager',
      'area_operations_manager'
    ])
    AND private.hr_site_scope(site_id, country_code::text)
  );

DROP POLICY IF EXISTS employee_docs_read ON public.employee_documents;
CREATE POLICY employee_docs_read
  ON public.employee_documents
  FOR SELECT
  TO authenticated
  USING (
    (employee_id = (SELECT auth.uid()))
    OR (
      (
        public.is_manager()
        OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
          'group_ceo', 'country_managing_director', 'country_hr_director', 'regional_hr_manager',
          'hr_generalist', 'talent_recruiter', 'training_coordinator', 'country_operations_director',
          'regional_operations_manager', 'area_operations_manager', 'auditor', 'country_compliance_manager'
        ])
      )
      AND private.hr_employee_scope(employee_id, NULL::text)
    )
  );

DROP POLICY IF EXISTS employee_docs_insert ON public.employee_documents;
CREATE POLICY employee_docs_insert
  ON public.employee_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (employee_id = (SELECT auth.uid()))
    OR (
      (
        public.is_manager()
        OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
          'group_ceo', 'country_managing_director', 'country_hr_director', 'regional_hr_manager',
          'hr_generalist', 'talent_recruiter', 'training_coordinator', 'country_operations_director',
          'regional_operations_manager', 'area_operations_manager'
        ])
      )
      AND private.hr_employee_scope(employee_id, NULL::text)
    )
  );

DROP POLICY IF EXISTS employee_docs_update ON public.employee_documents;
CREATE POLICY employee_docs_update
  ON public.employee_documents
  FOR UPDATE
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_hr_director', 'regional_hr_manager',
      'hr_generalist', 'talent_recruiter', 'training_coordinator', 'country_operations_director',
      'regional_operations_manager', 'area_operations_manager'
    ])
    AND private.hr_employee_scope(employee_id, NULL::text)
  )
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_hr_director', 'regional_hr_manager',
      'hr_generalist', 'talent_recruiter', 'training_coordinator', 'country_operations_director',
      'regional_operations_manager', 'area_operations_manager'
    ])
    AND private.hr_employee_scope(employee_id, NULL::text)
  );

DROP POLICY IF EXISTS staff_schedules_read_scoped ON public.staff_schedules;
CREATE POLICY staff_schedules_read_scoped
  ON public.staff_schedules
  FOR SELECT
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope(country_code::text)
    AND (
      public.is_ceo()
      OR public.is_site_in_my_authorized_scope(site_id::text, country_code::text)
    )
  );

DROP POLICY IF EXISTS staff_schedules_insert_scoped ON public.staff_schedules;
CREATE POLICY staff_schedules_insert_scoped
  ON public.staff_schedules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_manager()
    AND public.is_country_in_my_authorized_scope(country_code::text)
    AND public.is_site_in_my_authorized_scope(site_id::text, country_code::text)
  );

DROP POLICY IF EXISTS staff_schedules_update_scoped ON public.staff_schedules;
CREATE POLICY staff_schedules_update_scoped
  ON public.staff_schedules
  FOR UPDATE
  TO authenticated
  USING (
    public.is_manager()
    AND public.is_country_in_my_authorized_scope(country_code::text)
    AND public.is_site_in_my_authorized_scope(site_id::text, country_code::text)
  )
  WITH CHECK (
    public.is_manager()
    AND public.is_country_in_my_authorized_scope(country_code::text)
    AND public.is_site_in_my_authorized_scope(site_id::text, country_code::text)
  );

DROP POLICY IF EXISTS staff_schedules_delete_scoped ON public.staff_schedules;
CREATE POLICY staff_schedules_delete_scoped
  ON public.staff_schedules
  FOR DELETE
  TO authenticated
  USING (
    public.is_manager()
    AND public.is_country_in_my_authorized_scope(country_code::text)
    AND public.is_site_in_my_authorized_scope(site_id::text, country_code::text)
  );

DROP POLICY IF EXISTS employees_insert ON public.employees;
CREATE POLICY employees_insert
  ON public.employees
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      public.get_my_role() = ANY (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae'
      ])
      AND (
        public.get_my_role() = 'group_ceo'
        OR role::text <> ALL (ARRAY[
          'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
          'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae'
        ])
      )
    )
    OR (
      public.get_my_role() = ANY (ARRAY[
        'country_managing_director', 'country_operations_director', 'country_finance_director',
        'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
        'country_technology_director', 'country_compliance_manager', 'hr_generalist'
      ])
      AND site_id IS NOT NULL
      AND public.is_site_in_my_authorized_scope(site_id::text)
      AND role::text <> ALL (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco',
        'group_cae', 'country_managing_director'
      ])
      AND (
        public.get_my_role() = 'country_managing_director'
        OR role::text <> ALL (ARRAY[
          'country_operations_director', 'country_finance_director', 'country_commercial_director',
          'country_supply_chain_director', 'country_hr_director', 'country_technology_director',
          'country_compliance_manager'
        ])
      )
    )
    OR (
      public.get_my_role() = ANY (ARRAY[
        'regional_operations_manager', 'area_operations_manager', 'regional_hr_manager',
        'regional_supply_chain_manager', 'regional_procurement_manager', 'regional_logistics_manager',
        'regional_finance_manager', 'regional_security_manager', 'regional_merchandising_manager',
        'regional_it_manager', 'regional_compliance_manager', 'vendor_relations_manager', 'cs_manager'
      ])
      AND site_id IS NOT NULL
      AND public.is_site_in_my_authorized_scope(site_id::text)
      AND (
        site_id IN (SELECT sites.id FROM public.sites WHERE sites.region_code = public.get_my_region_code())
        OR region_code = public.get_my_region_code()
      )
      AND role::text <> ALL (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco',
        'group_cae', 'country_managing_director', 'regional_operations_manager',
        'country_operations_director', 'country_finance_director', 'country_hr_director',
        'country_commercial_director', 'country_supply_chain_director',
        'country_technology_director', 'country_compliance_manager'
      ])
    )
    OR (
      public.is_manager()
      AND (site_id = public.get_my_site_id() OR public.get_my_site_id() IS NULL)
      AND role::text <> ALL (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco',
        'group_cae', 'country_managing_director', 'regional_operations_manager',
        'area_operations_manager', 'regional_hr_manager', 'country_operations_director',
        'country_finance_director', 'country_hr_director', 'country_commercial_director',
        'country_supply_chain_director', 'country_technology_director', 'country_compliance_manager'
      ])
    )
  );

DROP POLICY IF EXISTS employees_update ON public.employees;
CREATE POLICY employees_update
  ON public.employees
  FOR UPDATE
  TO authenticated
  USING (
    (
      public.normalize_role(public.get_my_role()) = ANY (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
        'country_managing_director', 'country_operations_director', 'country_finance_director',
        'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
        'country_technology_director', 'country_compliance_manager', 'hr_generalist',
        'vendor_relations_manager', 'cs_manager'
      ])
      AND public.is_site_in_my_authorized_scope(site_id::text)
    )
    OR (
      public.normalize_role(public.get_my_role()) = ANY (ARRAY[
        'regional_operations_manager', 'area_operations_manager', 'regional_hr_manager',
        'regional_finance_manager', 'regional_supply_chain_manager', 'regional_procurement_manager',
        'regional_logistics_manager', 'regional_security_manager', 'regional_merchandising_manager',
        'regional_it_manager', 'regional_compliance_manager', 'vendor_relations_manager', 'cs_manager'
      ])
      AND public.is_site_in_my_authorized_scope(site_id::text)
      AND (
        region_code = public.get_my_region_code()
        OR site_id IN (SELECT s.id FROM public.sites s WHERE s.region_code = public.get_my_region_code())
      )
      AND public.normalize_role(role::text) <> ALL (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco',
        'group_cae', 'country_managing_director', 'regional_operations_manager',
        'country_operations_director', 'country_finance_director', 'country_hr_director',
        'country_commercial_director', 'country_supply_chain_director',
        'country_technology_director', 'country_compliance_manager'
      ])
    )
    OR (id = (SELECT auth.uid()))
    OR (lower(email::text) = lower((SELECT auth.jwt() ->> 'email')))
  )
  WITH CHECK (
    (
      public.normalize_role(public.get_my_role()) = ANY (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae',
        'country_managing_director', 'country_operations_director', 'country_finance_director',
        'country_commercial_director', 'country_supply_chain_director', 'country_hr_director',
        'country_technology_director', 'country_compliance_manager', 'hr_generalist',
        'vendor_relations_manager', 'cs_manager'
      ])
      AND public.is_site_in_my_authorized_scope(site_id::text)
    )
    OR (
      public.normalize_role(public.get_my_role()) = ANY (ARRAY[
        'regional_operations_manager', 'area_operations_manager', 'regional_hr_manager',
        'regional_finance_manager', 'regional_supply_chain_manager', 'regional_procurement_manager',
        'regional_logistics_manager', 'regional_security_manager', 'regional_merchandising_manager',
        'regional_it_manager', 'regional_compliance_manager', 'vendor_relations_manager', 'cs_manager'
      ])
      AND public.is_site_in_my_authorized_scope(site_id::text)
      AND (
        region_code = public.get_my_region_code()
        OR site_id IN (SELECT s.id FROM public.sites s WHERE s.region_code = public.get_my_region_code())
      )
      AND public.normalize_role(role::text) <> ALL (ARRAY[
        'group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
        'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco',
        'group_cae', 'country_managing_director', 'regional_operations_manager',
        'country_operations_director', 'country_finance_director', 'country_hr_director',
        'country_commercial_director', 'country_supply_chain_director',
        'country_technology_director', 'country_compliance_manager'
      ])
    )
    OR (id = (SELECT auth.uid()))
    OR (lower(email::text) = lower((SELECT auth.jwt() ->> 'email')))
  );
