-- Phase 1: supplier dual-control, trusted sourcing modes, fixed price lists,
-- and country-specific cashless settlement enforcement.

ALTER TABLE public.product_master
  ADD COLUMN IF NOT EXISTS sourcing_mode text NOT NULL DEFAULT 'volatile_bidding';

ALTER TABLE public.product_master DROP CONSTRAINT IF EXISTS product_master_sourcing_mode_check;
ALTER TABLE public.product_master ADD CONSTRAINT product_master_sourcing_mode_check
  CHECK (sourcing_mode IN ('fixed_contract', 'volatile_bidding'));

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS procurement_verified_by uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS procurement_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS settlement_verified_by uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS settlement_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS settlement_channel text,
  ADD COLUMN IF NOT EXISTS settlement_account_name text,
  ADD COLUMN IF NOT EXISTS settlement_account_reference text;

ALTER TABLE public.suppliers DROP CONSTRAINT IF EXISTS suppliers_verification_status_check;
ALTER TABLE public.suppliers ADD CONSTRAINT suppliers_verification_status_check
  CHECK (verification_status IN ('pending', 'procurement_verified', 'verified'));
ALTER TABLE public.suppliers DROP CONSTRAINT IF EXISTS suppliers_settlement_channel_check;
ALTER TABLE public.suppliers ADD CONSTRAINT suppliers_settlement_channel_check
  CHECK (settlement_channel IS NULL OR settlement_channel IN ('Bank_Transfer', 'Telebirr', 'M_Pesa'));

CREATE TABLE IF NOT EXISTS public.manufacturer_price_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code text NOT NULL CHECK (country_code IN ('ET', 'KE')),
  product_master_id uuid NOT NULL REFERENCES public.product_master(id),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  unit_price bigint NOT NULL CHECK (unit_price > 0),
  currency text NOT NULL CHECK ((country_code = 'ET' AND currency = 'ETB') OR (country_code = 'KE' AND currency = 'KES')),
  effective_from date NOT NULL,
  effective_to date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'retired')),
  created_by uuid NOT NULL REFERENCES public.employees(id),
  approved_by uuid REFERENCES public.employees(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CHECK (status <> 'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_manufacturer_price_lists_lookup
  ON public.manufacturer_price_lists (country_code, product_master_id, supplier_id, status, effective_from, effective_to);

ALTER TABLE public.manufacturer_price_lists ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS manufacturer_price_lists_country_read ON public.manufacturer_price_lists;
CREATE POLICY manufacturer_price_lists_country_read ON public.manufacturer_price_lists
  FOR SELECT TO authenticated
  USING (public.is_country_in_my_authorized_scope(country_code));

REVOKE ALL ON public.manufacturer_price_lists FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.manufacturer_price_lists FROM authenticated;
GRANT SELECT ON public.manufacturer_price_lists TO authenticated;

CREATE OR REPLACE FUNCTION private.phase1_actor(p_roles text[], p_country text)
RETURNS public.employees
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE actor public.employees%ROWTYPE;
BEGIN
  SELECT * INTO actor FROM public.employees
  WHERE id = (SELECT auth.uid()) AND lower(coalesce(status, 'active')) = 'active';
  IF actor.id IS NULL OR NOT public.is_country_in_my_authorized_scope(upper(p_country))
     OR NOT (public.normalize_role(actor.role) = ANY(p_roles)) THEN
    RAISE EXCEPTION 'Authorized employee in the supplier country is required' USING ERRCODE = '42501';
  END IF;
  RETURN actor;
END;
$function$;
REVOKE ALL ON FUNCTION private.phase1_actor(text[], text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_phase1_supplier_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE actor public.employees%ROWTYPE; actor_role text;
BEGIN
  IF coalesce((SELECT auth.jwt()->>'role'), '') = 'service_role' THEN RETURN NEW; END IF;
  SELECT * INTO actor FROM public.employees
  WHERE id = (SELECT auth.uid()) AND lower(coalesce(status, 'active')) = 'active';
  IF actor.id IS NULL THEN RAISE EXCEPTION 'Active employee required' USING ERRCODE = '42501'; END IF;
  actor_role := public.normalize_role(actor.role);
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := actor.id;
    IF NEW.verification_status IS DISTINCT FROM 'pending'
       OR NEW.procurement_verified_by IS NOT NULL OR NEW.settlement_verified_by IS NOT NULL
       OR NEW.settlement_channel IS NOT NULL THEN
      RAISE EXCEPTION 'New suppliers must begin pending independent verification';
    END IF;
  ELSE
    IF (NEW.country_code, NEW.region_code, NEW.created_by) IS DISTINCT FROM (OLD.country_code, OLD.region_code, OLD.created_by) THEN
      RAISE EXCEPTION 'Supplier assignment and creator cannot be changed';
    END IF;
    IF OLD.verification_status = 'verified'
       AND coalesce(current_setting('siifmart.supplier_verification_rpc', true), '') <> '1'
       AND actor_role NOT IN ('group_ceo','group_cco','country_managing_director','country_commercial_director','regional_procurement_manager') THEN
      RAISE EXCEPTION 'Verified supplier edits require a procurement lead' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND coalesce(current_setting('siifmart.supplier_verification_rpc', true), '') <> '1'
    AND (NEW.verification_status, NEW.verified_by, NEW.verified_at,
         NEW.procurement_verified_by, NEW.procurement_verified_at,
         NEW.settlement_verified_by, NEW.settlement_verified_at,
         NEW.settlement_channel, NEW.settlement_account_name, NEW.settlement_account_reference)
        IS DISTINCT FROM
        (OLD.verification_status, OLD.verified_by, OLD.verified_at,
         OLD.procurement_verified_by, OLD.procurement_verified_at,
         OLD.settlement_verified_by, OLD.settlement_verified_at,
         OLD.settlement_channel, OLD.settlement_account_name, OLD.settlement_account_reference) THEN
    RAISE EXCEPTION 'Use the independent supplier verification procedures' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.guard_phase1_supplier_write() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_phase1_supplier_write ON public.suppliers;
DROP TRIGGER IF EXISTS guard_procurement_supplier_write ON public.suppliers;
CREATE TRIGGER zz_phase1_supplier_write BEFORE INSERT OR UPDATE ON public.suppliers
FOR EACH ROW EXECUTE FUNCTION private.guard_phase1_supplier_write();

CREATE OR REPLACE FUNCTION private.procurement_verify_supplier(p_supplier_id uuid)
RETURNS public.suppliers LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE supplier public.suppliers%ROWTYPE; actor public.employees%ROWTYPE;
BEGIN
  SELECT * INTO supplier FROM public.suppliers WHERE id = p_supplier_id FOR UPDATE;
  IF supplier.id IS NULL OR supplier.verification_status <> 'pending' THEN
    RAISE EXCEPTION 'Supplier is not pending procurement verification';
  END IF;
  actor := private.phase1_actor(ARRAY['group_ceo','group_cco','country_managing_director','country_commercial_director','regional_procurement_manager'], supplier.country_code);
  IF actor.id = supplier.created_by THEN RAISE EXCEPTION 'Supplier creator cannot verify their own supplier' USING ERRCODE = '42501'; END IF;
  PERFORM set_config('siifmart.supplier_verification_rpc', '1', true);
  UPDATE public.suppliers SET verification_status = 'procurement_verified',
    procurement_verified_by = actor.id, procurement_verified_at = now(),
    verified_by = actor.id::text, verified_at = now(), updated_at = now()
  WHERE id = supplier.id RETURNING * INTO supplier;
  RETURN supplier;
END;
$function$;
REVOKE ALL ON FUNCTION private.procurement_verify_supplier(uuid) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.procurement_verify_supplier(p_supplier_id uuid)
RETURNS public.suppliers LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
  SELECT private.procurement_verify_supplier(p_supplier_id);
$function$;
REVOKE ALL ON FUNCTION public.procurement_verify_supplier(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.procurement_verify_supplier(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.settlement_verify_supplier(
  p_supplier_id uuid, p_channel text, p_account_name text, p_account_reference text
)
RETURNS public.suppliers LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE supplier public.suppliers%ROWTYPE; actor public.employees%ROWTYPE; channel text;
BEGIN
  SELECT * INTO supplier FROM public.suppliers WHERE id = p_supplier_id FOR UPDATE;
  IF supplier.id IS NULL OR supplier.verification_status <> 'procurement_verified' THEN
    RAISE EXCEPTION 'Supplier requires procurement verification first';
  END IF;
  actor := private.phase1_actor(ARRAY['group_ceo','group_cfo','cfo','country_managing_director','country_finance_director','country_compliance_manager','regional_finance_manager','regional_compliance_manager'], supplier.country_code);
  IF actor.id IN (supplier.created_by, supplier.procurement_verified_by) THEN
    RAISE EXCEPTION 'Settlement verifier must be independent from creator and procurement verifier' USING ERRCODE = '42501';
  END IF;
  channel := btrim(coalesce(p_channel, ''));
  IF (upper(supplier.country_code) = 'ET' AND channel NOT IN ('Bank_Transfer','Telebirr'))
     OR (upper(supplier.country_code) = 'KE' AND channel NOT IN ('Bank_Transfer','M_Pesa')) THEN
    RAISE EXCEPTION 'Settlement channel is not valid for the supplier country';
  END IF;
  IF length(btrim(coalesce(p_account_name, ''))) < 2 OR length(btrim(coalesce(p_account_reference, ''))) < 4 THEN
    RAISE EXCEPTION 'Verified settlement account name and reference are required';
  END IF;
  PERFORM set_config('siifmart.supplier_verification_rpc', '1', true);
  UPDATE public.suppliers SET verification_status = 'verified', settlement_channel = channel,
    settlement_account_name = btrim(p_account_name), settlement_account_reference = btrim(p_account_reference),
    settlement_verified_by = actor.id, settlement_verified_at = now(), updated_at = now()
  WHERE id = supplier.id RETURNING * INTO supplier;
  RETURN supplier;
END;
$function$;
REVOKE ALL ON FUNCTION private.settlement_verify_supplier(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.settlement_verify_supplier(
  p_supplier_id uuid, p_channel text, p_account_name text, p_account_reference text
)
RETURNS public.suppliers LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
  SELECT private.settlement_verify_supplier(p_supplier_id, p_channel, p_account_name, p_account_reference);
$function$;
REVOKE ALL ON FUNCTION public.settlement_verify_supplier(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settlement_verify_supplier(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.guard_product_sourcing_mode()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  IF NEW.sourcing_mode IS DISTINCT FROM OLD.sourcing_mode
     AND coalesce(current_setting('siifmart.sourcing_mode_rpc', true), '') <> '1' THEN
    RAISE EXCEPTION 'Use the trusted sourcing mode procedure' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.guard_product_sourcing_mode() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_product_sourcing_mode ON public.product_master;
CREATE TRIGGER zz_product_sourcing_mode BEFORE UPDATE ON public.product_master
FOR EACH ROW EXECUTE FUNCTION private.guard_product_sourcing_mode();

CREATE OR REPLACE FUNCTION private.set_product_sourcing_mode(p_product_master_id uuid, p_mode text)
RETURNS public.product_master LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE product public.product_master%ROWTYPE; actor public.employees%ROWTYPE;
BEGIN
  SELECT * INTO product FROM public.product_master WHERE id = p_product_master_id FOR UPDATE;
  IF product.id IS NULL OR p_mode NOT IN ('fixed_contract','volatile_bidding') THEN RAISE EXCEPTION 'Valid product and sourcing mode required'; END IF;
  actor := private.phase1_actor(ARRAY['group_ceo','group_cco','country_managing_director','country_commercial_director'], product.country_code);
  PERFORM set_config('siifmart.sourcing_mode_rpc', '1', true);
  UPDATE public.product_master SET sourcing_mode = p_mode, updated_at = now() WHERE id = product.id RETURNING * INTO product;
  RETURN product;
END;
$function$;
REVOKE ALL ON FUNCTION private.set_product_sourcing_mode(uuid, text) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.set_product_sourcing_mode(p_product_master_id uuid, p_mode text)
RETURNS public.product_master LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
  SELECT private.set_product_sourcing_mode(p_product_master_id, p_mode);
$function$;
REVOKE ALL ON FUNCTION public.set_product_sourcing_mode(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_product_sourcing_mode(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.create_manufacturer_price_list(
  p_product_master_id uuid, p_supplier_id uuid, p_unit_price bigint,
  p_effective_from date, p_effective_to date DEFAULT NULL
)
RETURNS public.manufacturer_price_lists LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE product public.product_master%ROWTYPE; supplier public.suppliers%ROWTYPE; actor public.employees%ROWTYPE; result public.manufacturer_price_lists%ROWTYPE; currency text;
BEGIN
  SELECT * INTO product FROM public.product_master WHERE id = p_product_master_id FOR SHARE;
  SELECT * INTO supplier FROM public.suppliers WHERE id = p_supplier_id FOR SHARE;
  IF product.id IS NULL OR supplier.id IS NULL OR product.country_code IS DISTINCT FROM supplier.country_code
     OR product.sourcing_mode <> 'fixed_contract' OR supplier.verification_status <> 'verified'
     OR p_unit_price <= 0 OR p_effective_from IS NULL OR (p_effective_to IS NOT NULL AND p_effective_to < p_effective_from) THEN
    RAISE EXCEPTION 'Verified same-country fixed-contract product, supplier, price and dates are required';
  END IF;
  actor := private.phase1_actor(ARRAY['group_ceo','group_cco','country_managing_director','country_commercial_director','regional_procurement_manager'], product.country_code);
  currency := CASE product.country_code WHEN 'ET' THEN 'ETB' ELSE 'KES' END;
  INSERT INTO public.manufacturer_price_lists(country_code, product_master_id, supplier_id, unit_price, currency, effective_from, effective_to, created_by)
  VALUES(product.country_code, product.id, supplier.id, p_unit_price, currency, p_effective_from, p_effective_to, actor.id)
  RETURNING * INTO result;
  RETURN result;
END;
$function$;
REVOKE ALL ON FUNCTION private.create_manufacturer_price_list(uuid, uuid, bigint, date, date) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.create_manufacturer_price_list(
  p_product_master_id uuid, p_supplier_id uuid, p_unit_price bigint,
  p_effective_from date, p_effective_to date DEFAULT NULL
)
RETURNS public.manufacturer_price_lists LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
  SELECT private.create_manufacturer_price_list(p_product_master_id, p_supplier_id, p_unit_price, p_effective_from, p_effective_to);
$function$;
REVOKE ALL ON FUNCTION public.create_manufacturer_price_list(uuid, uuid, bigint, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_manufacturer_price_list(uuid, uuid, bigint, date, date) TO authenticated;

CREATE OR REPLACE FUNCTION private.approve_manufacturer_price_list(p_price_list_id uuid)
RETURNS public.manufacturer_price_lists LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE price_list public.manufacturer_price_lists%ROWTYPE; actor public.employees%ROWTYPE;
BEGIN
  SELECT * INTO price_list FROM public.manufacturer_price_lists WHERE id = p_price_list_id FOR UPDATE;
  IF price_list.id IS NULL OR price_list.status <> 'draft' THEN RAISE EXCEPTION 'Draft price list required'; END IF;
  actor := private.phase1_actor(ARRAY['group_ceo','group_cco','country_managing_director','country_commercial_director'], price_list.country_code);
  IF actor.id = price_list.created_by THEN RAISE EXCEPTION 'Price-list creator cannot approve their own price list' USING ERRCODE = '42501'; END IF;
  UPDATE public.manufacturer_price_lists SET status = 'retired', updated_at = now()
  WHERE country_code = price_list.country_code AND product_master_id = price_list.product_master_id
    AND supplier_id = price_list.supplier_id AND status = 'approved';
  UPDATE public.manufacturer_price_lists SET status = 'approved', approved_by = actor.id, approved_at = now(), updated_at = now()
  WHERE id = price_list.id RETURNING * INTO price_list;
  RETURN price_list;
END;
$function$;
REVOKE ALL ON FUNCTION private.approve_manufacturer_price_list(uuid) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.approve_manufacturer_price_list(p_price_list_id uuid)
RETURNS public.manufacturer_price_lists LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
  SELECT private.approve_manufacturer_price_list(p_price_list_id);
$function$;
REVOKE ALL ON FUNCTION public.approve_manufacturer_price_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_manufacturer_price_list(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.require_verified_supplier_for_po_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE supplier public.suppliers%ROWTYPE;
BEGIN
  IF NEW.status <> 'Approved' OR OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
  SELECT * INTO supplier FROM public.suppliers WHERE id = NEW.supplier_id FOR UPDATE;
  IF supplier.id IS NULL OR upper(coalesce(supplier.country_code,'')) IS DISTINCT FROM upper(NEW.country_code)
     OR supplier.status <> 'Active' OR supplier.verification_status <> 'verified'
     OR supplier.settlement_verified_by IS NULL OR supplier.settlement_channel IS NULL THEN
    RAISE EXCEPTION 'Purchase order approval requires a fully verified active supplier in the same country';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.po_items item
    JOIN public.product_master product ON product.country_code = NEW.country_code AND product.sku = item.sku
    WHERE item.po_id = NEW.id AND product.sourcing_mode = 'fixed_contract'
      AND NOT EXISTS (
        SELECT 1 FROM public.manufacturer_price_lists price
        WHERE price.country_code = NEW.country_code AND price.product_master_id = product.id
          AND price.supplier_id = NEW.supplier_id AND price.status = 'approved'
          AND price.unit_price = item.unit_cost AND price.effective_from <= NEW.order_date
          AND (price.effective_to IS NULL OR price.effective_to >= NEW.order_date)
      )
  ) THEN RAISE EXCEPTION 'Fixed-contract item price does not match an approved manufacturer price list'; END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.require_verified_supplier_for_po_approval() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.payment_runs DROP CONSTRAINT IF EXISTS payment_runs_payment_channel_check;
ALTER TABLE public.payment_runs ADD CONSTRAINT payment_runs_payment_channel_check
  CHECK (payment_channel IN ('Bank_Transfer','Telebirr','M_Pesa'));

CREATE OR REPLACE FUNCTION private.payment_run_suppliers_ready(p_run_id uuid, p_country text, p_channel text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.vendor_invoices invoice
    LEFT JOIN public.suppliers supplier
      ON supplier.id = CASE WHEN invoice.vendor_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        THEN invoice.vendor_id::uuid ELSE NULL END
    WHERE invoice.payment_run_id = p_run_id
      AND (supplier.id IS NULL OR supplier.country_code IS DISTINCT FROM p_country
        OR supplier.verification_status <> 'verified' OR supplier.settlement_channel IS DISTINCT FROM p_channel)
  );
$function$;
REVOKE ALL ON FUNCTION private.payment_run_suppliers_ready(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_phase1_payment_run()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  IF (NEW.country_code = 'ET' AND NEW.payment_channel NOT IN ('Bank_Transfer','Telebirr'))
     OR (NEW.country_code = 'KE' AND NEW.payment_channel NOT IN ('Bank_Transfer','M_Pesa')) THEN
    RAISE EXCEPTION 'Payment channel is not valid for the payment-run country';
  END IF;
  IF NEW.status = 'Completed' AND NOT private.payment_run_suppliers_ready(NEW.id, NEW.country_code, NEW.payment_channel) THEN
    RAISE EXCEPTION 'Every payment-run supplier must remain verified for the selected settlement channel';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.guard_phase1_payment_run() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_phase1_payment_run ON public.payment_runs;
CREATE TRIGGER zz_phase1_payment_run BEFORE INSERT OR UPDATE ON public.payment_runs
FOR EACH ROW EXECUTE FUNCTION private.guard_phase1_payment_run();

CREATE OR REPLACE FUNCTION private.create_payment_run_atomic(p_ids uuid[], p_country text, p_currency text, p_channel text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE invoice public.vendor_invoices%ROWTYPE; run public.payment_runs%ROWTYPE; supplier public.suppliers%ROWTYPE; total numeric := 0; n integer := 0; actor public.employees%ROWTYPE;
BEGIN
  actor := private.phase1_actor(ARRAY['group_ceo','group_cfo','cfo','country_managing_director','country_finance_director'], p_country);
  IF p_ids IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 500
     OR cardinality(p_ids) <> (SELECT count(DISTINCT value) FROM unnest(p_ids) AS value)
     OR (p_country,p_currency) NOT IN (('ET','ETB'),('KE','KES'))
     OR (p_country='ET' AND p_channel NOT IN ('Bank_Transfer','Telebirr'))
     OR (p_country='KE' AND p_channel NOT IN ('Bank_Transfer','M_Pesa')) THEN
    RAISE EXCEPTION 'Valid country-scoped cashless invoice selection required';
  END IF;
  FOR invoice IN SELECT * FROM public.vendor_invoices WHERE id = ANY(p_ids) ORDER BY id FOR UPDATE LOOP
    IF invoice.vendor_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'Invoice supplier identity is invalid'; END IF;
    SELECT * INTO supplier FROM public.suppliers WHERE id = invoice.vendor_id::uuid FOR SHARE;
    IF supplier.id IS NULL OR supplier.verification_status <> 'verified' OR supplier.country_code IS DISTINCT FROM p_country
       OR supplier.settlement_channel IS DISTINCT FROM p_channel OR NOT private.finance_site_scope(invoice.site_id, invoice.country_code)
       OR invoice.country_code IS DISTINCT FROM p_country OR invoice.currency IS DISTINCT FROM p_currency
       OR invoice.status NOT IN ('Approved','Partially_Paid') OR invoice.payment_run_id IS NOT NULL
       OR invoice.total_amount <= invoice.amount_paid THEN RAISE EXCEPTION 'Invoices require verified suppliers and one matching cashless settlement channel'; END IF;
    n := n + 1; total := total + invoice.total_amount - invoice.amount_paid;
  END LOOP;
  IF n <> cardinality(p_ids) THEN RAISE EXCEPTION 'One or more invoices unavailable'; END IF;
  INSERT INTO public.payment_runs(run_number,country_code,currency,total_invoices,total_amount,status,created_by_id,created_by_name,payment_channel)
  VALUES('PR-'||p_country||'-'||gen_random_uuid()::text,p_country,p_currency,n,total,'Pending_Approval',actor.id,actor.name,p_channel) RETURNING * INTO run;
  UPDATE public.vendor_invoices SET payment_run_id = run.id WHERE id = ANY(p_ids);
  RETURN to_jsonb(run);
END;
$function$;
REVOKE ALL ON FUNCTION private.create_payment_run_atomic(uuid[], text, text, text) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.create_payment_run_atomic(p_ids uuid[], p_country text, p_currency text, p_channel text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
  SELECT private.create_payment_run_atomic(p_ids, p_country, p_currency, p_channel);
$function$;
REVOKE ALL ON FUNCTION public.create_payment_run_atomic(uuid[], text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_payment_run_atomic(uuid[], text, text, text) TO authenticated;
