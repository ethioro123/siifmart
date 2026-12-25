-- Align purchase_requisitions INSERT RLS policy and trigger with direct-to-store
-- procurement (Store, Warehouse, Distribution Center; Active only) and allow
-- Group CEO to submit cross-country requests when switched to another country.

BEGIN;

DROP POLICY IF EXISTS purchase_requisitions_submit_scoped ON public.purchase_requisitions;
CREATE POLICY purchase_requisitions_submit_scoped
  ON public.purchase_requisitions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    requester_employee_id = (SELECT auth.uid())
    AND status = 'Submitted'::text
    AND reviewed_by_employee_id IS NULL
    AND reviewed_at IS NULL
    AND purchase_order_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.employees actor
      JOIN public.sites home ON home.id = actor.site_id
      JOIN public.sites destination ON destination.id = purchase_requisitions.destination_site_id
      WHERE actor.id = (SELECT auth.uid())
        AND COALESCE(lower((actor.status)::text), 'active'::text) = 'active'::text
        AND actor.site_id = purchase_requisitions.requester_site_id
        AND lower(COALESCE((destination.status)::text, 'active'::text)) = 'active'::text
        AND (destination.type)::text = ANY (ARRAY['Store'::text, 'Warehouse'::text, 'Distribution Center'::text])
        AND upper((destination.country)::text) = upper(purchase_requisitions.country_code)
        AND (
          public.normalize_role((actor.role)::text) = 'group_ceo'::text
          OR (
            upper((home.country)::text) = upper(purchase_requisitions.country_code)
            AND (
              actor.region_code IS NULL
              OR destination.region_code IS NULL
              OR actor.region_code = destination.region_code
            )
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION private.guard_purchase_requisition_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor public.employees%ROWTYPE;
    v_home public.sites%ROWTYPE;
    v_destination public.sites%ROWTYPE;
BEGIN
    SELECT * INTO v_actor FROM public.employees
     WHERE id = (SELECT auth.uid()) AND COALESCE(lower(status), 'active') = 'active';
    SELECT * INTO v_home FROM public.sites WHERE id = v_actor.site_id;
    SELECT * INTO v_destination FROM public.sites WHERE id = NEW.destination_site_id;
    IF v_actor.id IS NULL
       OR v_actor.site_id IS DISTINCT FROM NEW.requester_site_id
       OR v_destination.id IS NULL
       OR v_destination.type NOT IN ('Store', 'Warehouse', 'Distribution Center')
       OR lower(coalesce(v_destination.status, 'active')) <> 'active'
       OR (
           public.normalize_role(v_actor.role::text) <> 'group_ceo'
           AND (
               upper(v_home.country) IS DISTINCT FROM upper(v_destination.country)
               OR (
                   v_actor.region_code IS NOT NULL
                   AND v_destination.region_code IS NOT NULL
                   AND v_actor.region_code IS DISTINCT FROM v_destination.region_code
               )
           )
       ) THEN
        RAISE EXCEPTION 'Purchase request destination is outside your authorized country or region' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(NEW.items) <> 'array' OR jsonb_array_length(NEW.items) = 0
       OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(NEW.items) item
            WHERE length(btrim(coalesce(item->>'product_name', ''))) = 0
               OR coalesce(item->>'quantity', '') !~ '^[1-9][0-9]*$'
               OR (item ? 'unit_cost' AND coalesce(item->>'unit_cost', '') <> ''
                   AND coalesce(item->>'unit_cost', '') !~ '^[0-9]+(\.[0-9]{1,2})?$')
       ) THEN
        RAISE EXCEPTION 'Purchase request items are invalid' USING ERRCODE = '22023';
    END IF;
    NEW.requester_employee_id := v_actor.id;
    NEW.requester_name := v_actor.name;
    NEW.country_code := upper(v_destination.country);
    NEW.region_code := v_destination.region_code;
    NEW.currency := CASE upper(v_destination.country) WHEN 'KE' THEN 'KES' ELSE 'ETB' END;
    NEW.estimated_total := (
      SELECT COALESCE(sum((item->>'quantity')::numeric * COALESCE(NULLIF(item->>'unit_cost', '')::numeric, 0)), 0)
        FROM jsonb_array_elements(NEW.items) item
    );
    RETURN NEW;
END;
$function$;

COMMIT;
