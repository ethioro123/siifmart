-- Harden Sales History RLS policies:
-- 1. sale_items_read: enforce authorized site/country scope (fixes is_admin()
--    cross-country leak and unlocks multi-site managers/directors/auditors).
-- 2. sales_update: remove country_code IS NULL bypass for is_admin() and align
--    scope to is_site_in_my_authorized_scope.
-- 3. stock_movements_read_scoped: allow Group CEO to read Kenya stock movements
--    when switched to KE while keeping non-CEO roles scoped to site/country.

DROP POLICY IF EXISTS sale_items_read ON public.sale_items;
CREATE POLICY sale_items_read
  ON public.sale_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sales s
      WHERE s.id = sale_items.sale_id
        AND public.is_site_in_my_authorized_scope(s.site_id::text, s.country_code::text)
    )
  );

DROP POLICY IF EXISTS sales_update ON public.sales;
CREATE POLICY sales_update
  ON public.sales
  FOR UPDATE
  TO authenticated
  USING (
    public.is_ceo()
    OR (
      (public.is_admin() OR public.is_manager())
      AND public.is_site_in_my_authorized_scope(site_id::text, country_code::text)
    )
  )
  WITH CHECK (
    public.is_ceo()
    OR (
      (public.is_admin() OR public.is_manager())
      AND public.is_site_in_my_authorized_scope(site_id::text, country_code::text)
    )
  );

DROP POLICY IF EXISTS stock_movements_read_scoped ON public.stock_movements;
CREATE POLICY stock_movements_read_scoped
  ON public.stock_movements
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sites s
      WHERE s.id = stock_movements.site_id
        AND public.is_site_in_my_authorized_scope(s.id::text, s.country::text)
    )
  );
