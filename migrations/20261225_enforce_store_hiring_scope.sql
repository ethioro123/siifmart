BEGIN;

CREATE OR REPLACE FUNCTION private.guard_store_hiring_scope()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    actor_role text;
    actor_site uuid;
    target_role text := public.normalize_role(NEW.role);
    frontline_roles constant text[] := ARRAY[
        'cashier', 'store_associate', 'sales_associate', 'stock_clerk',
        'merchandiser', 'returns_clerk', 'customer_service'
    ];
    supervisor_roles constant text[] := ARRAY[
        'assistant_store_manager', 'shift_supervisor', 'pos_supervisor', 'stock_control_supervisor'
    ];
BEGIN
    SELECT public.normalize_role(employee.role), employee.site_id INTO actor_role, actor_site
    FROM public.employees employee
    WHERE employee.id = auth.uid() AND employee.status = 'Active';

    IF actor_role IS NULL OR actor_role NOT IN ('store_manager', 'assistant_store_manager') THEN
        RETURN NEW;
    END IF;

    IF actor_site IS NULL OR NEW.site_id::text IS DISTINCT FROM actor_site::text
       OR NOT EXISTS (
           SELECT 1 FROM public.sites site
           WHERE site.id = actor_site AND site.type = 'Store' AND site.status = 'Active'
       ) THEN
        RAISE EXCEPTION 'Store hiring is limited to your assigned active store' USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.site_id::text IS DISTINCT FROM actor_site::text THEN
        RAISE EXCEPTION 'Store hiring is limited to your assigned active store' USING ERRCODE = '42501';
    END IF;

    IF NOT (coalesce(target_role = ANY(frontline_roles), false)
        OR (actor_role = 'store_manager' AND coalesce(target_role = ANY(supervisor_roles), false))) THEN
        RAISE EXCEPTION 'You may hire only subordinate retail roles within your authority' USING ERRCODE = '42501';
    END IF;

    IF TG_TABLE_NAME = 'job_candidates' THEN
        IF NEW.requisition_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.job_requisitions requisition
            WHERE requisition.id = NEW.requisition_id
              AND requisition.site_id = NEW.site_id
              AND public.normalize_role(requisition.role) = target_role
        ) THEN
            RAISE EXCEPTION 'Candidate role and workplace must match the requisition' USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_store_hiring_scope() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER zz_guard_store_hiring_scope
BEFORE INSERT ON public.employees FOR EACH ROW EXECUTE FUNCTION private.guard_store_hiring_scope();

CREATE OR REPLACE TRIGGER zz_guard_store_hiring_scope
BEFORE INSERT OR UPDATE ON public.job_requisitions FOR EACH ROW EXECUTE FUNCTION private.guard_store_hiring_scope();

CREATE OR REPLACE TRIGGER zz_guard_store_hiring_scope
BEFORE INSERT OR UPDATE ON public.job_candidates FOR EACH ROW EXECUTE FUNCTION private.guard_store_hiring_scope();

COMMIT;
