-- The weekly control document is server-managed. This explicit executive-only
-- read policy keeps RLS intentional even though direct table access is revoked.
CREATE POLICY sourcing_weeks_executive_read ON public.sourcing_weeks
FOR SELECT TO authenticated
USING (
  public.is_country_in_my_authorized_scope(country_code)
  AND public.normalize_role((SELECT role FROM public.employees WHERE id=(SELECT auth.uid())))
    IN ('group_ceo','group_cco','country_managing_director','country_commercial_director')
);
