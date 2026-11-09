-- Avoid PL/pgSQL column/variable ambiguity in the Country MD decision guard.
BEGIN;
CREATE OR REPLACE FUNCTION private.guard_country_md_po_decision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
DECLARE actor public.employees%ROWTYPE; v_actor_country text; order_country text;
 regional_limit numeric := 10000000; country_limit numeric := 100000000; order_region text;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid();
 IF actor.role IS DISTINCT FROM 'country_managing_director' THEN RETURN NEW; END IF;
 IF (NEW.status,NEW.approved_by,NEW.approved_at,NEW.approver_employee_id,NEW.approver_role,
     NEW.rejected_by,NEW.rejected_at,NEW.hq_approved_by,NEW.hq_approved_at) IS NOT DISTINCT FROM
    (OLD.status,OLD.approved_by,OLD.approved_at,OLD.approver_employee_id,OLD.approver_role,
     OLD.rejected_by,OLD.rejected_at,OLD.hq_approved_by,OLD.hq_approved_at) THEN RETURN NEW; END IF;
 -- Ordinary preparation, receiving and lifecycle transitions retain their existing guards.
 IF NEW.status NOT IN ('Approved','Rejected') AND NEW.approved_at IS NOT DISTINCT FROM OLD.approved_at
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by
    AND NEW.rejected_at IS NOT DISTINCT FROM OLD.rejected_at
    AND NEW.rejected_by IS NOT DISTINCT FROM OLD.rejected_by THEN RETURN NEW; END IF;
 SELECT upper(s.country) INTO v_actor_country FROM public.sites s WHERE s.id=actor.site_id;
 SELECT upper(s.country),coalesce(OLD.region_code,s.region_code)
 INTO order_country,order_region FROM public.sites s WHERE s.id=OLD.site_id;
 IF lower(coalesce(actor.status,''))<>'active' OR v_actor_country IS NULL OR order_country IS NULL
    OR v_actor_country IS DISTINCT FROM order_country OR v_actor_country IS DISTINCT FROM upper(OLD.country_code)
    OR OLD.status NOT IN ('Draft','Pending') OR NEW.status<>'Approved'
    OR NEW.approver_employee_id IS DISTINCT FROM actor.id::text
    OR NEW.approver_role IS DISTINCT FROM actor.role
    OR nullif(btrim(NEW.approval_reason_code),'') IS NULL THEN
  RAISE EXCEPTION 'Independent same-country Country MD approval required' USING ERRCODE='42501';
 END IF;
 IF lower(btrim(coalesce(OLD.created_by,''))) IN(lower(btrim(actor.name)),actor.id::text)
    OR lower(btrim(coalesce(OLD.requested_by,''))) IN(lower(btrim(actor.name)),actor.id::text) THEN
  RAISE EXCEPTION 'PO creator or requester cannot approve their own order' USING ERRCODE='42501';
 END IF;
 IF (NEW.total_amount,NEW.supplier_id,NEW.currency,NEW.payment_terms,NEW.site_id,NEW.country_code,NEW.region_code)
    IS DISTINCT FROM (OLD.total_amount,OLD.supplier_id,OLD.currency,OLD.payment_terms,OLD.site_id,OLD.country_code,OLD.region_code)
    OR OLD.total_amount IS NULL OR OLD.total_amount<0 THEN
  RAISE EXCEPTION 'Approval cannot change PO financial terms or scope' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(g.po_country_limit,100000000) INTO country_limit
 FROM public.country_governance_limits g WHERE upper(g.country_code)=v_actor_country;
 country_limit:=coalesce(country_limit,100000000);
 IF OLD.total_amount>country_limit THEN
  RAISE EXCEPTION 'Order exceeds country authority; Group Executive sign-off required' USING ERRCODE='42501';
 END IF;
 IF order_region IS NOT NULL THEN
  SELECT r.autonomous_po_limit INTO regional_limit FROM public.regions r
  WHERE r.code=order_region AND upper(r.country)=v_actor_country AND lower(r.status)='active';
  IF regional_limit IS NULL OR regional_limit<0 THEN
   RAISE EXCEPTION 'Active same-country regional PO limit required' USING ERRCODE='42501';
  END IF;
 END IF;
 IF OLD.total_amount>regional_limit AND (OLD.finance_cleared_by_employee_id IS NULL
    OR OLD.finance_cleared_by_employee_id=actor.id OR OLD.finance_cleared_at IS NULL
    OR OLD.finance_cleared_amount IS DISTINCT FROM OLD.total_amount
    OR OLD.finance_cleared_supplier_id IS DISTINCT FROM OLD.supplier_id
    OR OLD.finance_cleared_currency IS DISTINCT FROM OLD.currency
    OR OLD.finance_cleared_payment_terms IS DISTINCT FROM OLD.payment_terms
    OR (NEW.finance_cleared_by_employee_id,NEW.finance_cleared_at,NEW.finance_cleared_amount,
        NEW.finance_cleared_supplier_id,NEW.finance_cleared_currency,NEW.finance_cleared_payment_terms)
       IS DISTINCT FROM (OLD.finance_cleared_by_employee_id,OLD.finance_cleared_at,OLD.finance_cleared_amount,
        OLD.finance_cleared_supplier_id,OLD.finance_cleared_currency,OLD.finance_cleared_payment_terms)) THEN
  RAISE EXCEPTION 'Current independent finance clearance required above regional limit' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$guard$;
COMMIT;
