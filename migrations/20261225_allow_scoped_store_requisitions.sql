BEGIN;

-- Store Managers may submit scoped requests. Existing review policies still approve them.
CREATE OR REPLACE FUNCTION private.bind_store_requisition_requester()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF public.get_my_role() = 'store_manager' THEN
        SELECT employee.name INTO NEW.requested_by
        FROM public.employees employee WHERE employee.id = auth.uid();
        NEW.requested_by_role := 'store_manager';
        NEW.status := 'pending_hq_approval';
        NEW.approved_by := NULL;
        NEW.approved_at := NULL;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.bind_store_requisition_requester() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER bind_store_requisition_requester
BEFORE INSERT ON public.job_requisitions
FOR EACH ROW EXECUTE FUNCTION private.bind_store_requisition_requester();

CREATE POLICY store_manager_requisition_submit ON public.job_requisitions
FOR INSERT TO authenticated
WITH CHECK (
    (SELECT public.get_my_role()) = 'store_manager'
    AND site_id = (SELECT public.get_my_site_id())::text
    AND public.is_site_in_my_authorized_scope(site_id, country_code)
    AND status = 'pending_hq_approval'
    AND approved_by IS NULL AND approved_at IS NULL
);

CREATE POLICY store_manager_requisition_read_own ON public.job_requisitions
FOR SELECT TO authenticated
USING (
    (SELECT public.get_my_role()) = 'store_manager'
    AND site_id = (SELECT public.get_my_site_id())::text
    AND public.is_site_in_my_authorized_scope(site_id, country_code)
    AND requested_by_role = 'store_manager'
    AND requested_by = (SELECT employee.name FROM public.employees employee WHERE employee.id = (SELECT auth.uid()))
);

COMMIT;
