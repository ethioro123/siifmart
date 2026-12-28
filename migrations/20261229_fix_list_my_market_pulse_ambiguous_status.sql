-- Fix ERROR 42702 (column reference "status" is ambiguous) in private.list_my_market_pulse
-- where the RETURNS TABLE(..., status text) OUT parameter collided with unqualified status on public.employees.

BEGIN;

CREATE OR REPLACE FUNCTION private.list_my_market_pulse(p_limit integer, p_offset integer)
RETURNS TABLE(
  assignment_id uuid,
  product_master_id uuid,
  sku text,
  product_name text,
  brand text,
  unit text,
  size text,
  pack_quantity numeric,
  due_at timestamp with time zone,
  status text
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor public.employees%ROWTYPE;
BEGIN
  SELECT e.* INTO actor
  FROM public.employees e
  WHERE e.id = (SELECT auth.uid())
    AND lower(coalesce(e.status, 'active')) = 'active';

  IF actor.id IS NULL OR public.normalize_role(actor.role) NOT IN (
    'store_manager', 'area_operations_manager', 'regional_operations_manager',
    'country_operations_director', 'country_managing_director', 'group_ceo'
  ) THEN
    RAISE EXCEPTION 'Store management access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT a.id, p.id, p.sku, p.name::text, p.brand, p.unit, p.size, p.pack_quantity, a.due_at, a.status
  FROM public.market_pulse_assignments a
  JOIN public.product_master p ON p.id = a.product_master_id
  WHERE a.site_id = actor.site_id
  ORDER BY a.due_at, a.id
  LIMIT least(greatest(p_limit, 1), 25)
  OFFSET greatest(p_offset, 0);
END;
$$;

REVOKE ALL ON FUNCTION private.list_my_market_pulse(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.list_my_market_pulse(integer, integer) TO authenticated;

COMMIT;
