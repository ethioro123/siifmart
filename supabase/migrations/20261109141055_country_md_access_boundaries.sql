-- Country MD approval consistency and fail-closed country scope.
BEGIN;
CREATE OR REPLACE FUNCTION public.is_site_in_my_authorized_scope(p_site_id text, p_country_code text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp' AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees actor
    LEFT JOIN public.sites actor_site ON actor_site.id = actor.site_id
    JOIN public.sites target_site
      ON target_site.id::text = p_site_id OR target_site.code = p_site_id
    WHERE actor.id = auth.uid()
      AND lower(coalesce(actor.status, '')) = 'active'
      AND (p_country_code IS NULL OR upper(p_country_code) = upper(target_site.country))
      AND (
        (public.normalize_role(actor.role) = 'area_operations_manager'
          AND target_site.type = 'Store'
          AND target_site.area_manager_id = actor.id
          AND upper(actor_site.country) = upper(target_site.country)
          AND coalesce(actor.region_code, actor_site.region_code) = target_site.region_code)
        OR (public.normalize_role(actor.role) <> 'area_operations_manager' AND (
          public.normalize_role(actor.role) IN
            ('group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_cmo',
             'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae')
          OR (nullif(btrim(actor_site.country), '') IS NOT NULL
            AND upper(actor_site.country) = upper(target_site.country)
            AND (
              public.normalize_role(actor.role) IN
                ('country_managing_director', 'country_operations_director',
                 'country_finance_director', 'country_commercial_director',
                 'country_supply_chain_director', 'country_hr_director',
                 'country_technology_director', 'country_compliance_manager', 'auditor')
              OR (public.normalize_role(actor.role) IN
                    ('regional_operations_manager', 'regional_supply_chain_manager',
                     'regional_procurement_manager', 'regional_finance_manager',
                     'regional_merchandising_manager', 'regional_hr_manager',
                     'regional_logistics_manager', 'regional_security_manager',
                     'regional_it_manager', 'regional_compliance_manager',
                     'inventory_manager', 'vendor_relations_manager', 'cs_manager')
                  AND coalesce(actor.region_code, actor_site.region_code) IS NOT NULL
                  AND lower(coalesce(actor.region_code, actor_site.region_code)) = lower(target_site.region_code))
              OR (public.normalize_role(actor.role) IN
                    ('inventory_manager', 'vendor_relations_manager', 'cs_manager')
                  AND actor.region_code IS NULL AND actor_site.region_code IS NULL
                  AND coalesce(actor.scope_level, 'HQ') = 'HQ')
              OR actor.site_id = target_site.id
            ))
        ))
      )
  );
$function$;

-- Preserve the deployed workflow in each environment; add only the missing Country MD.
DO $patch$
DECLARE signature text; definition text; original text;
BEGIN
 FOREACH signature IN ARRAY ARRAY[
  'public.approve_purchase_order(uuid,text,text,text,text,text,text)',
  'private.guard_procurement_order_decision()',
  'private.guard_purchase_order_approval_policy()'
 ] LOOP
  definition := pg_get_functiondef(signature::regprocedure);
  original := definition;
  IF signature LIKE 'public.approve_purchase_order%' AND position('''country_managing_director''' IN definition)=0 THEN
   definition := replace(definition,
    '''group_ceo'',''group_ceo'',''country_commercial_director'',''regional_procurement_manager''',
    '''group_ceo'',''country_managing_director'',''country_commercial_director'',''regional_procurement_manager''');
   IF definition=original THEN RAISE EXCEPTION 'Unrecognized PO approval function'; END IF;
  ELSIF signature='private.guard_procurement_order_decision()' THEN
   definition := replace(definition,
    '''group_ceo'', ''country_commercial_director'', ''regional_procurement_manager''',
    '''group_ceo'', ''country_managing_director'', ''country_commercial_director'', ''regional_procurement_manager''');
   IF definition=original AND position('''country_managing_director''' IN definition)=0 THEN
    RAISE EXCEPTION 'Unrecognized procurement decision guard';
   END IF;
  ELSIF signature='private.guard_purchase_order_approval_policy()' THEN
   definition := replace(definition,
    '''country_commercial_director'',''regional_procurement_manager'',''group_ceo'',''group_ceo''',
    '''country_managing_director'',''country_commercial_director'',''regional_procurement_manager'',''group_ceo'',''group_ceo''');
   definition := replace(definition,
    '''country_commercial_director'',''group_ceo'',''group_ceo''',
    '''country_managing_director'',''country_commercial_director'',''group_ceo'',''group_ceo''');
   IF definition=original AND position('''country_managing_director''' IN definition)=0 THEN
    RAISE EXCEPTION 'Unrecognized PO policy guard';
   END IF;
  END IF;
  IF definition<>original THEN EXECUTE definition; END IF;
 END LOOP;
END;
$patch$;

-- The additional role must pass the same checks even through a direct table update.
CREATE OR REPLACE FUNCTION private.guard_country_md_po_decision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $guard$
DECLARE actor public.employees%ROWTYPE; country text; order_country text;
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
 SELECT upper(s.country) INTO country FROM public.sites s WHERE s.id=actor.site_id;
 SELECT upper(s.country),coalesce(OLD.region_code,s.region_code)
 INTO order_country,order_region FROM public.sites s WHERE s.id=OLD.site_id;
 IF lower(coalesce(actor.status,''))<>'active' OR country IS NULL OR order_country IS NULL
    OR country IS DISTINCT FROM order_country OR country IS DISTINCT FROM upper(OLD.country_code)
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
 FROM public.country_governance_limits g WHERE upper(g.country_code)=country;
 country_limit:=coalesce(country_limit,100000000);
 IF OLD.total_amount>country_limit THEN
  RAISE EXCEPTION 'Order exceeds country authority; Group Executive sign-off required' USING ERRCODE='42501';
 END IF;
 IF order_region IS NOT NULL THEN
  SELECT r.autonomous_po_limit INTO regional_limit FROM public.regions r
  WHERE r.code=order_region AND upper(r.country)=country AND lower(r.status)='active';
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
REVOKE ALL ON FUNCTION private.guard_country_md_po_decision() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE TRIGGER guard_country_md_po_decision BEFORE UPDATE ON public.purchase_orders
 FOR EACH ROW EXECUTE FUNCTION private.guard_country_md_po_decision();

COMMIT;
