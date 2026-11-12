-- 20261113_payment_run_approval_and_settlement.sql
-- Adds server-enforced AP payment run approval, manual settlement, cancellation,
-- 4-eyes segregation of duties, and atomic vendor_invoices Paid reconciliation.

CREATE INDEX IF NOT EXISTS idx_payment_runs_country_created_at
  ON public.payment_runs (country_code, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_vendor_invoices_payment_run_id
  ON public.vendor_invoices (payment_run_id)
  WHERE payment_run_id IS NOT NULL;

CREATE OR REPLACE FUNCTION private.guard_payment_run_document()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor public.employees%ROWTYPE;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF (NEW.country_code, NEW.currency, NEW.total_amount, NEW.total_invoices, NEW.created_by_id, NEW.run_number)
     IS DISTINCT FROM
     (OLD.country_code, OLD.currency, OLD.total_amount, OLD.total_invoices, OLD.created_by_id, OLD.run_number) THEN
    RAISE EXCEPTION 'Payment run membership and totals are immutable';
  END IF;

  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(coalesce(status, 'active')) = 'active';

  IF actor.id IS NULL
     OR NOT public.is_country_in_my_authorized_scope(OLD.country_code)
     OR public.normalize_role(actor.role) NOT IN (
       'group_ceo',
       'country_managing_director',
       'country_finance_director',
       'cfo'
     ) THEN
    RAISE EXCEPTION 'Authorized country finance approver required' USING ERRCODE = '42501';
  END IF;

  IF OLD.status IN ('Completed', 'Cancelled') THEN
    RAISE EXCEPTION 'Completed or cancelled payment runs are immutable';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'Draft' AND NEW.status IN ('Pending_Approval', 'Cancelled'))
      OR (OLD.status = 'Pending_Approval' AND NEW.status IN ('Approved', 'Completed', 'Cancelled'))
      OR (OLD.status = 'Approved' AND NEW.status IN ('Processing', 'Completed', 'Cancelled'))
      OR (OLD.status = 'Processing' AND NEW.status IN ('Completed', 'Cancelled'))
    ) THEN
      RAISE EXCEPTION 'Invalid payment run status transition from % to %', OLD.status, NEW.status;
    END IF;

    IF NEW.status IN ('Approved', 'Processing', 'Completed') THEN
      IF OLD.created_by_id IS NULL OR actor.id = OLD.created_by_id THEN
        RAISE EXCEPTION 'Maker-checker violation: payment run creator cannot approve or settle their own run'
          USING ERRCODE = '42501';
      END IF;
      NEW.approved_by_id := COALESCE(OLD.approved_by_id, actor.id);
      NEW.approved_by_name := COALESCE(OLD.approved_by_name, actor.name);
      NEW.approved_at := COALESCE(OLD.approved_at, now());
    END IF;

    IF NEW.status IN ('Completed', 'Cancelled')
       AND coalesce(current_setting('siifmart.payment_run_rpc', true), '') <> '1' THEN
      RAISE EXCEPTION 'Use atomic payment run settlement or cancellation RPCs to finalize runs'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status = 'Completed' AND length(btrim(coalesce(NEW.bank_reference, ''))) < 4 THEN
    RAISE EXCEPTION 'Manual bank or mobile money settlement reference (minimum 4 characters) is required';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS zz_payment_run_document ON public.payment_runs;
CREATE TRIGGER zz_payment_run_document
  BEFORE UPDATE ON public.payment_runs
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_payment_run_document();

CREATE OR REPLACE FUNCTION private.approve_payment_run_atomic(
  p_run_id uuid,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor public.employees%ROWTYPE;
  run_rec public.payment_runs%ROWTYPE;
  v_notes text;
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(coalesce(status, 'active')) = 'active';

  IF actor.id IS NULL
     OR public.normalize_role(actor.role) NOT IN (
       'group_ceo',
       'country_managing_director',
       'country_finance_director',
       'cfo'
     ) THEN
    RAISE EXCEPTION 'Authorized finance approver required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO run_rec
  FROM public.payment_runs
  WHERE id = p_run_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment run not found';
  END IF;

  IF NOT public.is_country_in_my_authorized_scope(run_rec.country_code) THEN
    RAISE EXCEPTION 'Unauthorized country scope for payment run' USING ERRCODE = '42501';
  END IF;

  IF run_rec.status <> 'Pending_Approval' THEN
    RAISE EXCEPTION 'Payment run must be Pending_Approval to approve (current: %)', run_rec.status;
  END IF;

  IF run_rec.created_by_id IS NULL OR actor.id = run_rec.created_by_id THEN
    RAISE EXCEPTION 'Maker-checker violation: payment run creator cannot approve their own run'
      USING ERRCODE = '42501';
  END IF;

  v_notes := NULLIF(btrim(coalesce(p_notes, '')), '');

  UPDATE public.payment_runs
  SET status = 'Approved',
      approved_by_id = actor.id,
      approved_by_name = actor.name,
      approved_at = now(),
      notes = COALESCE(v_notes, notes),
      updated_at = now()
  WHERE id = run_rec.id
  RETURNING * INTO run_rec;

  RETURN to_jsonb(run_rec);
END;
$function$;

CREATE OR REPLACE FUNCTION public.approve_payment_run_atomic(
  p_run_id uuid,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.approve_payment_run_atomic(p_run_id, p_notes);
$function$;

CREATE OR REPLACE FUNCTION private.settle_payment_run_atomic(
  p_run_id uuid,
  p_reference text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor public.employees%ROWTYPE;
  run_rec public.payment_runs%ROWTYPE;
  inv public.vendor_invoices%ROWTYPE;
  v_ref text;
  v_notes text;
  n_locked integer := 0;
  n_updated integer := 0;
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(coalesce(status, 'active')) = 'active';

  IF actor.id IS NULL
     OR public.normalize_role(actor.role) NOT IN (
       'group_ceo',
       'country_managing_director',
       'country_finance_director',
       'cfo'
     ) THEN
    RAISE EXCEPTION 'Authorized finance approver required' USING ERRCODE = '42501';
  END IF;

  v_ref := btrim(coalesce(p_reference, ''));
  IF length(v_ref) < 4 THEN
    RAISE EXCEPTION 'Manual bank or mobile money settlement reference (minimum 4 characters) is required';
  END IF;

  SELECT * INTO run_rec
  FROM public.payment_runs
  WHERE id = p_run_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment run not found';
  END IF;

  IF NOT public.is_country_in_my_authorized_scope(run_rec.country_code) THEN
    RAISE EXCEPTION 'Unauthorized country scope for payment run' USING ERRCODE = '42501';
  END IF;

  IF run_rec.status NOT IN ('Pending_Approval', 'Approved', 'Processing') THEN
    RAISE EXCEPTION 'Payment run cannot be settled from status %', run_rec.status;
  END IF;

  IF run_rec.created_by_id IS NULL OR actor.id = run_rec.created_by_id THEN
    RAISE EXCEPTION 'Maker-checker violation: payment run creator cannot settle their own run'
      USING ERRCODE = '42501';
  END IF;

  FOR inv IN
    SELECT *
    FROM public.vendor_invoices
    WHERE payment_run_id = run_rec.id
    ORDER BY id
    FOR UPDATE
  LOOP
    IF NOT private.finance_site_scope(inv.site_id, inv.country_code) THEN
      RAISE EXCEPTION 'Unauthorized site scope for invoice %', inv.invoice_number USING ERRCODE = '42501';
    END IF;
    IF inv.country_code IS DISTINCT FROM run_rec.country_code
       OR inv.currency IS DISTINCT FROM run_rec.currency THEN
      RAISE EXCEPTION 'Invoice % country or currency mismatches payment run', inv.invoice_number;
    END IF;
    IF inv.status NOT IN ('Approved', 'Partially_Paid') THEN
      RAISE EXCEPTION 'Invoice % must be Approved or Partially_Paid before settlement (current: %)',
        inv.invoice_number, inv.status;
    END IF;
    n_locked := n_locked + 1;
  END LOOP;

  IF n_locked = 0 OR n_locked <> run_rec.total_invoices THEN
    RAISE EXCEPTION 'Linked invoice count (%) does not match payment run total (%)',
      n_locked, run_rec.total_invoices;
  END IF;

  PERFORM set_config('siifmart.payment_run_rpc', '1', true);

  UPDATE public.vendor_invoices
  SET amount_paid = total_amount,
      status = 'Paid',
      updated_at = now()
  WHERE payment_run_id = run_rec.id
    AND status IN ('Approved', 'Partially_Paid');

  GET DIAGNOSTICS n_updated = ROW_COUNT;
  IF n_updated <> n_locked THEN
    RAISE EXCEPTION 'Failed to mark all payment run invoices as Paid';
  END IF;

  v_notes := NULLIF(btrim(coalesce(p_notes, '')), '');

  UPDATE public.payment_runs
  SET status = 'Completed',
      bank_reference = v_ref,
      approved_by_id = COALESCE(approved_by_id, actor.id),
      approved_by_name = COALESCE(approved_by_name, actor.name),
      approved_at = COALESCE(approved_at, now()),
      notes = COALESCE(v_notes, notes),
      updated_at = now()
  WHERE id = run_rec.id
  RETURNING * INTO run_rec;

  RETURN to_jsonb(run_rec);
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_payment_run_atomic(
  p_run_id uuid,
  p_reference text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.settle_payment_run_atomic(p_run_id, p_reference, p_notes);
$function$;

CREATE OR REPLACE FUNCTION private.cancel_payment_run_atomic(
  p_run_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor public.employees%ROWTYPE;
  run_rec public.payment_runs%ROWTYPE;
  inv public.vendor_invoices%ROWTYPE;
  v_reason text;
  n_locked integer := 0;
BEGIN
  SELECT * INTO actor
  FROM public.employees
  WHERE id = auth.uid()
    AND lower(coalesce(status, 'active')) = 'active';

  IF actor.id IS NULL
     OR public.normalize_role(actor.role) NOT IN (
       'group_ceo',
       'country_managing_director',
       'country_finance_director',
       'cfo'
     ) THEN
    RAISE EXCEPTION 'Authorized finance approver required' USING ERRCODE = '42501';
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF length(v_reason) < 4 THEN
    RAISE EXCEPTION 'Cancellation reason (minimum 4 characters) is required';
  END IF;

  SELECT * INTO run_rec
  FROM public.payment_runs
  WHERE id = p_run_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment run not found';
  END IF;

  IF NOT public.is_country_in_my_authorized_scope(run_rec.country_code) THEN
    RAISE EXCEPTION 'Unauthorized country scope for payment run' USING ERRCODE = '42501';
  END IF;

  IF run_rec.status NOT IN ('Draft', 'Pending_Approval', 'Approved', 'Processing') THEN
    RAISE EXCEPTION 'Payment run cannot be cancelled from status %', run_rec.status;
  END IF;

  FOR inv IN
    SELECT *
    FROM public.vendor_invoices
    WHERE payment_run_id = run_rec.id
    ORDER BY id
    FOR UPDATE
  LOOP
    IF NOT private.finance_site_scope(inv.site_id, inv.country_code) THEN
      RAISE EXCEPTION 'Unauthorized site scope for invoice %', inv.invoice_number USING ERRCODE = '42501';
    END IF;
    IF inv.status = 'Paid' THEN
      RAISE EXCEPTION 'Cannot cancel payment run with Paid invoice %', inv.invoice_number;
    END IF;
    n_locked := n_locked + 1;
  END LOOP;

  PERFORM set_config('siifmart.payment_run_rpc', '1', true);

  IF n_locked > 0 THEN
    UPDATE public.vendor_invoices
    SET payment_run_id = NULL,
        updated_at = now()
    WHERE payment_run_id = run_rec.id;
  END IF;

  UPDATE public.payment_runs
  SET status = 'Cancelled',
      notes = CASE
        WHEN nullif(btrim(coalesce(notes, '')), '') IS NOT NULL
          THEN btrim(notes) || ' | Cancelled by ' || actor.name || ': ' || v_reason
        ELSE 'Cancelled by ' || actor.name || ': ' || v_reason
      END,
      updated_at = now()
  WHERE id = run_rec.id
  RETURNING * INTO run_rec;

  RETURN to_jsonb(run_rec);
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_payment_run_atomic(
  p_run_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO ''
AS $function$
  SELECT private.cancel_payment_run_atomic(p_run_id, p_reason);
$function$;

REVOKE ALL ON FUNCTION private.guard_payment_run_document() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.approve_payment_run_atomic(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.settle_payment_run_atomic(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.cancel_payment_run_atomic(uuid, text) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.approve_payment_run_atomic(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_payment_run_atomic(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_payment_run_atomic(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.approve_payment_run_atomic(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.settle_payment_run_atomic(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_payment_run_atomic(uuid, text) TO authenticated;
