SET LOCAL lock_timeout = '3s';

ALTER TABLE public.job_candidates
    ADD COLUMN created_by_id uuid,
    ADD COLUMN hr_approved_by_id uuid,
    ADD COLUMN finance_approved_by_id uuid,
    ADD COLUMN hiring_manager_approved_by_id uuid,
    ADD COLUMN cmd_approved_by_id uuid;



CREATE FUNCTION private.recruitment_role_rank(p_role text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT coalesce((SELECT rank FROM (VALUES ('group_ceo',100),('group_coo',99),('group_cfo',99),('group_cco',99),('group_cmo',99),('group_csco',99),('group_chro',99),('group_cto',99),('group_cio',99),('group_clco',99),('group_cae',99),('country_managing_director',98),('country_operations_director',97),('country_finance_director',97),('country_commercial_director',97),('country_supply_chain_director',97),('country_hr_director',97),('country_technology_director',97),('country_compliance_manager',97),('regional_operations_manager',90),('area_operations_manager',88),('regional_supply_chain_manager',83),('regional_procurement_manager',81),('regional_finance_manager',81),('regional_merchandising_manager',81),('regional_hr_manager',81),('regional_logistics_manager',81),('regional_security_manager',81),('regional_it_manager',81),('regional_compliance_manager',81),('store_manager',80),('warehouse_manager',80),('warehouse_operations_manager',78),('transport_fleet_manager',78),('inventory_manager',80),('cs_manager',60),('assistant_store_manager',60),('vendor_relations_manager',60),('fleet_maintenance_supervisor',58),('inventory_control_supervisor',57),('shift_supervisor',56),('stock_control_supervisor',56),('receiving_supervisor',56),('pos_supervisor',56),('putaway_replenishment_supervisor',56),('picking_supervisor',56),('packing_supervisor',56),('dispatch_supervisor',56),('returns_waste_supervisor',56),('inbound_operations_supervisor',56),('outbound_operations_supervisor',56),('receiving_team_leader',50),('picking_team_leader',50),('packing_team_leader',50),('dispatch_team_leader',50),('store_operations_auditor',45),('auditor',40),('payroll_specialist',40),('treasury_officer',38),('tax_compliance_officer',38),('credit_control_officer',36),('cash_office_officer',36),('accountant',35),('data_analyst',35),('training_coordinator',35),('talent_recruiter',35),('hr_generalist',35),('merchandising_specialist',35),('customs_import_specialist',35),('it_support',35),('dispatcher',35),('buyer',30),('demand_planner',30),('replenishment_planner',30),('inbound_qc_inspector',30),('loss_prevention',30),('cashier',30),('store_associate',28),('sales_associate',28),('inventory_controller',26),('stock_counter',25),('merchandiser',25),('inventory_specialist',25),('customer_service',25),('stock_clerk',25),('receiving_operator',24),('putaway_operator',24),('replenishment_operator',24),('dispatch_operator',24),('returns_operator',24),('fleet_mechanic',24),('picker',22),('packer',22),('receiver',22),('returns_clerk',22),('driver',20),('forklift_operator',20),('warehouse_administrator',24)) r(role,rank) WHERE role=p_role),0); $$;
REVOKE ALL ON FUNCTION private.recruitment_role_rank(text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.bind_candidate_enrollment()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE site public.sites%ROWTYPE;
BEGIN
    IF current_user = 'service_role' AND auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT s.* INTO site FROM public.sites AS s WHERE s.id::text = NEW.site_id;
    IF auth.uid() IS NULL OR NOT private.has_active_operational_employee()
        OR site.id IS NULL OR lower(site.status) IS DISTINCT FROM 'active'
        OR (NEW.country_code IS NOT NULL AND upper(NEW.country_code) IS DISTINCT FROM site.country)
        OR public.is_country_in_my_authorized_scope(site.country) IS NOT TRUE
        OR private.hr_site_scope(site.id::text, site.country) IS NOT TRUE THEN
        RAISE EXCEPTION 'Active candidate workplace in the authorized country required' USING ERRCODE = '42501';
    END IF;
    NEW.country_code := site.country;
    NEW.created_by_id := auth.uid();
    NEW.stage := 'applied';
    NEW.hired_employee_id := NULL;
    NEW.hr_approved_by := NULL;
    NEW.hr_approved_at := NULL;
    NEW.hr_approved_by_id := NULL;
    NEW.hr_notes := NULL;
    NEW.finance_approved_by := NULL;
    NEW.finance_approved_at := NULL;
    NEW.finance_approved_by_id := NULL;
    NEW.finance_notes := NULL;
    NEW.hiring_manager_approved_by := NULL;
    NEW.hiring_manager_approved_at := NULL;
    NEW.hiring_manager_approved_by_id := NULL;
    NEW.hiring_manager_notes := NULL;
    NEW.cmd_approved_by := NULL;
    NEW.cmd_approved_at := NULL;
    NEW.cmd_approved_by_id := NULL;
    NEW.cmd_notes := NULL;
    NEW.group_approved_by := NULL;
    NEW.group_approved_at := NULL;
    NEW.group_notes := NULL;
    RETURN NEW;
END $$;

CREATE FUNCTION private.protect_candidate_evidence()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF (NEW.site_id, NEW.country_code, NEW.requisition_id, NEW.created_by_id)
        IS DISTINCT FROM (OLD.site_id, OLD.country_code, OLD.requisition_id, OLD.created_by_id) THEN
        RAISE EXCEPTION 'Candidate origin and territory are immutable' USING ERRCODE = '42501';
    END IF;
    IF OLD.stage = 'hired' AND (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
        RAISE EXCEPTION 'Hired candidate evidence is immutable' USING ERRCODE = '42501';
    END IF;
    -- Trusted commands execute as their owner, while direct API writes execute as the caller.
    IF current_user = pg_get_userbyid((
        SELECT proowner FROM pg_proc WHERE oid = 'private.candidate_decision(uuid,text,numeric,text)'::regprocedure
    )) AND current_setting('siifmart.candidate_command', true) = NEW.id::text THEN
        RETURN NEW;
    END IF;
    IF (to_jsonb(NEW) - ARRAY['stage','interview_score','technical_score','culture_fit_score','interviewer_notes','updated_at'])
        IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['stage','interview_score','technical_score','culture_fit_score','interviewer_notes','updated_at'])
        OR (NEW.stage IS DISTINCT FROM OLD.stage AND NEW.stage IN ('hired','offered')) THEN
        RAISE EXCEPTION 'Use the trusted candidate decision command' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END $$;


CREATE FUNCTION private.validate_candidate_hiring_budget(p_candidate uuid, p_employee uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    candidate public.job_candidates%ROWTYPE;
    quota public.facility_headcount_quotas%ROWTYPE;
    active_count integer;
    country_buffer integer;
BEGIN
    SELECT * INTO STRICT candidate FROM public.job_candidates
    WHERE id = p_candidate AND hired_employee_id = p_employee AND stage = 'hired';
    IF NOT (candidate.offered_salary > 0 AND candidate.offered_salary <= 100000000)
        OR candidate.offered_salary IS NULL THEN
        RAISE EXCEPTION 'A valid reviewed salary is required' USING ERRCODE = '42501';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('hiring-budget:' || candidate.site_id || ':' || candidate.role, 0));
    SELECT * INTO quota FROM public.facility_headcount_quotas
    WHERE site_id = candidate.site_id AND role = candidate.role AND country_code = candidate.country_code FOR SHARE;
    SELECT count(*) INTO active_count FROM public.employees
    WHERE site_id::text = candidate.site_id AND role = candidate.role AND status = 'Active';
    IF quota.id IS NULL OR quota.max_monthly_salary IS NULL OR active_count >= quota.approved_quota
        OR candidate.offered_salary > quota.max_monthly_salary
        OR coalesce(candidate.is_quota_exception, false) OR coalesce(candidate.is_salary_exception, false) THEN
        IF candidate.finance_approved_by_id IS NULL OR candidate.cmd_approved_by_id IS NULL
            OR candidate.finance_approved_by_id IN (candidate.created_by_id, candidate.hr_approved_by_id, candidate.hiring_manager_approved_by_id)
            OR candidate.cmd_approved_by_id IN (candidate.created_by_id, candidate.hr_approved_by_id, candidate.hiring_manager_approved_by_id, candidate.finance_approved_by_id) THEN
            RAISE EXCEPTION 'Hiring exception requires independent Finance and executive approval' USING ERRCODE = '42501';
        END IF;
        SELECT coalesce(headcount_country_buffer, 10) INTO country_buffer
        FROM public.country_governance_limits WHERE country_code = candidate.country_code;
        IF active_count + 1 - coalesce(quota.approved_quota, 0) > coalesce(country_buffer, 10)
            AND NOT EXISTS (SELECT 1 FROM public.employees WHERE id = candidate.cmd_approved_by_id AND role = 'group_ceo' AND status = 'Active') THEN
            RAISE EXCEPTION 'Headcount above the country buffer requires Group CEO approval' USING ERRCODE = '42501';
        END IF;
    END IF;
END $$;


CREATE FUNCTION private.candidate_decision(p_id uuid, p_action text, p_salary numeric, p_notes text)
 RETURNS public.job_candidates
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 prior_boundary_0 text := current_setting('siifmart.candidate_command',true);
 c public.job_candidates%ROWTYPE; actor public.employees%ROWTYPE;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND status='Active';
 SELECT * INTO c FROM public.job_candidates WHERE id=p_id FOR UPDATE;
 IF actor.id IS NULL OR c.id IS NULL OR c.created_by_id IS NULL OR c.stage IN('hired','rejected') OR actor.id=c.created_by_id
 OR private.hr_site_scope(c.site_id,c.country_code) IS NOT TRUE OR public.is_country_in_my_authorized_scope(c.country_code) IS NOT TRUE
 OR length(btrim(coalesce(p_notes,''))) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION 'Independent scoped candidate reviewer and reason required' USING ERRCODE='42501'; END IF;
 PERFORM set_config('siifmart.candidate_command',c.id::text,true);
 CASE p_action
 WHEN 'hr' THEN
  IF actor.role NOT IN('group_ceo','group_chro','country_hr_director','regional_hr_manager','hr_generalist') OR actor.id IS NOT DISTINCT FROM c.finance_approved_by_id OR actor.id IS NOT DISTINCT FROM c.hiring_manager_approved_by_id THEN RAISE EXCEPTION 'Independent HR clearance required' USING ERRCODE='42501'; END IF;
  IF c.hr_approved_by_id IS NOT NULL THEN IF c.hr_approved_by_id=actor.id THEN PERFORM set_config('siifmart.candidate_command',coalesce(prior_boundary_0,''),true); RETURN c; ELSE RAISE EXCEPTION 'HR clearance already recorded'; END IF; END IF;
  UPDATE public.job_candidates SET hr_approved_by=actor.name,hr_approved_by_id=actor.id,hr_approved_at=now(),hr_notes=btrim(p_notes) WHERE id=c.id RETURNING * INTO c;
 WHEN 'manager' THEN
  IF actor.role NOT IN('group_ceo','country_managing_director','country_operations_director','regional_operations_manager','warehouse_manager','store_manager') OR c.hr_approved_by_id IS NULL OR actor.id=c.hr_approved_by_id THEN RAISE EXCEPTION 'Independent hiring manager after HR clearance required' USING ERRCODE='42501'; END IF;
  IF c.hiring_manager_approved_by_id IS NOT NULL THEN IF c.hiring_manager_approved_by_id=actor.id THEN PERFORM set_config('siifmart.candidate_command',coalesce(prior_boundary_0,''),true); RETURN c; ELSE RAISE EXCEPTION 'Manager clearance already recorded'; END IF; END IF;
  UPDATE public.job_candidates SET hiring_manager_approved_by=actor.name,hiring_manager_approved_by_id=actor.id,hiring_manager_approved_at=now(),hiring_manager_notes=btrim(p_notes),stage='offered' WHERE id=c.id RETURNING * INTO c;
 WHEN 'finance' THEN
  IF actor.role NOT IN('group_ceo','group_cfo','country_finance_director','regional_finance_manager') OR c.hr_approved_by_id IS NULL OR actor.id IN(c.hr_approved_by_id,c.hiring_manager_approved_by_id) OR p_salary IS NULL OR p_salary<=0 OR p_salary>100000000 OR p_salary::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Independent Finance salary clearance required' USING ERRCODE='42501'; END IF;
  UPDATE public.job_candidates SET finance_approved_by=actor.name,finance_approved_by_id=actor.id,finance_approved_at=now(),finance_notes=btrim(p_notes),offered_salary=p_salary,
 hiring_manager_approved_by_id=CASE WHEN c.offered_salary IS DISTINCT FROM p_salary THEN NULL ELSE hiring_manager_approved_by_id END,
 hiring_manager_approved_by=CASE WHEN c.offered_salary IS DISTINCT FROM p_salary THEN NULL ELSE hiring_manager_approved_by END,
 hiring_manager_approved_at=CASE WHEN c.offered_salary IS DISTINCT FROM p_salary THEN NULL ELSE hiring_manager_approved_at END,
 hiring_manager_notes=CASE WHEN c.offered_salary IS DISTINCT FROM p_salary THEN NULL ELSE hiring_manager_notes END,
 cmd_approved_by_id=NULL,
 cmd_approved_by=NULL,
 cmd_approved_at=NULL,
 cmd_notes=NULL WHERE id=c.id RETURNING * INTO c;
 WHEN 'executive' THEN
  IF actor.role NOT IN('group_ceo','country_managing_director') OR c.finance_approved_by_id IS NULL OR c.hiring_manager_approved_by_id IS NULL OR actor.id IN(c.hr_approved_by_id,c.finance_approved_by_id,c.hiring_manager_approved_by_id) THEN RAISE EXCEPTION 'Independent executive exception authority required' USING ERRCODE='42501'; END IF;
  UPDATE public.job_candidates SET cmd_approved_by=actor.name,cmd_approved_by_id=actor.id,cmd_approved_at=now(),cmd_notes=btrim(p_notes) WHERE id=c.id RETURNING * INTO c;
 ELSE RAISE EXCEPTION 'Unknown candidate decision'; END CASE;
 PERFORM set_config('siifmart.candidate_command',coalesce(prior_boundary_0,''),true); RETURN c;
END $function$;

CREATE FUNCTION private.activate_candidate(p_candidate uuid, p_department text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 prior_boundary_0 text := current_setting('siifmart.candidate_command',true);
 prior_boundary_1 text := current_setting('siifmart.hiring_candidate',true);
 c public.job_candidates%ROWTYPE; actor public.employees%ROWTYPE; employee uuid:=gen_random_uuid(); site public.sites%ROWTYPE; code text;
BEGIN
 SELECT * INTO actor FROM public.employees WHERE id=auth.uid() AND status='Active';
 SELECT * INTO c FROM public.job_candidates WHERE id=p_candidate FOR UPDATE;
 IF c.id IS NULL OR actor.id IS NULL OR actor.role NOT IN('group_ceo','group_chro','country_managing_director','country_hr_director','regional_hr_manager','hr_generalist') OR private.hr_site_scope(c.site_id,c.country_code) IS NOT TRUE OR public.is_country_in_my_authorized_scope(c.country_code) IS NOT TRUE THEN RAISE EXCEPTION 'Scoped hiring activation authority required' USING ERRCODE='42501'; END IF;
 IF c.stage='hired' AND c.hired_employee_id IS NOT NULL THEN PERFORM set_config('siifmart.candidate_command',coalesce(prior_boundary_0,''),true); PERFORM set_config('siifmart.hiring_candidate',coalesce(prior_boundary_1,''),true); RETURN c.hired_employee_id; END IF;
 IF c.stage <> 'offered' OR c.created_by_id IS NULL OR c.hr_approved_by_id IS NULL OR c.hiring_manager_approved_by_id IS NULL OR c.hr_approved_by_id=c.hiring_manager_approved_by_id OR c.created_by_id IN(c.hr_approved_by_id,c.hiring_manager_approved_by_id) OR c.role IS NULL OR c.offered_salary IS NULL OR length(btrim(coalesce(p_department,''))) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Saved independent HR and hiring-manager evidence required'; END IF;
 SELECT * INTO site FROM public.sites WHERE id::text=c.site_id FOR SHARE;
 IF site.id IS NULL OR lower(site.status) IS DISTINCT FROM 'active'
    OR site.country IS DISTINCT FROM c.country_code THEN
  RAISE EXCEPTION 'Candidate must be assigned to an active facility in the same country' USING ERRCODE='42501';
 END IF;
 IF c.role = 'group_ceo' OR private.recruitment_role_rank(c.role) = 0
    OR private.recruitment_role_rank(actor.role) <= private.recruitment_role_rank(c.role)
    OR (c.role LIKE 'group\_%' ESCAPE '\' AND (actor.role <> 'group_ceo' OR upper(site.code) <> 'HQ-GLOBAL'))
    OR (c.role LIKE 'country\_%' ESCAPE '\' AND upper(site.code) IS DISTINCT FROM upper(site.country) || '-HQ')
    OR (c.role LIKE 'regional\_%' ESCAPE '\' AND (site.region_code IS NULL OR site.type <> 'Administration'))
    OR (c.role = 'area_operations_manager' AND (site.region_code IS NULL OR site.type <> 'Administration'))
    OR (c.role IN ('group_ceo', 'group_coo', 'group_cfo', 'group_cco', 'group_csco', 'group_chro', 'group_cto', 'group_cio', 'group_clco', 'group_cae', 'country_managing_director', 'country_finance_director', 'country_commercial_director', 'country_supply_chain_director', 'country_hr_director', 'country_technology_director', 'country_compliance_manager', 'merchandising_specialist', 'accountant', 'treasury_officer', 'tax_compliance_officer', 'credit_control_officer', 'cs_manager', 'auditor', 'it_support', 'data_analyst', 'training_coordinator', 'payroll_specialist', 'talent_recruiter', 'hr_generalist', 'regional_merchandising_manager', 'buyer', 'demand_planner', 'vendor_relations_manager', 'customs_import_specialist') AND site.type <> 'Administration')
    OR (c.role IN ('store_manager', 'shift_supervisor', 'assistant_store_manager', 'cashier', 'sales_associate', 'stock_clerk', 'customer_service', 'inventory_specialist', 'merchandiser', 'loss_prevention', 'returns_clerk') AND site.type <> 'Store')
    OR (c.role IN ('warehouse_manager', 'dispatch_supervisor', 'dispatcher', 'picker', 'packer', 'receiver', 'forklift_operator', 'driver', 'inbound_qc_inspector', 'fleet_maintenance_supervisor') AND site.type NOT IN ('Warehouse','Distribution Center')) THEN
  RAISE EXCEPTION 'Higher appointment authority and a compatible workplace are required' USING ERRCODE='42501';
 END IF;
 code:=public.reserve_next_employee_code(c.country_code);
 INSERT INTO public.employees(id,code,name,email,phone,role,site_id,region_code,scope_level,job_title,department,salary,status,join_date,attendance_rate,performance_score)
 VALUES(employee,code,c.name,lower(c.email),c.phone,c.role,site.id,site.region_code,CASE WHEN site.region_code IS NULL THEN 'HQ' ELSE 'REGIONAL' END,initcap(replace(c.role,'_',' ')),btrim(p_department),c.offered_salary,'Pending Approval',current_date,0,0);
 PERFORM set_config('siifmart.candidate_command',c.id::text,true);
 UPDATE public.job_candidates SET stage='hired',hired_employee_id=employee WHERE id=c.id;
 PERFORM set_config('siifmart.hiring_candidate',c.id::text,true);
 PERFORM private.validate_candidate_hiring_budget(c.id, employee);
 UPDATE public.employees SET status='Active' WHERE id=employee;
 PERFORM set_config('siifmart.candidate_command',coalesce(prior_boundary_0,''),true); PERFORM set_config('siifmart.hiring_candidate',coalesce(prior_boundary_1,''),true); RETURN employee;
END $function$;



CREATE FUNCTION public.candidate_decision(p_id uuid,p_action text,p_salary numeric DEFAULT NULL,p_notes text DEFAULT NULL) RETURNS public.job_candidates LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.candidate_decision(p_id,p_action,p_salary,p_notes); $$;
CREATE FUNCTION public.activate_candidate(p_candidate uuid,p_department text) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT private.activate_candidate(p_candidate,p_department); $$;


REVOKE ALL ON FUNCTION private.candidate_decision(uuid,text,numeric,text),private.activate_candidate(uuid,text),public.candidate_decision(uuid,text,numeric,text),public.activate_candidate(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.candidate_decision(uuid,text,numeric,text),private.activate_candidate(uuid,text),public.candidate_decision(uuid,text,numeric,text),public.activate_candidate(uuid,text) TO authenticated;


REVOKE ALL ON FUNCTION private.bind_candidate_enrollment(), private.protect_candidate_evidence(),
    private.validate_candidate_hiring_budget(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE TRIGGER bind_candidate_enrollment
BEFORE INSERT ON public.job_candidates FOR EACH ROW EXECUTE FUNCTION private.bind_candidate_enrollment();
CREATE TRIGGER protect_candidate_evidence
BEFORE UPDATE ON public.job_candidates FOR EACH ROW EXECUTE FUNCTION private.protect_candidate_evidence();
