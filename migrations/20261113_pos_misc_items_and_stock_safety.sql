-- Item 6: Support non-catalog POS Miscellaneous items cleanly in online & offline-queued sales
-- while keeping strict server-side validation, idempotency, and catalog stock posting.

-- 1. Skip non-inventory (product_id IS NULL) misc lines when finalizing catalog stock deductions.
CREATE OR REPLACE FUNCTION private.finalize_pos_sale_stock(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  sale public.sales%ROWTYPE;
  line record;
  available numeric;
  v_reason text;
BEGIN
  SELECT * INTO STRICT sale FROM public.sales WHERE id = p_id;
  IF sale.fulfillment_status IS DISTINCT FROM 'Delivered' THEN
    RETURN;
  END IF;
  v_reason := 'POS Sale — Receipt ' || coalesce(sale.receipt_number, sale.id::text);
  FOR line IN
    SELECT product_id, sum(quantity) AS quantity
    FROM public.sale_items
    WHERE sale_id = p_id
      AND product_id IS NOT NULL
    GROUP BY product_id
    ORDER BY product_id
  LOOP
    SELECT stock INTO STRICT available FROM public.products WHERE id = line.product_id FOR UPDATE;
    IF NOT EXISTS (
      SELECT 1
      FROM public.stock_movements
      WHERE product_id = line.product_id
        AND site_id = sale.site_id
        AND type = 'OUT'
        AND stock_movements.reason = v_reason
    ) THEN
      IF available < line.quantity THEN
        RAISE EXCEPTION 'Insufficient stock for sale';
      END IF;
      PERFORM public.pos_decrement_stock(
        line.product_id,
        line.quantity,
        sale.site_id::text,
        '',
        v_reason,
        sale.cashier_name,
        sale.sale_date
      );
    END IF;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION private.finalize_pos_sale_stock(uuid) FROM PUBLIC, anon, authenticated;

-- 2. Patch public.create_pos_sale_atomic to handle non-catalog Misc items safely across online and offline retries.
DO $migration$
DECLARE
  v_def text;
  v_old_retry text := 'IF v_sale.fulfillment_status = ''Delivered'' AND EXISTS (SELECT 1 FROM public.sale_items si WHERE si.sale_id=v_sale_id AND NOT EXISTS (';
  v_new_retry text := 'IF v_sale.fulfillment_status = ''Delivered'' AND EXISTS (SELECT 1 FROM public.sale_items si WHERE si.sale_id=v_sale_id AND si.product_id IS NOT NULL AND NOT EXISTS (';

  v_old_lock text := 'PERFORM p.id FROM public.products p WHERE p.id IN (SELECT coalesce(value->>''product_id'',value->>''id'')::uuid FROM jsonb_array_elements(p_items)) ORDER BY p.id FOR UPDATE;';
  v_new_lock text := 'PERFORM p.id FROM public.products p WHERE p.id IN (SELECT COALESCE(NULLIF(value->>''product_id'',''''), NULLIF(value->>''id'',''''))::uuid FROM jsonb_array_elements(p_items) WHERE COALESCE((value->>''is_misc'')::boolean, false) = false AND COALESCE(NULLIF(value->>''product_id'',''''), NULLIF(value->>''id'',''''), '''') ~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'') ORDER BY p.id FOR UPDATE;';

  v_old_loop_open text := $old$    IF v_quantity IS NULL OR v_quantity <= 0 OR v_quantity > 100000 THEN
      RAISE EXCEPTION 'Sale quantity must be positive and within the allowed range';
    END IF;
    SELECT p.id, p.name, p.price, p.sale_price, p.is_on_sale, p.cost_price, p.status, p.approval_status$old$;

  v_new_loop_open text := $new$    IF v_quantity IS NULL OR v_quantity <= 0 OR v_quantity > 100000 THEN
      RAISE EXCEPTION 'Sale quantity must be positive and within the allowed range';
    END IF;
    IF COALESCE((v_item->>'is_misc')::boolean, false) = true
       OR COALESCE(NULLIF(v_item->>'product_id',''), NULLIF(v_item->>'id',''), '') ~* '^MISC-' THEN
      IF COALESCE(p_sale->>'type', 'In-Store') <> 'In-Store' THEN
        RAISE EXCEPTION 'Miscellaneous items are only supported for In-Store sales';
      END IF;
      IF COALESCE(NULLIF(v_item->>'product_id',''), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Catalog products cannot be processed as miscellaneous items';
      END IF;
      v_effective_price := NULLIF(v_item->>'price', '')::numeric;
      IF v_effective_price IS NULL
         OR v_effective_price <= 0
         OR v_effective_price > 1000000
         OR v_effective_price::text IN ('NaN', 'Infinity', '-Infinity') THEN
        RAISE EXCEPTION 'Miscellaneous item price must be positive and within the allowed range';
      END IF;
      v_subtotal := v_subtotal + (v_effective_price * v_quantity);
      v_clean_items := v_clean_items || jsonb_build_array(jsonb_build_object(
        'product_id', NULL,
        'product_name', left(COALESCE(NULLIF(btrim(v_item->>'product_name'), ''), NULLIF(btrim(v_item->>'name'), ''), 'Miscellaneous Item'), 120),
        'quantity', v_quantity,
        'price', v_effective_price,
        'cost_price', 0,
        'is_misc', true
      ));
    ELSE
    SELECT p.id, p.name, p.price, p.sale_price, p.is_on_sale, p.cost_price, p.status, p.approval_status$new$;

  v_old_loop_close text := $old$    v_subtotal := v_subtotal + (v_effective_price * v_quantity);
    v_clean_items := v_clean_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'quantity', v_quantity,
      'price', v_effective_price,
      'cost_price', v_product.cost_price
    ));
  END LOOP;$old$;

  v_new_loop_close text := $new$    v_subtotal := v_subtotal + (v_effective_price * v_quantity);
    v_clean_items := v_clean_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'quantity', v_quantity,
      'price', v_effective_price,
      'cost_price', v_product.cost_price
    ));
    END IF;
  END LOOP;$new$;
BEGIN
  SELECT pg_get_functiondef('public.create_pos_sale_atomic(jsonb, jsonb)'::regprocedure) INTO v_def;
  IF position('Miscellaneous items are only supported for In-Store sales' IN v_def) > 0 THEN
    RETURN;
  END IF;
  IF position(v_old_retry IN v_def) = 0
     OR position(v_old_lock IN v_def) = 0
     OR position(v_old_loop_open IN v_def) = 0
     OR position(v_old_loop_close IN v_def) = 0 THEN
    RAISE EXCEPTION 'Expected item processing blocks not found in public.create_pos_sale_atomic';
  END IF;

  v_def := replace(v_def, v_old_retry, v_new_retry);
  v_def := replace(v_def, v_old_lock, v_new_lock);
  v_def := replace(v_def, v_old_loop_open, v_new_loop_open);
  v_def := replace(v_def, v_old_loop_close, v_new_loop_close);
  EXECUTE v_def;
END;
$migration$;
