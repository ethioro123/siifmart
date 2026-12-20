-- Make Postgres authoritative for credential-handover hierarchy. The Edge
-- Function still performs the same early check, but cannot create an auth user
-- until this database check confirms the current employee records and ranks.

CREATE OR REPLACE FUNCTION private.is_employee_access_manager(p_role text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT p_role = ANY (ARRAY[
        'group_ceo','group_coo','group_cfo','group_cco','group_cmo','group_csco',
        'group_chro','group_cto','group_cio','group_clco','group_cae',
        'country_managing_director','country_operations_director','country_finance_director',
        'country_commercial_director','country_supply_chain_director','country_hr_director',
        'country_technology_director','country_compliance_manager',
        'regional_operations_manager','area_operations_manager','regional_supply_chain_manager',
        'regional_procurement_manager','regional_finance_manager','regional_merchandising_manager',
        'regional_hr_manager','regional_logistics_manager','regional_security_manager',
        'regional_it_manager','regional_compliance_manager','hr_generalist',
        'store_manager','warehouse_manager','warehouse_operations_manager','transport_fleet_manager',
        'inventory_manager','dispatch_supervisor','assistant_store_manager','vendor_relations_manager',
        'fleet_maintenance_supervisor','shift_supervisor','stock_control_supervisor',
        'receiving_supervisor','pos_supervisor','inventory_control_supervisor',
        'putaway_replenishment_supervisor','picking_supervisor','packing_supervisor',
        'returns_waste_supervisor','inbound_operations_supervisor','outbound_operations_supervisor',
        'cs_manager','receiving_team_leader','picking_team_leader','packing_team_leader',
        'dispatch_team_leader'
    ]::text[]);
$$;

REVOKE ALL ON FUNCTION private.is_employee_access_manager(text)
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.employee_access_hierarchy_allowed(
    p_actor_role text,
    p_employee_role text
) RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
    SELECT private.is_employee_access_manager(p_actor_role)
       AND private.recruitment_role_rank(p_employee_role) > 0
       AND private.recruitment_role_rank(p_actor_role)
           > private.recruitment_role_rank(p_employee_role);
$$;

REVOKE ALL ON FUNCTION private.employee_access_hierarchy_allowed(text, text)
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_employee_access_hierarchy(
    p_actor_id uuid,
    p_employee_id uuid,
    p_actor_role text,
    p_employee_role text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $$
DECLARE
    actor public.employees%ROWTYPE;
    target public.employees%ROWTYPE;
BEGIN
    IF coalesce(auth.role(), '') <> 'service_role' THEN
        RAISE EXCEPTION 'Server access required';
    END IF;

    SELECT * INTO actor
    FROM public.employees
    WHERE id = p_actor_id
    FOR SHARE;

    SELECT * INTO target
    FROM public.employees
    WHERE id = p_employee_id
    FOR SHARE;

    RETURN actor.id IS NOT NULL
       AND target.id IS NOT NULL
       AND actor.id <> target.id
       AND actor.status = 'Active'
       AND target.status = 'Active'
       AND actor.role = p_actor_role
       AND target.role = p_employee_role
       AND NOT coalesce(target.badges, '[]'::jsonb) @> '["No App Account"]'::jsonb
       AND private.employee_access_hierarchy_allowed(actor.role, target.role);
END;
$$;

REVOKE ALL ON FUNCTION public.validate_employee_access_hierarchy(uuid, uuid, text, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_employee_access_hierarchy(uuid, uuid, text, text)
TO service_role;

CREATE OR REPLACE FUNCTION public.record_employee_access_handover(
  p_actor_id uuid, p_employee_id uuid, p_country_code text,
  p_actor_role text, p_employee_role text, p_site_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $$
DECLARE
    actor public.employees%ROWTYPE;
    target public.employees%ROWTYPE;
    stamp timestamptz;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Server access required';
  END IF;

  SELECT * INTO actor FROM public.employees WHERE id = p_actor_id FOR SHARE;
  IF NOT FOUND
     OR actor.status IS DISTINCT FROM 'Active'
     OR actor.role IS DISTINCT FROM p_actor_role THEN
    RAISE EXCEPTION 'Actor changed';
  END IF;

  SELECT * INTO target FROM public.employees WHERE id = p_employee_id FOR UPDATE;
  IF NOT FOUND
     OR target.status IS DISTINCT FROM 'Active'
     OR target.role IS DISTINCT FROM p_employee_role
     OR target.site_id IS DISTINCT FROM p_site_id
     OR actor.id = target.id THEN
    RAISE EXCEPTION 'Employee changed';
  END IF;

  IF coalesce(target.badges, '[]'::jsonb) @> '["No App Account"]'::jsonb
     OR NOT private.employee_access_hierarchy_allowed(actor.role, target.role) THEN
    RAISE EXCEPTION 'Access denied by employee hierarchy' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
      SELECT 1 FROM public.sites
      WHERE id = target.site_id AND upper(country) = upper(p_country_code)
  ) THEN
    RAISE EXCEPTION 'Country scope changed';
  END IF;

  IF NOT EXISTS (
      SELECT 1 FROM auth.users
      WHERE id = target.id AND lower(email) = lower(target.email)
  ) THEN
    RAISE EXCEPTION 'Login identity is not verified';
  END IF;

  IF target.credentials_handed_over_at IS NOT NULL THEN
    RETURN jsonb_build_object(
        'employeeId', target.id,
        'handedOverAt', target.credentials_handed_over_at
    );
  END IF;

  stamp := clock_timestamp();
  UPDATE public.employees
  SET credentials_handed_over_at = stamp,
      credentials_handed_over_by = actor.name
  WHERE id = target.id;

  INSERT INTO public.system_logs(
      action, module, site_id, country_code, employee_id, user_name, details
  ) VALUES (
      'EMPLOYEE_ACCESS_HANDED_OVER', 'HR', target.site_id::text,
      upper(p_country_code), actor.id::text, actor.name,
      jsonb_build_object('employeeId', target.id, 'handedOverAt', stamp)::text
  );

  RETURN jsonb_build_object('employeeId', target.id, 'handedOverAt', stamp);
END;
$$;

REVOKE ALL ON FUNCTION public.record_employee_access_handover(uuid, uuid, text, text, text, uuid)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_employee_access_handover(uuid, uuid, text, text, text, uuid)
TO service_role;
