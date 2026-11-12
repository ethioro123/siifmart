-- Item 5: Align 3-way invoice matching with case_size & measured-unit conversion,
-- and fix the 30-day bucket shift in AR aging totals.

-- 1. Helper: exact sellable units per commercial PO order unit using private.po_expected_sellable_units.
CREATE OR REPLACE FUNCTION private.po_sellable_units_per_order_unit(item public.po_items)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE
  v_expected numeric;
  v_attrs jsonb := coalesce(item.custom_attributes, '{}'::jsonb);
  v_packs numeric;
  v_cases numeric;
BEGIN
  IF item.id IS NULL THEN
    RETURN 1;
  END IF;

  IF coalesce(item.quantity, 0) > 0 THEN
    v_expected := private.po_expected_sellable_units(item);
    IF v_expected IS NOT NULL AND v_expected > 0 THEN
      RETURN v_expected / item.quantity;
    END IF;
  END IF;

  v_packs := coalesce(
    nullif(substring(v_attrs#>>'{packaging,packQty}' FROM '^[0-9]+'), '0')::numeric,
    nullif(item.pack_quantity, 0),
    1
  );
  v_cases := coalesce(
    nullif(substring(v_attrs#>>'{packaging,caseSize}' FROM '^[0-9]+'), '0')::numeric,
    nullif(item.case_size, 0),
    0
  );

  IF v_cases >= 1 THEN
    RETURN v_cases * greatest(v_packs, 1);
  END IF;

  RETURN greatest(v_packs, 1);
END;
$function$;

REVOKE ALL ON FUNCTION private.po_sellable_units_per_order_unit(public.po_items) FROM PUBLIC, anon, authenticated;

-- 2. Conditionally update private.invoice_match and private.guard_invoice_line_integrity where deployed.
DO $migration$
BEGIN
  IF to_regprocedure('private.invoice_match(uuid)') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION private.invoice_match(p_invoice uuid)
      RETURNS text
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path TO ''
      AS $inner$
      DECLARE
        inv public.vendor_invoices%ROWTYPE;
        po public.purchase_orders%ROWTYPE;
        l record;
        p public.po_items%ROWTYPE;
        matches integer;
        used numeric;
        v_factor numeric;
        v_received_commercial numeric;
        has_lines boolean := false;
        result text := 'Matched';
      BEGIN
        SELECT * INTO inv FROM public.vendor_invoices WHERE id = p_invoice;
        SELECT * INTO po FROM public.purchase_orders WHERE id = inv.po_id FOR UPDATE;
        IF po.id IS NULL
           OR po.site_id::text IS DISTINCT FROM inv.site_id
           OR po.country_code IS DISTINCT FROM inv.country_code
           OR po.currency IS DISTINCT FROM inv.currency
           OR po.status NOT IN ('Received', 'Partially Received')
           OR (po.supplier_id IS NOT NULL AND po.supplier_id::text IS DISTINCT FROM inv.vendor_id) THEN
          RETURN 'Pending_Match';
        END IF;

        FOR l IN
          SELECT sku, sum(invoiced_quantity) AS qty, max(invoiced_unit_price) AS price
          FROM public.invoice_items
          WHERE invoice_id = inv.id
          GROUP BY sku
        LOOP
          has_lines := true;
          SELECT count(*) INTO matches FROM public.po_items WHERE po_id = po.id AND sku = l.sku;
          IF matches <> 1 THEN
            RETURN 'Pending_Match';
          END IF;

          SELECT * INTO p FROM public.po_items WHERE po_id = po.id AND sku = l.sku FOR UPDATE;
          SELECT coalesce(sum(i.invoiced_quantity), 0) INTO used
          FROM public.invoice_items i
          JOIN public.vendor_invoices v ON v.id = i.invoice_id
          WHERE v.po_id = po.id
            AND v.id <> inv.id
            AND v.status IN ('Approved', 'Partially_Paid', 'Paid')
            AND i.sku = l.sku;

          v_factor := greatest(coalesce(private.po_sellable_units_per_order_unit(p), 1), 0.000001);
          v_received_commercial := coalesce(p.received_qty, 0) / v_factor;

          IF l.qty + used > least(p.quantity, v_received_commercial) + 0.001 THEN
            RETURN 'Discrepancy_Quantity';
          END IF;
          IF l.price > p.unit_cost + 0.01 THEN
            result := 'Discrepancy_Price';
          END IF;
        END LOOP;

        RETURN CASE WHEN has_lines THEN result ELSE 'Pending_Match' END;
      END;
      $inner$;
    $fn$;
    REVOKE ALL ON FUNCTION private.invoice_match(uuid) FROM PUBLIC, anon, authenticated;
  END IF;

  IF to_regprocedure('private.guard_invoice_line_integrity()') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION private.guard_invoice_line_integrity()
      RETURNS trigger
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path TO ''
      AS $inner$
      DECLARE
        inv public.vendor_invoices%ROWTYPE;
        line public.invoice_items%ROWTYPE;
        p public.po_items%ROWTYPE;
        v_factor numeric;
      BEGIN
        IF auth.role() = 'service_role' THEN
          IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
        END IF;
        IF TG_OP = 'DELETE' THEN line := OLD; ELSE line := NEW; END IF;

        SELECT * INTO inv FROM public.vendor_invoices WHERE id = line.invoice_id FOR UPDATE;
        IF inv.id IS NULL
           OR inv.status NOT IN ('Draft', 'Pending_Approval')
           OR NOT private.finance_site_scope(inv.site_id, inv.country_code)
           OR public.normalize_role(public.get_my_role()) NOT IN (
             'group_ceo', 'country_managing_director', 'country_finance_director', 'cfo',
             'regional_finance_manager', 'accountant', 'treasury_officer',
             'country_commercial_director', 'vendor_relations_manager'
           ) THEN
          RAISE EXCEPTION 'Editable scoped invoice required' USING ERRCODE = '42501';
        END IF;

        IF TG_OP = 'UPDATE' AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
          RAISE EXCEPTION 'Invoice line cannot move';
        END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;

        IF NEW.invoiced_quantity IS NULL
           OR NEW.invoiced_quantity <= 0
           OR NEW.invoiced_unit_price IS NULL
           OR NEW.invoiced_unit_price < 0
           OR NEW.invoiced_quantity::text IN ('NaN', 'Infinity', '-Infinity')
           OR NEW.invoiced_unit_price::text IN ('NaN', 'Infinity', '-Infinity')
           OR NEW.tax_rate IS NULL
           OR NEW.tax_rate < 0
           OR NEW.tax_rate > 100 THEN
          RAISE EXCEPTION 'Invalid invoice quantities or price';
        END IF;

        SELECT * INTO p
        FROM public.po_items
        WHERE po_id = inv.po_id AND sku = NEW.sku
        ORDER BY id
        LIMIT 1;

        v_factor := greatest(coalesce(private.po_sellable_units_per_order_unit(p), 1), 0.000001);
        NEW.po_quantity := p.quantity;
        NEW.received_quantity := round(coalesce(p.received_qty, 0) / v_factor, 4);
        NEW.po_unit_price := p.unit_cost;
        NEW.total_price := NEW.invoiced_quantity * NEW.invoiced_unit_price;
        NEW.match_variance_pct := CASE WHEN p.unit_cost > 0 THEN (NEW.invoiced_unit_price - p.unit_cost) / p.unit_cost * 100 ELSE 0 END;
        RETURN NEW;
      END;
      $inner$;
    $fn$;
    REVOKE ALL ON FUNCTION private.guard_invoice_line_integrity() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$migration$;

-- 3. Fix AR Aging 30-day bucket shift so bucket labels (0-30, 31-60, 61-90, 90+) match days overdue.
CREATE OR REPLACE FUNCTION public.ar_aging_totals(p_country text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'current', coalesce(sum(b) FILTER (WHERE days <= 30), 0),
    'days31to60', coalesce(sum(b) FILTER (WHERE days BETWEEN 31 AND 60), 0),
    'days61to90', coalesce(sum(b) FILTER (WHERE days BETWEEN 61 AND 90), 0),
    'days90Plus', coalesce(sum(b) FILTER (WHERE days > 90), 0),
    'totalOutstanding', coalesce(sum(b), 0)
  )
  FROM (
    SELECT
      greatest(coalesce(balance_due, total_amount - amount_paid), 0) AS b,
      current_date - coalesce(due_date, current_date) AS days
    FROM public.ar_invoices
    WHERE country_code = p_country
      AND status NOT IN ('Paid', 'Voided')
  ) s;
$function$;

REVOKE ALL ON FUNCTION public.ar_aging_totals(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ar_aging_totals(text) TO authenticated;
