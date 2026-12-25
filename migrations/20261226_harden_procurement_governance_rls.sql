-- Harden RLS policies for procurement governance tables and purchase_orders.
-- Ensures strict multi-country isolation, removes legacy unscoped UPDATE bypass,
-- grants Group CEO cross-country visibility on customs declarations and vendor
-- contracts, deduplicates role arrays, and restricts purchase_orders SELECT/UPDATE
-- policies to the authenticated role.

BEGIN;

-- 1. vendor_scorecards: enforce country scope + role on INSERT and UPDATE.
DROP POLICY IF EXISTS scorecards_insert ON public.vendor_scorecards;
CREATE POLICY scorecards_insert
  ON public.vendor_scorecards
  FOR INSERT
  TO authenticated
  WITH CHECK (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'vendor_relations_manager'::text
    ])
    AND public.is_country_in_my_authorized_scope((country_code)::text)
  );

DROP POLICY IF EXISTS scorecards_update ON public.vendor_scorecards;
CREATE POLICY scorecards_update
  ON public.vendor_scorecards
  FOR UPDATE
  TO authenticated
  USING (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'vendor_relations_manager'::text
    ])
    AND public.is_country_in_my_authorized_scope((country_code)::text)
  )
  WITH CHECK (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'vendor_relations_manager'::text
    ])
    AND public.is_country_in_my_authorized_scope((country_code)::text)
  );

-- 2. inbound_qc_inspections: drop legacy unscoped permissive UPDATE policy and
--    deduplicate role list on qc_inspections_update_scoped.
DROP POLICY IF EXISTS qc_inspections_update ON public.inbound_qc_inspections;

DROP POLICY IF EXISTS qc_inspections_update_scoped ON public.inbound_qc_inspections;
CREATE POLICY qc_inspections_update_scoped
  ON public.inbound_qc_inspections
  FOR UPDATE
  TO authenticated
  USING (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'inbound_qc_inspector'::text,
      'warehouse_manager'::text,
      'inventory_manager'::text
    ])
    AND public.is_site_in_my_authorized_scope((site_id)::text, (country_code)::text)
  )
  WITH CHECK (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'inbound_qc_inspector'::text,
      'warehouse_manager'::text,
      'inventory_manager'::text
    ])
    AND public.is_site_in_my_authorized_scope((site_id)::text, (country_code)::text)
  );

-- 3. customs_declarations: use is_country_in_my_authorized_scope so Group CEO
--    has authorized cross-country access while non-CEO staff stay country-locked.
DROP POLICY IF EXISTS customs_select_scoped ON public.customs_declarations;
CREATE POLICY customs_select_scoped
  ON public.customs_declarations
  FOR SELECT
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'customs_import_specialist'::text,
      'country_commercial_director'::text,
      'country_supply_chain_director'::text
    ])
  );

DROP POLICY IF EXISTS customs_insert_scoped ON public.customs_declarations;
CREATE POLICY customs_insert_scoped
  ON public.customs_declarations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'customs_import_specialist'::text,
      'country_commercial_director'::text,
      'country_supply_chain_director'::text
    ])
  );

DROP POLICY IF EXISTS customs_update_scoped ON public.customs_declarations;
CREATE POLICY customs_update_scoped
  ON public.customs_declarations
  FOR UPDATE
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'customs_import_specialist'::text,
      'country_commercial_director'::text,
      'country_supply_chain_director'::text
    ])
  )
  WITH CHECK (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'customs_import_specialist'::text,
      'country_commercial_director'::text,
      'country_supply_chain_director'::text
    ])
  );

-- 4. vendor_contracts: use is_country_in_my_authorized_scope so Group CEO has
--    authorized cross-country access while non-CEO staff stay country-locked.
DROP POLICY IF EXISTS contracts_select_scoped ON public.vendor_contracts;
CREATE POLICY contracts_select_scoped
  ON public.vendor_contracts
  FOR SELECT
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'vendor_relations_manager'::text,
      'country_finance_director'::text
    ])
  );

DROP POLICY IF EXISTS contracts_insert_scoped ON public.vendor_contracts;
CREATE POLICY contracts_insert_scoped
  ON public.vendor_contracts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'vendor_relations_manager'::text,
      'country_finance_director'::text
    ])
  );

DROP POLICY IF EXISTS contracts_update_scoped ON public.vendor_contracts;
CREATE POLICY contracts_update_scoped
  ON public.vendor_contracts
  FOR UPDATE
  TO authenticated
  USING (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'vendor_relations_manager'::text,
      'country_finance_director'::text
    ])
  )
  WITH CHECK (
    public.is_country_in_my_authorized_scope((country_code)::text)
    AND lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'vendor_relations_manager'::text,
      'country_finance_director'::text
    ])
  );

-- 5. purchase_orders: restrict SELECT and UPDATE policies from public to authenticated.
DROP POLICY IF EXISTS po_zero_trust_select ON public.purchase_orders;
CREATE POLICY po_zero_trust_select
  ON public.purchase_orders
  FOR SELECT
  TO authenticated
  USING (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'country_supply_chain_director'::text,
      'country_operations_director'::text,
      'country_finance_director'::text,
      'country_compliance_manager'::text,
      'auditor'::text,
      'regional_operations_manager'::text,
      'area_operations_manager'::text,
      'regional_supply_chain_manager'::text,
      'regional_procurement_manager'::text,
      'regional_logistics_manager'::text,
      'regional_finance_manager'::text,
      'buyer'::text,
      'vendor_relations_manager'::text,
      'demand_planner'::text,
      'customs_import_specialist'::text,
      'inbound_qc_inspector'::text,
      'replenishment_planner'::text,
      'warehouse_manager'::text,
      'receiver'::text,
      'inventory_specialist'::text
    ])
    AND private.procurement_site_scope((site_id)::text, (country_code)::text)
  );

DROP POLICY IF EXISTS po_zero_trust_update ON public.purchase_orders;
CREATE POLICY po_zero_trust_update
  ON public.purchase_orders
  FOR UPDATE
  TO authenticated
  USING (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'country_supply_chain_director'::text,
      'country_operations_director'::text,
      'regional_operations_manager'::text,
      'area_operations_manager'::text,
      'regional_supply_chain_manager'::text,
      'regional_procurement_manager'::text,
      'regional_logistics_manager'::text,
      'buyer'::text,
      'demand_planner'::text,
      'inbound_qc_inspector'::text,
      'replenishment_planner'::text,
      'warehouse_manager'::text,
      'receiver'::text,
      'inventory_specialist'::text
    ])
    AND private.procurement_site_scope((site_id)::text, (country_code)::text)
  )
  WITH CHECK (
    lower(public.get_my_role()) = ANY (ARRAY[
      'group_ceo'::text,
      'country_managing_director'::text,
      'country_commercial_director'::text,
      'country_supply_chain_director'::text,
      'country_operations_director'::text,
      'regional_operations_manager'::text,
      'area_operations_manager'::text,
      'regional_supply_chain_manager'::text,
      'regional_procurement_manager'::text,
      'regional_logistics_manager'::text,
      'buyer'::text,
      'demand_planner'::text,
      'inbound_qc_inspector'::text,
      'replenishment_planner'::text,
      'warehouse_manager'::text,
      'receiver'::text,
      'inventory_specialist'::text
    ])
    AND private.procurement_site_scope((site_id)::text, (country_code)::text)
  );

COMMIT;
