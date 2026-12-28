-- Production RPC Repair Migration (2026-12-29)
-- 1. Grant EXECUTE to authenticated on the 14 private.* SECURITY DEFINER functions
--    invoked by public.* SECURITY INVOKER wrappers (fixing 42501 permission denied).
-- 2. Deploy the 5 missing HR & Disciplinary RPCs (review_employee_change,
--    review_salary_request, list_disciplinary_records, issue_disciplinary_notice,
--    disciplinary_decision) with full staging parity, triggers, and privacy redaction.

BEGIN;

-- ============================================================================
-- PART 1: Fix missing authenticated EXECUTE grants on 14 private.* RPC targets
-- ============================================================================
REVOKE ALL ON FUNCTION
  private.approve_manufacturer_price_list(uuid),
  private.approve_payment_run_atomic(uuid, text),
  private.cancel_payment_run_atomic(uuid, text),
  private.create_manufacturer_price_list(uuid, uuid, bigint, date, date),
  private.create_payment_run_atomic(uuid[], text, text, text),
  private.list_competitive_sourcing_work(text, integer, integer),
  private.list_my_market_pulse(integer, integer),
  private.open_sourcing_week(text, date, timestamp with time zone),
  private.procurement_verify_supplier(uuid),
  private.set_product_sourcing_mode(uuid, text),
  private.settle_payment_run_atomic(uuid, text, text),
  private.settlement_verify_supplier(uuid, text, text, text),
  private.submit_competitive_offer(uuid, bigint, bigint, bigint, text),
  private.submit_market_pulse_quote(uuid, bigint, text, text, text, boolean, text, bigint, text, text, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  private.approve_manufacturer_price_list(uuid),
  private.approve_payment_run_atomic(uuid, text),
  private.cancel_payment_run_atomic(uuid, text),
  private.create_manufacturer_price_list(uuid, uuid, bigint, date, date),
  private.create_payment_run_atomic(uuid[], text, text, text),
  private.list_competitive_sourcing_work(text, integer, integer),
  private.list_my_market_pulse(integer, integer),
  private.open_sourcing_week(text, date, timestamp with time zone),
  private.procurement_verify_supplier(uuid),
  private.set_product_sourcing_mode(uuid, text),
  private.settle_payment_run_atomic(uuid, text, text),
  private.settlement_verify_supplier(uuid, text, text, text),
  private.submit_competitive_offer(uuid, bigint, bigint, bigint, text),
  private.submit_market_pulse_quote(uuid, bigint, text, text, text, boolean, text, bigint, text, text, text)
TO authenticated;

-- ============================================================================
-- PART 2: Shared HR role hierarchy helper
-- ============================================================================
CREATE OR REPLACE FUNCTION private.employee_role_rank(p_role text)
RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce((
    SELECT rank FROM (VALUES
      ('group_ceo',100),('group_coo',99),('group_cfo',99),('group_cco',99),('group_cmo',99),
      ('group_csco',99),('group_chro',99),('group_cto',99),('group_cio',99),('group_clco',99),('group_cae',99),
      ('country_managing_director',98),('country_operations_director',97),('country_finance_director',97),
      ('country_commercial_director',97),('country_supply_chain_director',97),('country_hr_director',97),
      ('country_technology_director',97),('country_compliance_manager',97),
      ('regional_operations_manager',90),('area_operations_manager',88),('regional_supply_chain_manager',83),
      ('regional_procurement_manager',81),('regional_finance_manager',81),('regional_merchandising_manager',81),
      ('regional_hr_manager',81),('regional_logistics_manager',81),('regional_security_manager',81),
      ('regional_it_manager',81),('regional_compliance_manager',81),
      ('store_manager',80),('warehouse_manager',80),('warehouse_operations_manager',78),
      ('transport_fleet_manager',78),('inventory_manager',80),
      ('cs_manager',60),('assistant_store_manager',60),('vendor_relations_manager',60),
      ('fleet_maintenance_supervisor',58),('inventory_control_supervisor',57),
      ('shift_supervisor',56),('stock_control_supervisor',56),('receiving_supervisor',56),
      ('pos_supervisor',56),('putaway_replenishment_supervisor',56),('picking_supervisor',56),
      ('packing_supervisor',56),('dispatch_supervisor',56),('returns_waste_supervisor',56),
      ('inbound_operations_supervisor',56),('outbound_operations_supervisor',56),
      ('receiving_team_leader',50),('picking_team_leader',50),('packing_team_leader',50),('dispatch_team_leader',50),
      ('store_operations_auditor',45),('auditor',40),('payroll_specialist',40),
      ('treasury_officer',38),('tax_compliance_officer',38),('credit_control_officer',36),('cash_office_officer',36),
      ('accountant',35),('data_analyst',35),('training_coordinator',35),('talent_recruiter',35),
      ('hr_generalist',35),('merchandising_specialist',35),('customs_import_specialist',35),
      ('it_support',35),('dispatcher',35),
      ('buyer',30),('demand_planner',30),('replenishment_planner',30),('inbound_qc_inspector',30),
      ('loss_prevention',30),('cashier',30),('store_associate',28),('sales_associate',28),
      ('inventory_controller',26),('stock_counter',25),('merchandiser',25),('inventory_specialist',25),
      ('customer_service',25),('stock_clerk',25),
      ('receiving_operator',24),('putaway_operator',24),('replenishment_operator',24),
      ('dispatch_operator',24),('returns_operator',24),('fleet_mechanic',24),('warehouse_administrator',24),
      ('picker',22),('packer',22),('receiver',22),('returns_clerk',22),('driver',20),('forklift_operator',20)
    ) r(role, rank) WHERE role = p_role
  ), 0);
$$;
REVOKE ALL ON FUNCTION private.employee_role_rank(text) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- PART 3: Atomic Employee Change Reviews (review_employee_change)
-- ============================================================================
ALTER TABLE public.employee_change_requests
  ADD COLUMN IF NOT EXISTS requested_by_id uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS original_fields jsonb;

CREATE TABLE IF NOT EXISTS private.employee_change_signatures (
  request_id uuid REFERENCES public.employee_change_requests(id),
  authority text NOT NULL,
  actor_id uuid NOT NULL REFERENCES public.employees(id),
  signed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, authority),
  UNIQUE (request_id, actor_id)
);
ALTER TABLE private.employee_change_signatures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.employee_change_signatures FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.employee_change_department(p_field text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_field = 'salary' THEN 'Finance Department'
    WHEN p_field IN ('name','age','date_of_birth','national_id_number') THEN 'Executive / Compliance'
    WHEN p_field IN ('role','status','department','site_id','region_code','scope_level') THEN 'Operations Management'
    ELSE 'Human Resources'
  END;
$$;

CREATE OR REPLACE FUNCTION private.guard_employee_change_request()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  e public.employees%ROWTYPE;
  actor public.employees%ROWTYPE;
  pair record;
  key text;
  proposal jsonb := '{}';
  original jsonb := '{}';
  authorities jsonb;
BEGIN
  IF auth.role() = 'service_role' THEN RETURN NEW; END IF;
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND status = 'Active';
  SELECT * INTO e FROM public.employees WHERE id = NEW.employee_id FOR SHARE;
  IF actor.id IS NULL OR e.id IS NULL OR NOT private.hr_site_scope(e.site_id::text, NEW.country_code)
     OR NOT EXISTS (SELECT 1 FROM public.sites WHERE id = e.site_id AND country = NEW.country_code) THEN
    RAISE EXCEPTION 'Scoped employee change required' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF current_setting('siifmart.employee_review', true) IS DISTINCT FROM NEW.id::text THEN
      RAISE EXCEPTION 'Use the trusted employee review command' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status <> 'pending' OR NEW.approved_by IS NOT NULL OR NEW.rejected_by IS NOT NULL OR length(btrim(NEW.reason)) < 10 THEN
    RAISE EXCEPTION 'Pending proposal and reason required';
  END IF;
  FOR pair IN SELECT * FROM jsonb_each(NEW.full_proposed_employee) LOOP
    key := CASE pair.key
      WHEN 'siteId' THEN 'site_id'
      WHEN 'regionCode' THEN 'region_code'
      WHEN 'scopeLevel' THEN 'scope_level'
      WHEN 'dateOfBirth' THEN 'date_of_birth'
      WHEN 'nationalIdNumber' THEN 'national_id_number'
      WHEN 'emergencyContact' THEN 'emergency_contact'
      WHEN 'jobTitle' THEN 'job_title'
      ELSE pair.key
    END;
    IF key = ANY(ARRAY['name','role','salary','status','department','site_id','region_code','scope_level','age','date_of_birth','national_id_number','phone','address','emergency_contact','specialization','job_title'])
       AND pair.value IS DISTINCT FROM to_jsonb(e)->key THEN
      IF actor.id = e.id AND key IN ('role','salary','status','site_id','region_code','scope_level','department') THEN
        RAISE EXCEPTION 'Self-promotion and self-compensation proposals prohibited';
      END IF;
      proposal := proposal || jsonb_build_object(key, pair.value);
      original := original || jsonb_build_object(key, to_jsonb(e)->key);
    END IF;
  END LOOP;
  IF proposal = '{}' THEN RAISE EXCEPTION 'No changed employee fields'; END IF;
  IF proposal ? 'site_id' AND NOT EXISTS (SELECT 1 FROM public.sites WHERE id::text = proposal->>'site_id' AND country = NEW.country_code) THEN
    RAISE EXCEPTION 'Employee transfer must stay within country';
  END IF;
  SELECT jsonb_agg(DISTINCT private.employee_change_department(k)) INTO authorities FROM jsonb_object_keys(proposal) k;
  NEW.full_proposed_employee := proposal;
  NEW.original_fields := original;
  NEW.required_approvers := authorities;
  NEW.requested_by_id := actor.id;
  NEW.requested_by := actor.name;
  NEW.requested_by_role := actor.role;
  NEW.requested_at := now();
  NEW.site_id := e.site_id::text;
  NEW.employee_name := e.name;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.employee_change_department(text), private.guard_employee_change_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_employee_change_request ON public.employee_change_requests;
CREATE TRIGGER zz_employee_change_request
  BEFORE INSERT OR UPDATE ON public.employee_change_requests
  FOR EACH ROW EXECUTE FUNCTION private.guard_employee_change_request();
REVOKE UPDATE, DELETE ON public.employee_change_requests FROM authenticated, anon;

CREATE OR REPLACE FUNCTION private.review_employee_change(p_request uuid, p_approve boolean, p_notes text)
RETURNS public.employee_change_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.employee_change_requests%ROWTYPE;
  actor public.employees%ROWTYPE;
  e public.employees%ROWTYPE;
  pair record;
  authority text;
  allowed text[];
  signed integer;
  updated public.employees%ROWTYPE;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND status = 'Active';
  SELECT * INTO r FROM public.employee_change_requests WHERE id = p_request FOR UPDATE;
  SELECT * INTO e FROM public.employees WHERE id = r.employee_id FOR UPDATE;
  IF actor.id IS NULL OR r.id IS NULL OR r.status <> 'pending' OR r.requested_by_id IS NULL OR r.original_fields IS NULL
     OR actor.id IN (r.employee_id, r.requested_by_id) OR NOT private.hr_site_scope(e.site_id::text, r.country_code)
     OR (actor.role <> 'group_ceo' AND private.employee_role_rank(actor.role) <= private.employee_role_rank(e.role)) THEN
    RAISE EXCEPTION 'Independent authorized reviewer and pending current proposal required' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_notes, ''))) NOT BETWEEN 3 AND 1200 THEN
    RAISE EXCEPTION 'Decision reason required';
  END IF;
  allowed := CASE actor.role
    WHEN 'group_ceo' THEN ARRAY['Executive / Compliance','Finance Department','Operations Management','Human Resources']
    WHEN 'country_managing_director' THEN ARRAY['Executive / Compliance','Finance Department','Operations Management','Human Resources']
    WHEN 'country_compliance_manager' THEN ARRAY['Executive / Compliance']
    WHEN 'group_cfo' THEN ARRAY['Finance Department']
    WHEN 'country_finance_director' THEN ARRAY['Finance Department']
    WHEN 'regional_finance_manager' THEN ARRAY['Finance Department']
    WHEN 'country_hr_director' THEN ARRAY['Human Resources']
    WHEN 'regional_hr_manager' THEN ARRAY['Human Resources']
    WHEN 'hr_generalist' THEN ARRAY['Human Resources']
    WHEN 'country_operations_director' THEN ARRAY['Operations Management']
    WHEN 'regional_operations_manager' THEN ARRAY['Operations Management']
    WHEN 'warehouse_manager' THEN ARRAY['Operations Management']
    WHEN 'store_manager' THEN ARRAY['Operations Management']
    ELSE ARRAY[]::text[]
  END;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(r.required_approvers) a WHERE a = ANY(allowed)) THEN
    RAISE EXCEPTION 'Required department authority missing' USING ERRCODE = '42501';
  END IF;
  FOR pair IN SELECT * FROM jsonb_each(r.original_fields) LOOP
    IF to_jsonb(e)->pair.key IS DISTINCT FROM pair.value THEN
      RAISE EXCEPTION 'Employee changed since this proposal; submit a fresh request';
    END IF;
  END LOOP;
  PERFORM set_config('siifmart.employee_review', r.id::text, true);
  IF NOT p_approve THEN
    UPDATE public.employee_change_requests
    SET status = 'rejected', rejected_by = actor.name, rejected_at = now(), rejection_reason = btrim(p_notes)
    WHERE id = r.id RETURNING * INTO r;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM private.employee_change_signatures WHERE request_id = r.id AND actor_id = actor.id) THEN
      SELECT a INTO authority
      FROM jsonb_array_elements_text(r.required_approvers) a
      WHERE a = ANY(allowed)
        AND NOT EXISTS (SELECT 1 FROM private.employee_change_signatures s WHERE s.request_id = r.id AND s.authority = a)
      ORDER BY a LIMIT 1;
      IF authority IS NOT NULL THEN
        INSERT INTO private.employee_change_signatures(request_id, authority, actor_id) VALUES (r.id, authority, actor.id);
      END IF;
    END IF;
    SELECT count(*) INTO signed FROM private.employee_change_signatures WHERE request_id = r.id;
    IF signed = jsonb_array_length(r.required_approvers) THEN
      UPDATE public.employee_change_requests
      SET status = 'approved', approved_by = actor.name, approved_by_role = actor.role, approved_at = now()
      WHERE id = r.id RETURNING * INTO r;
      PERFORM set_config('siifmart.employee_change', r.id::text, true);
      updated := jsonb_populate_record(e, r.full_proposed_employee);
      UPDATE public.employees
      SET name = updated.name, role = updated.role, salary = updated.salary, status = updated.status,
          department = updated.department, site_id = updated.site_id, region_code = updated.region_code,
          scope_level = updated.scope_level, age = updated.age, date_of_birth = updated.date_of_birth,
          national_id_number = updated.national_id_number, phone = updated.phone, address = updated.address,
          emergency_contact = updated.emergency_contact, specialization = updated.specialization, job_title = updated.job_title
      WHERE id = e.id;
    END IF;
  END IF;
  INSERT INTO public.system_logs(action, module, employee_id, site_id, country_code, entity_id, details)
  VALUES ('EMPLOYEE_CHANGE_REVIEW', 'HR', actor.id::text, r.site_id, r.country_code, r.id::text, jsonb_build_object('status', r.status, 'reason', p_notes)::text);
  RETURN r;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_employee_change(p_request uuid, p_approve boolean, p_notes text)
RETURNS public.employee_change_requests
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.review_employee_change(p_request, p_approve, p_notes);
$$;
REVOKE ALL ON FUNCTION private.review_employee_change(uuid, boolean, text), public.review_employee_change(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.review_employee_change(uuid, boolean, text), public.review_employee_change(uuid, boolean, text) TO authenticated;

-- ============================================================================
-- PART 4: Salary Request Reviews (review_salary_request)
-- ============================================================================
ALTER TABLE public.salary_requests
  ADD COLUMN IF NOT EXISTS requested_by_id uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS approved_by_id uuid REFERENCES public.employees(id);
REVOKE UPDATE, DELETE ON public.salary_requests FROM authenticated, anon;

CREATE OR REPLACE FUNCTION private.guard_salary_request_identity()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor public.employees%ROWTYPE;
  e public.employees%ROWTYPE;
BEGIN
  IF auth.role() = 'service_role' THEN RETURN NEW; END IF;
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND status = 'Active';
  SELECT * INTO e FROM public.employees WHERE id = NEW.employee_id FOR SHARE;
  IF actor.id IS NULL OR e.id IS NULL OR actor.id = e.id OR NOT private.hr_site_scope(e.site_id::text, NEW.country_code) THEN
    RAISE EXCEPTION 'Independent scoped salary authority required' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.proposed_salary < 0 OR NEW.proposed_salary::text IN ('NaN','Infinity','-Infinity') THEN
      RAISE EXCEPTION 'Valid pending salary proposal required';
    END IF;
    NEW.requested_by_id := actor.id;
    NEW.requested_by := actor.name;
    NEW.requested_by_role := actor.role;
    NEW.current_salary := coalesce(e.salary, 0);
    NEW.site_id := e.site_id::text;
    NEW.employee_name := e.name;
  ELSE
    IF current_setting('siifmart.salary_review', true) IS DISTINCT FROM NEW.id::text OR OLD.status <> 'pending' THEN
      RAISE EXCEPTION 'Use the pending salary review command';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_salary_request_identity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_salary_identity ON public.salary_requests;
CREATE TRIGGER zz_salary_identity
  BEFORE INSERT OR UPDATE ON public.salary_requests
  FOR EACH ROW EXECUTE FUNCTION private.guard_salary_request_identity();

CREATE OR REPLACE FUNCTION private.review_salary_request(p_request uuid, p_approve boolean, p_reason text)
RETURNS public.salary_requests
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.salary_requests%ROWTYPE;
  e public.employees%ROWTYPE;
  actor public.employees%ROWTYPE;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND status = 'Active';
  SELECT * INTO r FROM public.salary_requests WHERE id = p_request FOR UPDATE;
  SELECT * INTO e FROM public.employees WHERE id = r.employee_id FOR UPDATE;
  IF actor.id IS NULL OR r.id IS NULL OR r.status <> 'pending' OR r.requested_by_id IS NULL OR actor.id = e.id
     OR (actor.id = r.requested_by_id AND actor.role <> 'group_ceo')
     OR actor.role NOT IN ('group_ceo','group_cfo','country_managing_director','country_finance_director','regional_finance_manager')
     OR NOT private.hr_site_scope(e.site_id::text, r.country_code)
     OR (actor.role <> 'group_ceo' AND private.employee_role_rank(actor.role) <= private.employee_role_rank(e.role)) THEN
    RAISE EXCEPTION 'Independent Finance salary reviewer required' USING ERRCODE = '42501';
  END IF;
  IF coalesce(e.salary, 0) IS DISTINCT FROM r.current_salary THEN
    RAISE EXCEPTION 'Salary changed since proposal; submit a fresh request';
  END IF;
  PERFORM set_config('siifmart.salary_review', r.id::text, true);
  UPDATE public.salary_requests
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      approved_by = CASE WHEN p_approve THEN actor.name END,
      approved_by_role = CASE WHEN p_approve THEN actor.role END,
      approved_by_id = CASE WHEN p_approve THEN actor.id END,
      approved_at = CASE WHEN p_approve THEN now() END,
      rejected_by = CASE WHEN NOT p_approve THEN actor.name END,
      rejected_at = CASE WHEN NOT p_approve THEN now() END,
      rejection_reason = CASE WHEN NOT p_approve THEN p_reason END
  WHERE id = r.id RETURNING * INTO r;
  RETURN r;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_salary_request(p_request uuid, p_approve boolean, p_reason text DEFAULT NULL)
RETURNS public.salary_requests
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.review_salary_request(p_request, p_approve, p_reason);
$$;
REVOKE ALL ON FUNCTION private.review_salary_request(uuid, boolean, text), public.review_salary_request(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.review_salary_request(uuid, boolean, text), public.review_salary_request(uuid, boolean, text) TO authenticated;

-- ============================================================================
-- PART 5: Trusted Disciplinary Commands (with confidential_notes redaction)
-- ============================================================================
ALTER TABLE public.disciplinary_records
  ADD COLUMN IF NOT EXISTS issued_by_id uuid,
  ADD COLUMN IF NOT EXISTS reviewed_by_id uuid,
  ADD COLUMN IF NOT EXISTS appeal_notes text,
  ADD COLUMN IF NOT EXISTS decision_reason text,
  ADD COLUMN IF NOT EXISTS decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS request_fingerprint text;

CREATE TABLE IF NOT EXISTS private.disciplinary_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL REFERENCES public.disciplinary_records(id),
  actor_id uuid NOT NULL,
  action text NOT NULL,
  notes text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.disciplinary_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.disciplinary_events FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.disciplinary_records FROM authenticated, anon;

CREATE OR REPLACE FUNCTION private.disciplinary_hr_scope(p_employee uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees actor, public.employees target
    JOIN public.sites s ON s.id = target.site_id
    WHERE actor.id = auth.uid() AND actor.status = 'Active' AND target.id = p_employee
      AND actor.role IN ('group_ceo','group_chro','country_managing_director','country_hr_director','regional_hr_manager','hr_generalist')
      AND private.hr_site_scope(s.id::text, s.country)
      AND public.is_country_in_my_authorized_scope(s.country)
  );
$$;
REVOKE ALL ON FUNCTION private.disciplinary_hr_scope(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.issue_disciplinary_notice(p_id uuid, p_employee uuid, p_input jsonb)
RETURNS public.disciplinary_records
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor public.employees%ROWTYPE;
  target public.employees%ROWTYPE;
  site public.sites%ROWTYPE;
  r public.disciplinary_records%ROWTYPE;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND status = 'Active';
  SELECT * INTO target FROM public.employees WHERE id = p_employee FOR SHARE;
  SELECT * INTO site FROM public.sites WHERE id = target.site_id;
  IF p_id IS NULL OR NOT private.disciplinary_hr_scope(target.id) OR actor.id = target.id
     OR private.employee_role_rank(actor.role) <= private.employee_role_rank(target.role) THEN
    RAISE EXCEPTION 'Scoped independent HR authority required' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('disciplinary:' || p_id::text, 0));
  SELECT * INTO r FROM public.disciplinary_records WHERE id = p_id;
  IF FOUND THEN
    IF r.issued_by_id IS DISTINCT FROM actor.id OR r.employee_id IS DISTINCT FROM target.id OR r.request_fingerprint IS DISTINCT FROM md5(p_input::text) THEN
      RAISE EXCEPTION 'Notice retry differs from saved request';
    END IF;
    RETURN r;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('record_type','severity','title','description','action_taken','expires_at','confidential_notes'))
     OR coalesce(p_input->>'record_type', '') NOT IN ('Verbal Warning','Written Warning','Final Warning','Suspension','Grievance','Formal Investigation')
     OR coalesce(p_input->>'severity', '') NOT IN ('Low','Medium','High','Critical')
     OR length(btrim(coalesce(p_input->>'title', ''))) NOT BETWEEN 3 AND 200
     OR length(btrim(coalesce(p_input->>'description', ''))) NOT BETWEEN 10 AND 5000
     OR length(btrim(coalesce(p_input->>'action_taken', ''))) NOT BETWEEN 3 AND 2000
     OR length(coalesce(p_input->>'confidential_notes', '')) > 5000 THEN
    RAISE EXCEPTION 'Valid notice details required';
  END IF;
  INSERT INTO public.disciplinary_records(
    id, country_code, site_id, employee_id, employee_name, record_type, severity,
    title, description, action_taken, appeal_status, issued_by, issued_by_role,
    issued_by_id, expires_at, confidential_notes, request_fingerprint
  ) VALUES (
    p_id, site.country, site.id::text, target.id, target.name, p_input->>'record_type', p_input->>'severity',
    btrim(p_input->>'title'), btrim(p_input->>'description'), btrim(p_input->>'action_taken'),
    'None', actor.name, actor.role, actor.id, nullif(p_input->>'expires_at', '')::date,
    nullif(p_input->>'confidential_notes', ''), md5(p_input::text)
  ) RETURNING * INTO r;
  INSERT INTO private.disciplinary_events(record_id, actor_id, action, notes) VALUES (r.id, actor.id, 'ISSUED', r.description);
  RETURN r;
END;
$$;

CREATE OR REPLACE FUNCTION private.disciplinary_decision(p_id uuid, p_action text, p_notes text)
RETURNS public.disciplinary_records
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.disciplinary_records%ROWTYPE;
  actor public.employees%ROWTYPE;
BEGIN
  SELECT * INTO actor FROM public.employees WHERE id = auth.uid() AND status = 'Active';
  SELECT * INTO r FROM public.disciplinary_records WHERE id = p_id FOR UPDATE;
  IF actor.id IS NULL OR r.id IS NULL OR length(btrim(coalesce(p_notes, ''))) NOT BETWEEN 10 AND 5000 THEN
    RAISE EXCEPTION 'Saved notice, signed-in employee and reason required' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'appeal' THEN
    IF actor.id <> r.employee_id AND NOT private.disciplinary_hr_scope(r.employee_id) THEN
      RAISE EXCEPTION 'Appeal is outside employee scope' USING ERRCODE = '42501';
    END IF;
    IF actor.id = r.issued_by_id THEN
      RAISE EXCEPTION 'The notice issuer cannot file an appeal on behalf of the employee' USING ERRCODE = '42501';
    END IF;
    IF r.appeal_status = 'Pending Appeal' AND r.appeal_notes = btrim(p_notes) THEN
      IF NOT private.disciplinary_hr_scope(r.employee_id) THEN r.confidential_notes := NULL; END IF;
      RETURN r;
    END IF;
    IF r.appeal_status <> 'None' THEN RAISE EXCEPTION 'This notice already has an appeal decision'; END IF;
    UPDATE public.disciplinary_records SET appeal_status = 'Pending Appeal', appeal_notes = btrim(p_notes) WHERE id = r.id RETURNING * INTO r;
  ELSE
    IF p_action NOT IN ('Upheld','Overturned') OR NOT private.disciplinary_hr_scope(r.employee_id)
       OR r.issued_by_id IS NULL OR actor.id IN (r.issued_by_id, r.employee_id) THEN
      RAISE EXCEPTION 'Independent authorized HR reviewer required' USING ERRCODE = '42501';
    END IF;
    IF r.appeal_status = p_action AND r.reviewed_by_id = actor.id AND r.decision_reason = btrim(p_notes) THEN
      IF NOT private.disciplinary_hr_scope(r.employee_id) THEN r.confidential_notes := NULL; END IF;
      RETURN r;
    END IF;
    IF r.appeal_status <> 'Pending Appeal' THEN RAISE EXCEPTION 'Pending appeal required'; END IF;
    UPDATE public.disciplinary_records
    SET appeal_status = p_action, reviewed_by_id = actor.id, decision_reason = btrim(p_notes), decided_at = now()
    WHERE id = r.id RETURNING * INTO r;
  END IF;
  INSERT INTO private.disciplinary_events(record_id, actor_id, action, notes) VALUES (r.id, actor.id, p_action, btrim(p_notes));
  IF NOT private.disciplinary_hr_scope(r.employee_id) THEN r.confidential_notes := NULL; END IF;
  RETURN r;
END;
$$;

CREATE OR REPLACE FUNCTION private.list_disciplinary_records(p_country text, p_site text, p_employee uuid, p_page integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT private.has_active_operational_employee() OR p_page NOT BETWEEN 1 AND 100000 OR NOT public.is_country_in_my_authorized_scope(p_country) THEN
    RAISE EXCEPTION 'Authorized country and page required' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_agg(payload), '[]') INTO result FROM (
    SELECT CASE WHEN private.disciplinary_hr_scope(r.employee_id) THEN to_jsonb(r) ELSE to_jsonb(r) || jsonb_build_object('confidential_notes', NULL) END AS payload
    FROM public.disciplinary_records r
    JOIN public.employees e ON e.id = r.employee_id
    JOIN public.sites s ON s.id = e.site_id
    WHERE r.country_code = p_country AND r.country_code = s.country
      AND (p_site IS NULL OR r.site_id = p_site)
      AND (p_employee IS NULL OR r.employee_id = p_employee)
      AND (r.employee_id = auth.uid() OR private.disciplinary_hr_scope(r.employee_id))
    ORDER BY r.issued_at DESC, r.id
    LIMIT 25 OFFSET (p_page - 1) * 25
  ) rows;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_disciplinary_notice(p_id uuid, p_employee uuid, p_input jsonb)
RETURNS public.disciplinary_records
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.issue_disciplinary_notice(p_id, p_employee, p_input);
$$;

CREATE OR REPLACE FUNCTION public.disciplinary_decision(p_id uuid, p_action text, p_notes text)
RETURNS public.disciplinary_records
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.disciplinary_decision(p_id, p_action, p_notes);
$$;

CREATE OR REPLACE FUNCTION public.list_disciplinary_records(p_country text, p_site text DEFAULT NULL, p_employee uuid DEFAULT NULL, p_page integer DEFAULT 1)
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.list_disciplinary_records(p_country, p_site, p_employee, p_page);
$$;

REVOKE ALL ON FUNCTION
  private.issue_disciplinary_notice(uuid, uuid, jsonb),
  private.disciplinary_decision(uuid, text, text),
  private.list_disciplinary_records(text, text, uuid, integer),
  public.issue_disciplinary_notice(uuid, uuid, jsonb),
  public.disciplinary_decision(uuid, text, text),
  public.list_disciplinary_records(text, text, uuid, integer)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  private.issue_disciplinary_notice(uuid, uuid, jsonb),
  private.disciplinary_decision(uuid, text, text),
  private.list_disciplinary_records(text, text, uuid, integer),
  public.issue_disciplinary_notice(uuid, uuid, jsonb),
  public.disciplinary_decision(uuid, text, text),
  public.list_disciplinary_records(text, text, uuid, integer)
TO authenticated;

COMMIT;
