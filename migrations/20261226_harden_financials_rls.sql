-- Harden Financials RLS policies:
-- 1. invoice_items: replace raw auth.jwt()->>'role' checks and country-wide fallback
--    with get_my_role() finance role allowlists + private.finance_site_scope().
-- 2. expenses / payroll_runs: move SELECT/UPDATE policies from TO public to TO authenticated.
-- 3. ar_invoices / customer_credit_limits: grant credit_control_officer access matching UI.

DROP POLICY IF EXISTS invoice_items_select ON public.invoice_items;
CREATE POLICY invoice_items_select
  ON public.invoice_items
  FOR SELECT
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'treasury_officer',
      'country_commercial_director', 'vendor_relations_manager', 'auditor',
      'country_compliance_manager'
    ])
    AND EXISTS (
      SELECT 1
      FROM public.vendor_invoices vi
      WHERE vi.id = invoice_items.invoice_id
        AND private.finance_site_scope(vi.site_id, vi.country_code::text)
    )
  );

DROP POLICY IF EXISTS invoice_items_insert ON public.invoice_items;
CREATE POLICY invoice_items_insert
  ON public.invoice_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'treasury_officer',
      'country_commercial_director', 'vendor_relations_manager'
    ])
    AND EXISTS (
      SELECT 1
      FROM public.vendor_invoices vi
      WHERE vi.id = invoice_items.invoice_id
        AND private.finance_site_scope(vi.site_id, vi.country_code::text)
        AND (
          lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
            'group_ceo', 'country_managing_director', 'country_finance_director',
            'cfo', 'regional_finance_manager'
          ])
          OR vi.status::text = ANY (ARRAY['Draft', 'Pending_Approval'])
        )
    )
  );

DROP POLICY IF EXISTS invoice_items_update ON public.invoice_items;
CREATE POLICY invoice_items_update
  ON public.invoice_items
  FOR UPDATE
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'treasury_officer',
      'country_commercial_director', 'vendor_relations_manager'
    ])
    AND EXISTS (
      SELECT 1
      FROM public.vendor_invoices vi
      WHERE vi.id = invoice_items.invoice_id
        AND private.finance_site_scope(vi.site_id, vi.country_code::text)
        AND (
          lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
            'group_ceo', 'country_managing_director', 'country_finance_director',
            'cfo', 'regional_finance_manager'
          ])
          OR vi.status::text = ANY (ARRAY['Draft', 'Pending_Approval'])
        )
    )
  )
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'treasury_officer',
      'country_commercial_director', 'vendor_relations_manager'
    ])
    AND EXISTS (
      SELECT 1
      FROM public.vendor_invoices vi
      WHERE vi.id = invoice_items.invoice_id
        AND private.finance_site_scope(vi.site_id, vi.country_code::text)
        AND (
          lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
            'group_ceo', 'country_managing_director', 'country_finance_director',
            'cfo', 'regional_finance_manager'
          ])
          OR vi.status::text = ANY (ARRAY['Draft', 'Pending_Approval'])
        )
    )
  );

DROP POLICY IF EXISTS invoice_items_delete ON public.invoice_items;
CREATE POLICY invoice_items_delete
  ON public.invoice_items
  FOR DELETE
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo'
    ])
    AND EXISTS (
      SELECT 1
      FROM public.vendor_invoices vi
      WHERE vi.id = invoice_items.invoice_id
        AND private.finance_site_scope(vi.site_id, vi.country_code::text)
    )
  );

DROP POLICY IF EXISTS expenses_read_finance ON public.expenses;
CREATE POLICY expenses_read_finance
  ON public.expenses
  FOR SELECT
  TO authenticated
  USING (
    (
      public.is_manager()
      OR lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
        'cfo', 'regional_finance_manager', 'accountant', 'treasury_officer',
        'tax_compliance_officer', 'credit_control_officer', 'payroll_specialist',
        'auditor', 'country_compliance_manager'
      ])
    )
    AND private.finance_site_scope(site_id::text, country_code::text)
  );

DROP POLICY IF EXISTS expenses_update_lead ON public.expenses;
CREATE POLICY expenses_update_lead
  ON public.expenses
  FOR UPDATE
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'group_cfo', 'country_managing_director', 'country_finance_director',
      'country_operations_director', 'cfo', 'regional_finance_manager',
      'regional_operations_manager', 'area_operations_manager'
    ])
    AND private.finance_site_scope(site_id::text, country_code::text)
  )
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'group_cfo', 'country_managing_director', 'country_finance_director',
      'country_operations_director', 'cfo', 'regional_finance_manager',
      'regional_operations_manager', 'area_operations_manager'
    ])
    AND private.finance_site_scope(site_id::text, country_code::text)
  );

DROP POLICY IF EXISTS payroll_runs_read_hr_support ON public.payroll_runs;
CREATE POLICY payroll_runs_read_hr_support
  ON public.payroll_runs
  FOR SELECT
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'regional_hr_manager', 'hr_generalist', 'country_hr_director',
      'payroll_specialist', 'regional_operations_manager', 'area_operations_manager'
    ])
    AND private.hr_site_scope(site_id, country_code::text)
  );

DROP POLICY IF EXISTS ar_invoices_read_finance ON public.ar_invoices;
CREATE POLICY ar_invoices_read_finance
  ON public.ar_invoices
  FOR SELECT
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'treasury_officer', 'accounts_payable',
      'credit_control_officer', 'auditor', 'country_compliance_manager',
      'country_commercial_director'
    ])
    AND private.finance_site_scope(site_id, country_code::text)
  );

DROP POLICY IF EXISTS ar_invoices_insert_finance ON public.ar_invoices;
CREATE POLICY ar_invoices_insert_finance
  ON public.ar_invoices
  FOR INSERT
  TO authenticated
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'accounts_payable',
      'credit_control_officer'
    ])
    AND private.finance_site_scope(site_id, country_code::text)
  );

DROP POLICY IF EXISTS ar_invoices_update_finance ON public.ar_invoices;
CREATE POLICY ar_invoices_update_finance
  ON public.ar_invoices
  FOR UPDATE
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'accounts_payable',
      'credit_control_officer'
    ])
    AND private.finance_site_scope(site_id, country_code::text)
  )
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'regional_finance_manager', 'accountant', 'accounts_payable',
      'credit_control_officer'
    ])
    AND private.finance_site_scope(site_id, country_code::text)
  );

DROP POLICY IF EXISTS credit_limits_read_finance ON public.customer_credit_limits;
CREATE POLICY credit_limits_read_finance
  ON public.customer_credit_limits
  FOR SELECT
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'credit_controller', 'credit_control_officer', 'accountant'
    ])
    AND public.is_country_in_my_authorized_scope(country_code::text)
    AND (
      lower(COALESCE(public.get_my_role(), '')) <> 'accountant'
      OR private.finance_hq_scope(country_code::text)
    )
  );

DROP POLICY IF EXISTS credit_limits_write_finance ON public.customer_credit_limits;
CREATE POLICY credit_limits_write_finance
  ON public.customer_credit_limits
  FOR ALL
  TO authenticated
  USING (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'credit_controller', 'credit_control_officer'
    ])
    AND public.is_country_in_my_authorized_scope(country_code::text)
  )
  WITH CHECK (
    lower(COALESCE(public.get_my_role(), '')) = ANY (ARRAY[
      'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
      'credit_controller', 'credit_control_officer'
    ])
    AND public.is_country_in_my_authorized_scope(country_code::text)
  );
