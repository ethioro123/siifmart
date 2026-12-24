-- Client roles can edit permitted catalog metadata, while quantity changes
-- remain inside trusted posting commands and their inventory/operations audit.
CREATE OR REPLACE FUNCTION private.require_trusted_product_stock_write()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
    IF current_user IN ('authenticated','anon') THEN
        IF TG_OP='INSERT' THEN
            IF coalesce(NEW.stock,0)<>0 THEN
                RAISE EXCEPTION 'Initial stock requires a trusted inventory posting' USING ERRCODE='42501';
            END IF;
        ELSIF NEW.stock IS DISTINCT FROM OLD.stock THEN
            RAISE EXCEPTION 'Stock quantity requires an approved inventory posting' USING ERRCODE='42501';
        END IF;
    END IF;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.require_trusted_product_stock_write() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS aa_trusted_product_stock_write ON public.products;
CREATE TRIGGER aa_trusted_product_stock_write BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.require_trusted_product_stock_write();

-- POS stock decreases are internal to receipt settlement.
REVOKE EXECUTE ON FUNCTION public.pos_decrement_stock(uuid,numeric,text,text,text,text,timestamptz)
FROM PUBLIC, anon, authenticated;

-- Bind maker identity and the adjustment target to the authenticated session.
CREATE OR REPLACE FUNCTION private.bind_manual_stock_request()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE site_country text; site_region text; actor_name text;
BEGIN
    IF TG_OP='INSERT' THEN
        IF NEW.change_type IS DISTINCT FROM 'stock_adjustment' OR current_user NOT IN ('authenticated','anon')
        THEN RETURN NEW; END IF;
        SELECT s.country,s.region_code INTO site_country,site_region
        FROM public.sites s JOIN public.products p ON p.site_id=s.id
        WHERE s.id::text=NEW.site_id AND p.id::text=NEW.product_id;
        SELECT name INTO actor_name FROM public.employees WHERE id=auth.uid();
        IF actor_name IS NULL OR site_country NOT IN ('ET','KE') OR site_country IS NULL
           OR public.is_site_in_my_authorized_scope(NEW.site_id,site_country) IS DISTINCT FROM true
           OR NEW.status IS DISTINCT FROM 'pending' OR NEW.approved_by IS NOT NULL OR NEW.approved_at IS NOT NULL
        THEN RAISE EXCEPTION 'An authenticated pending adjustment in your scope is required' USING ERRCODE='42501'; END IF;
        NEW.requested_by_employee_id:=auth.uid();
        NEW.requested_by:=actor_name;
        NEW.country_code:=site_country;
        NEW.region_code:=site_region;
    ELSIF OLD.change_type='stock_adjustment' OR NEW.change_type='stock_adjustment' THEN
        IF ROW(NEW.change_type,NEW.requested_by_employee_id,NEW.requested_by,NEW.product_id,
               NEW.site_id,NEW.country_code,NEW.region_code,NEW.adjustment_type,NEW.adjustment_qty,NEW.adjustment_reason)
           IS DISTINCT FROM ROW(OLD.change_type,OLD.requested_by_employee_id,OLD.requested_by,OLD.product_id,
               OLD.site_id,OLD.country_code,OLD.region_code,OLD.adjustment_type,OLD.adjustment_qty,OLD.adjustment_reason)
           OR (current_user IN ('authenticated','anon') AND
               ROW(NEW.approved_by,NEW.approved_at,NEW.status='approved')
               IS DISTINCT FROM ROW(OLD.approved_by,OLD.approved_at,OLD.status='approved'))
        THEN RAISE EXCEPTION 'Adjustment evidence is fixed at submission; approval requires trusted posting' USING ERRCODE='42501'; END IF;
    END IF;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.bind_manual_stock_request() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS aa_bind_manual_stock_request ON public.inventory_requests;
CREATE TRIGGER aa_bind_manual_stock_request BEFORE INSERT OR UPDATE ON public.inventory_requests
FOR EACH ROW EXECUTE FUNCTION private.bind_manual_stock_request();

-- Keep movement history writable only by trusted posting commands.
REVOKE INSERT, UPDATE, DELETE ON public.stock_movements FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_product_update_restrictions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  emp_role text;
  emp_id uuid;
  has_active_job boolean;
  decision_kind text;
BEGIN
  IF auth.role() = 'service_role' THEN RETURN NEW; END IF;
  IF private.product_edit_decision_matches(OLD.id, OLD.site_id) THEN RETURN NEW; END IF;

  -- Approved adjustments carry a server-created posting for this exact actor and product.
  IF current_setting('siifmart.stock_command', true) = 'adjustment'
     AND (to_jsonb(NEW) - ARRAY['stock', 'status', 'stock_updated_at', 'updated_at'])
       = (to_jsonb(OLD) - ARRAY['stock', 'status', 'stock_updated_at', 'updated_at'])
     AND EXISTS (
       SELECT 1 FROM private.inventory_adjustment_posts posting
       WHERE posting.request_id::text = current_setting('siifmart.inventory_adjustment', true)
         AND posting.actor_id = auth.uid() AND posting.product_id = OLD.id
         AND NEW.stock = round(OLD.stock + posting.quantity, 3)
     ) THEN
    RETURN NEW;
  END IF;

  -- Allow stock-only decrements executed through the trusted pos_decrement_stock RPC
  IF current_setting('app.pos_sale_stock_decrement', true) = OLD.id::text
     AND (to_jsonb(NEW) - ARRAY['stock', 'status', 'stock_updated_at', 'updated_at'])
       = (to_jsonb(OLD) - ARRAY['stock', 'status', 'stock_updated_at', 'updated_at']) THEN
    RETURN NEW;
  END IF;

  IF OLD.name IS DISTINCT FROM NEW.name OR OLD.sku IS DISTINCT FROM NEW.sku OR OLD.category IS DISTINCT FROM NEW.category OR OLD.brand IS DISTINCT FROM NEW.brand OR OLD.description IS DISTINCT FROM NEW.description OR OLD.image IS DISTINCT FROM NEW.image OR OLD.size IS DISTINCT FROM NEW.size OR OLD.unit IS DISTINCT FROM NEW.unit OR OLD.barcode IS DISTINCT FROM NEW.barcode OR OLD.barcodes IS DISTINCT FROM NEW.barcodes OR OLD.barcode_type IS DISTINCT FROM NEW.barcode_type OR OLD.price IS DISTINCT FROM NEW.price OR OLD.cost_price IS DISTINCT FROM NEW.cost_price OR OLD.sale_price IS DISTINCT FROM NEW.sale_price OR OLD.is_on_sale IS DISTINCT FROM NEW.is_on_sale OR OLD.min_stock IS DISTINCT FROM NEW.min_stock OR OLD.max_stock IS DISTINCT FROM NEW.max_stock OR OLD.pack_quantity IS DISTINCT FROM NEW.pack_quantity OR OLD.custom_attributes IS DISTINCT FROM NEW.custom_attributes OR OLD.shelf_position IS DISTINCT FROM NEW.shelf_position THEN
    RAISE EXCEPTION 'Product edits require Operations, Supply Chain and Merchandising approval';
  END IF;

  emp_role := public.get_my_role();
  emp_id := public.get_my_employee_id();

  IF private.merchandising_decision_matches(OLD.id, OLD.site_id) THEN
    SELECT adjustment_reason INTO decision_kind
      FROM public.inventory_requests
      WHERE id::text = current_setting('app.merchandising_decision_id', true);
    IF decision_kind LIKE 'PRICE_CHANGE%'
       AND (to_jsonb(NEW) - ARRAY['price', 'cost_price', 'sale_price', 'is_on_sale', 'updated_at'])
         = (to_jsonb(OLD) - ARRAY['price', 'cost_price', 'sale_price', 'is_on_sale', 'updated_at'])
       THEN RETURN NEW;
    END IF;
    IF decision_kind LIKE 'MERCHANDISING:%'
       AND (to_jsonb(NEW) - ARRAY['name', 'category', 'brand', 'description', 'image', 'shelf_position', 'updated_at'])
         = (to_jsonb(OLD) - ARRAY['name', 'category', 'brand', 'description', 'image', 'shelf_position', 'updated_at'])
       THEN RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Merchandising decision attempted unrelated product fields';
  END IF;

  IF emp_role = 'group_ceo' THEN RETURN NEW; END IF;
  IF (OLD.price IS DISTINCT FROM NEW.price OR OLD.sale_price IS DISTINCT FROM NEW.sale_price
      OR OLD.cost_price IS DISTINCT FROM NEW.cost_price OR OLD.is_on_sale IS DISTINCT FROM NEW.is_on_sale)
     AND emp_role NOT IN ('country_commercial_director', 'procurement', 'group_ceo') THEN
    RAISE EXCEPTION 'Only the CEO and Procurement staff can modify product pricing or cost fields.';
  END IF;
  IF (OLD.name IS DISTINCT FROM NEW.name OR OLD.sku IS DISTINCT FROM NEW.sku
      OR OLD.category IS DISTINCT FROM NEW.category OR OLD.brand IS DISTINCT FROM NEW.brand
      OR OLD.size IS DISTINCT FROM NEW.size OR OLD.unit IS DISTINCT FROM NEW.unit
      OR OLD.description IS DISTINCT FROM NEW.description OR OLD.image IS DISTINCT FROM NEW.image
      OR OLD.custom_attributes IS DISTINCT FROM NEW.custom_attributes
      OR OLD.min_stock IS DISTINCT FROM NEW.min_stock OR OLD.max_stock IS DISTINCT FROM NEW.max_stock
      OR OLD.pack_quantity IS DISTINCT FROM NEW.pack_quantity)
     AND emp_role NOT IN ('regional_operations_manager', 'group_ceo', 'country_managing_director') THEN
    RAISE EXCEPTION 'Only the CEO and Regional Managers can edit product details.';
  END IF;
  IF OLD.stock IS DISTINCT FROM NEW.stock THEN
    IF emp_role IN ('group_ceo', 'country_managing_director', 'inventory_controller', 'supply_chain_director') THEN
      NULL;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM public.job_assignments ja
        JOIN public.wms_jobs j ON j.id = ja.job_id
        WHERE ja.employee_id = emp_id
          AND (j.site_id::text = OLD.site_id::text OR j.dest_site_id::text = OLD.site_id::text)
          AND j.status IN ('Pending', 'In Progress', 'Active', 'In-Progress')
      ) INTO has_active_job;
      IF NOT has_active_job AND emp_role NOT IN ('store_manager', 'warehouse_manager', 'country_operations_director') THEN
        RAISE EXCEPTION 'Direct stock modification is prohibited. Stock adjustments must be submitted via Inventory Requests for approval or processed via active WMS jobs.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
