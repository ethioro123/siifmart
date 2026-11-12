-- Item 4: Atomic discount redemption, mandatory customer check for per_customer_limit,
-- whole-number discount rounding, country-scoped RLS write policies, and per-customer lookup RPC.

-- 1. Harden increment_discount_usage with active status, date window, country scope, and atomic usage_limit guard.
CREATE OR REPLACE FUNCTION public.increment_discount_usage(code_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_role text;
  v_country text;
BEGIN
  IF auth.role() NOT IN ('authenticated', 'service_role') THEN
    RAISE EXCEPTION 'Authenticated session required';
  END IF;

  IF auth.role() = 'authenticated' THEN
    v_role := lower(COALESCE(public.get_my_role(), ''));
    v_country := upper(COALESCE(public.get_my_country_code(), ''));
  END IF;

  UPDATE public.discount_codes
  SET usage_count = COALESCE(usage_count, 0) + 1,
      updated_at = timezone('utc'::text, now())
  WHERE id = code_id
    AND lower(COALESCE(status, '')) = 'active'
    AND valid_from <= now()
    AND valid_until >= now()
    AND (usage_limit IS NULL OR COALESCE(usage_count, 0) < usage_limit)
    AND (
      auth.role() <> 'authenticated'
      OR v_role = 'group_ceo'
      OR upper(COALESCE(country_code, '')) = v_country
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Discount code is inactive, expired, out of country scope, or at usage limit';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.increment_discount_usage(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_discount_usage(text) TO authenticated, service_role;

-- 2. Add country-scoped RPC to count prior non-cancelled redemptions for a specific customer across all branches.
CREATE OR REPLACE FUNCTION public.get_customer_discount_redemptions(
  p_discount_id text,
  p_customer_id uuid
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_role text;
  v_country text;
  v_code_country text;
  v_count integer := 0;
BEGIN
  IF auth.role() NOT IN ('authenticated', 'service_role') THEN
    RAISE EXCEPTION 'Authenticated session required';
  END IF;

  IF p_discount_id IS NULL OR p_customer_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT upper(COALESCE(d.country_code, ''))
    INTO v_code_country
  FROM public.discount_codes d
  WHERE d.id = p_discount_id;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF auth.role() = 'authenticated' THEN
    v_role := lower(COALESCE(public.get_my_role(), ''));
    v_country := upper(COALESCE(public.get_my_country_code(), ''));
    IF v_role <> 'group_ceo' AND v_code_country <> v_country THEN
      RAISE EXCEPTION 'Discount code is outside the authenticated country scope';
    END IF;
  END IF;

  SELECT count(*)::integer
    INTO v_count
  FROM public.sales s
  WHERE s.discount_code_id = p_discount_id
    AND s.customer_id = p_customer_id
    AND COALESCE(s.status, 'Completed') <> 'Cancelled';

  RETURN COALESCE(v_count, 0);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_customer_discount_redemptions(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_customer_discount_redemptions(text, uuid) TO authenticated, service_role;

-- 3. Tighten discount_codes write RLS policies to enforce country isolation for non-CEO roles.
DROP POLICY IF EXISTS discount_codes_insert_policy ON public.discount_codes;
CREATE POLICY discount_codes_insert_policy ON public.discount_codes
  FOR INSERT TO authenticated
  WITH CHECK (
    (COALESCE(((SELECT auth.jwt()) ->> 'role'::text), ''::text) = ANY (ARRAY['group_ceo'::text, 'country_managing_director'::text, 'country_finance_director'::text, 'country_operations_director'::text]))
    AND (
      lower(COALESCE(public.get_my_role(), '')) = 'group_ceo'
      OR upper(COALESCE(country_code, '')) = upper(COALESCE(public.get_my_country_code(), ''))
    )
  );

DROP POLICY IF EXISTS discount_codes_update_policy ON public.discount_codes;
CREATE POLICY discount_codes_update_policy ON public.discount_codes
  FOR UPDATE TO authenticated
  USING (
    (COALESCE(((SELECT auth.jwt()) ->> 'role'::text), ''::text) = ANY (ARRAY['group_ceo'::text, 'country_managing_director'::text, 'country_finance_director'::text, 'country_operations_director'::text]))
    AND (
      lower(COALESCE(public.get_my_role(), '')) = 'group_ceo'
      OR upper(COALESCE(country_code, '')) = upper(COALESCE(public.get_my_country_code(), ''))
    )
  )
  WITH CHECK (
    (COALESCE(((SELECT auth.jwt()) ->> 'role'::text), ''::text) = ANY (ARRAY['group_ceo'::text, 'country_managing_director'::text, 'country_finance_director'::text, 'country_operations_director'::text]))
    AND (
      lower(COALESCE(public.get_my_role(), '')) = 'group_ceo'
      OR upper(COALESCE(country_code, '')) = upper(COALESCE(public.get_my_country_code(), ''))
    )
  );

DROP POLICY IF EXISTS discount_codes_delete_policy ON public.discount_codes;
CREATE POLICY discount_codes_delete_policy ON public.discount_codes
  FOR DELETE TO authenticated
  USING (
    (COALESCE(((SELECT auth.jwt()) ->> 'role'::text), ''::text) = ANY (ARRAY['group_ceo'::text, 'country_managing_director'::text]))
    AND (
      lower(COALESCE(public.get_my_role(), '')) = 'group_ceo'
      OR upper(COALESCE(country_code, '')) = upper(COALESCE(public.get_my_country_code(), ''))
    )
  );

-- 4. Patch create_pos_sale_atomic discount validation/rounding block while preserving environment-specific bodies.
DO $migration$
DECLARE
  v_def text;
  v_old_block text := $old$    IF v_discount.per_customer_limit IS NOT NULL AND NULLIF(p_sale->>'customer_id','') IS NOT NULL THEN
      SELECT count(*) INTO v_customer_discount_uses
      FROM public.sales s
      WHERE s.discount_code_id = v_discount_id
        AND s.customer_id = (p_sale->>'customer_id')::uuid;
      IF v_customer_discount_uses >= v_discount.per_customer_limit THEN
        RAISE EXCEPTION 'Discount code usage limit reached for this customer';
      END IF;
    END IF;
    IF upper(v_discount.type) = 'FIXED' THEN
      v_discount_amount := v_discount.value;
    ELSIF upper(v_discount.type) IN ('PERCENT','PERCENTAGE') THEN
      IF v_discount.value < 0 OR v_discount.value > 100 THEN
        RAISE EXCEPTION 'Discount percentage is invalid';
      END IF;
      v_discount_amount := v_subtotal * v_discount.value / 100;
    ELSE
      RAISE EXCEPTION 'Discount type is invalid';
    END IF;
    IF v_discount.max_discount_amount IS NOT NULL THEN
      v_discount_amount := LEAST(v_discount_amount, v_discount.max_discount_amount);
    END IF;
    v_discount_amount := LEAST(GREATEST(v_discount_amount,0),v_subtotal);
    UPDATE public.discount_codes
    SET usage_count = COALESCE(usage_count,0) + 1, updated_at = now()
    WHERE id = v_discount_id;$old$;
  v_new_block text := $new$    IF v_discount.per_customer_limit IS NOT NULL THEN
      IF NULLIF(p_sale->>'customer_id','') IS NULL THEN
        RAISE EXCEPTION 'Customer selection is required for this discount code';
      END IF;
      SELECT count(*) INTO v_customer_discount_uses
      FROM public.sales s
      WHERE s.discount_code_id = v_discount_id
        AND s.customer_id = (p_sale->>'customer_id')::uuid
        AND COALESCE(s.status, 'Completed') <> 'Cancelled';
      IF v_customer_discount_uses >= v_discount.per_customer_limit THEN
        RAISE EXCEPTION 'Discount code usage limit reached for this customer';
      END IF;
    END IF;
    IF upper(v_discount.type) = 'FIXED' THEN
      v_discount_amount := v_discount.value;
    ELSIF upper(v_discount.type) IN ('PERCENT','PERCENTAGE') THEN
      IF v_discount.value < 0 OR v_discount.value > 100 THEN
        RAISE EXCEPTION 'Discount percentage is invalid';
      END IF;
      v_discount_amount := round(v_subtotal * v_discount.value / 100);
    ELSE
      RAISE EXCEPTION 'Discount type is invalid';
    END IF;
    IF v_discount.max_discount_amount IS NOT NULL THEN
      v_discount_amount := LEAST(v_discount_amount, v_discount.max_discount_amount);
    END IF;
    v_discount_amount := round(LEAST(GREATEST(v_discount_amount,0),v_subtotal));
    UPDATE public.discount_codes
    SET usage_count = COALESCE(usage_count,0) + 1, updated_at = now()
    WHERE id = v_discount_id
      AND (usage_limit IS NULL OR COALESCE(usage_count,0) < usage_limit);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Discount code usage limit reached';
    END IF;$new$;
BEGIN
  SELECT pg_get_functiondef('public.create_pos_sale_atomic(jsonb, jsonb)'::regprocedure) INTO v_def;
  IF position('Customer selection is required for this discount code' IN v_def) > 0 THEN
    RETURN;
  END IF;
  IF position(v_old_block IN v_def) = 0 THEN
    RAISE EXCEPTION 'Expected discount block not found in public.create_pos_sale_atomic';
  END IF;
  v_def := replace(v_def, v_old_block, v_new_block);
  EXECUTE v_def;
END;
$migration$;
