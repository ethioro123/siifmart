BEGIN;

-- Keep the existing manager field as a display label for older clients.
-- A store has a named manager only when its roster has one eligible employee.
CREATE OR REPLACE FUNCTION private.derive_facility_manager_label()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.type = 'Store' THEN
    SELECT CASE WHEN count(*) = 1 THEN max(employee.name) END
    INTO NEW.manager
    FROM public.employees employee
    WHERE employee.site_id = NEW.id
      AND public.normalize_role(employee.role) = 'store_manager'
      AND employee.status = 'Active';
  ELSIF NEW.type IN ('Warehouse', 'Distribution Center') THEN
    SELECT employee.name INTO NEW.manager
    FROM public.employees employee
    WHERE employee.id = NEW.warehouse_manager_id
      AND employee.site_id = NEW.id
      AND employee.region_code IS NOT DISTINCT FROM NEW.region_code
      AND public.normalize_role(employee.role) = 'warehouse_manager'
      AND employee.status = 'Active';
  ELSIF NEW.type IN ('Administration', 'Administrative', 'Central Operations',
                     'Head Office', 'Headquarters', 'HQ') THEN
    NEW.manager := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.derive_facility_manager_label() FROM PUBLIC, anon, authenticated;
-- Run after guard_warehouse_manager_binding, which also writes the legacy label.
CREATE OR REPLACE TRIGGER zz_derive_facility_manager_label
BEFORE INSERT OR UPDATE OF manager, type, region_code, warehouse_manager_id ON public.sites
FOR EACH ROW EXECUTE FUNCTION private.derive_facility_manager_label();

CREATE OR REPLACE FUNCTION private.sync_facility_manager_label()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  old_store_id uuid;
  new_store_id uuid;
BEGIN
  IF TG_OP = 'UPDATE'
     AND ROW(OLD.site_id, OLD.role, OLD.status, OLD.name)
         IS NOT DISTINCT FROM ROW(NEW.site_id, NEW.role, NEW.status, NEW.name) THEN
    RETURN NULL;
  END IF;

  IF TG_OP <> 'INSERT' AND OLD.status = 'Active'
     AND public.normalize_role(OLD.role) = 'store_manager' THEN
    old_store_id := OLD.site_id;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.status = 'Active'
     AND public.normalize_role(NEW.role) = 'store_manager' THEN
    new_store_id := NEW.site_id;
  END IF;

  -- Lock affected stores in a stable order before recalculating on a move.
  IF old_store_id IS NOT NULL OR new_store_id IS NOT NULL THEN
    PERFORM 1 FROM public.sites site
    WHERE site.id IN (old_store_id, new_store_id) AND site.type = 'Store'
    ORDER BY site.id FOR NO KEY UPDATE;

    UPDATE public.sites site SET manager = NULL
    WHERE site.id IN (old_store_id, new_store_id) AND site.type = 'Store';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.name IS DISTINCT FROM OLD.name
     AND public.normalize_role(NEW.role) = 'warehouse_manager' THEN
    UPDATE public.sites site SET manager = NULL
    WHERE site.warehouse_manager_id = NEW.id;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_facility_manager_label() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER sync_facility_manager_label
AFTER INSERT OR UPDATE OF site_id, role, status, name OR DELETE ON public.employees
FOR EACH ROW EXECUTE FUNCTION private.sync_facility_manager_label();

UPDATE public.sites site SET manager = NULL
WHERE (site.type = 'Store' AND (site.manager IS NOT NULL OR EXISTS (
    SELECT 1 FROM public.employees employee
    WHERE employee.site_id = site.id AND employee.status = 'Active'
      AND public.normalize_role(employee.role) = 'store_manager'
  )))
  OR (site.type IN ('Warehouse', 'Distribution Center')
    AND (site.manager IS NOT NULL OR site.warehouse_manager_id IS NOT NULL))
  OR (site.type IN ('Administration', 'Administrative', 'Central Operations',
                    'Head Office', 'Headquarters', 'HQ') AND site.manager IS NOT NULL);

COMMIT;
