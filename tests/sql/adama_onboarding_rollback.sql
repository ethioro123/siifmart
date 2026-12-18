-- Run against the linked production schema within a transaction. All fixtures roll back.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
DO $$
DECLARE
    admin_site uuid;
    store_site uuid;
    warehouse_site uuid;
    actor record;
    fixture_id uuid;
BEGIN
    SELECT id INTO STRICT admin_site FROM public.sites WHERE country = 'ET' AND code = 'ADA' AND status = 'Active';
    SELECT id INTO STRICT store_site FROM public.sites WHERE country = 'ET' AND code = 'ADA-STR-01' AND status = 'Active';
    SELECT id INTO STRICT warehouse_site FROM public.sites WHERE country = 'ET' AND code = 'ADA-DC-01' AND status = 'Active';
    PERFORM set_config('test.admin_site', admin_site::text, true);
    PERFORM set_config('test.store_site', store_site::text, true);
    PERFORM set_config('test.warehouse_site', warehouse_site::text, true);
    PERFORM set_config('test.foreign_site', (
        SELECT id::text FROM public.sites WHERE country = 'KE' AND status = 'Active' ORDER BY id LIMIT 1
    ), true);
    PERFORM set_config('test.ceo', (SELECT id::text FROM public.employees WHERE role = 'group_ceo' AND status = 'Active' LIMIT 1), true);

    FOR actor IN SELECT * FROM (VALUES
        ('recruiter', 'talent_recruiter', admin_site),
        ('hr', 'regional_hr_manager', admin_site),
        ('manager', 'regional_operations_manager', admin_site),
        ('finance', 'regional_finance_manager', admin_site),
        ('picker', 'picker', warehouse_site)
    ) AS fixture(label, role, site_id)
    LOOP
        fixture_id := gen_random_uuid();
        INSERT INTO public.employees (id, name, email, role, status, site_id, region_code, scope_level, job_title, department, join_date)
        VALUES (fixture_id, 'ONBOARDING QA ' || actor.label, fixture_id || '@example.invalid', actor.role, 'Active', actor.site_id, 'ADA', 'REGIONAL', 'QA Reviewer', 'QA', current_date);
        PERFORM set_config('test.' || actor.label, fixture_id::text, true);
    END LOOP;

    INSERT INTO public.facility_headcount_quotas (site_id, role, approved_quota, max_monthly_salary, country_code)
    VALUES (store_site::text, 'cashier', 10000, 10000, 'ET')
    ON CONFLICT (site_id, role) DO UPDATE SET approved_quota = 10000, max_monthly_salary = 10000;
END $$;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
    target record;
    applicant uuid;
    employee_id uuid;
    actor_id text;
    rejected boolean;
BEGIN
    FOR target IN SELECT * FROM (VALUES
        ('admin_site', 'accountant', true),
        ('store_site', 'cashier', false),
        ('warehouse_site', 'picker', true)
    ) AS fixture(site_key, role, use_exception)
    LOOP
        actor_id := current_setting('test.recruiter');
        PERFORM set_config('request.jwt.claim.sub', actor_id, true);
        PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
        applicant := gen_random_uuid();
        IF current_setting('test.foreign_site', true) IS NOT NULL THEN
            rejected := false;
            BEGIN
                INSERT INTO public.job_candidates (id, name, email, site_id, country_code, role, offered_salary)
                VALUES (applicant, 'ONBOARDING QA cross-country attempt', applicant || '@example.invalid',
                    current_setting('test.foreign_site'), 'KE', target.role, 1000);
            EXCEPTION WHEN insufficient_privilege THEN rejected := true;
            END;
            ASSERT rejected, 'An Ethiopian recruiter cannot enroll a candidate in Kenya';
        END IF;
        INSERT INTO public.job_candidates (id, name, email, phone, site_id, country_code, role, offered_salary)
        VALUES (applicant, 'ONBOARDING QA ' || target.role, applicant || '@example.invalid', '0000000000',
            current_setting('test.' || target.site_key), 'ET', target.role, 1000);

        rejected := false;
        BEGIN
            UPDATE public.job_candidates SET hr_approved_by_id = auth.uid() WHERE id = applicant;
        EXCEPTION WHEN insufficient_privilege THEN rejected := true;
        END;
        ASSERT rejected, 'Candidate approvals cannot be written directly';

        rejected := false;
        BEGIN
            PERFORM public.candidate_decision(applicant, 'hr', NULL, 'QA verification');
        EXCEPTION WHEN insufficient_privilege THEN rejected := true;
        END;
        ASSERT rejected, 'Recruiter cannot clear their own candidate';

        actor_id := current_setting('test.hr');
        PERFORM set_config('request.jwt.claim.sub', actor_id, true);
        PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
        PERFORM public.candidate_decision(applicant, 'hr', NULL, 'QA credentials verified');

        actor_id := current_setting('test.manager');
        PERFORM set_config('request.jwt.claim.sub', actor_id, true);
        PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
        PERFORM public.candidate_decision(applicant, 'manager', NULL, 'QA hiring need confirmed');

        actor_id := current_setting('test.hr');
        PERFORM set_config('request.jwt.claim.sub', actor_id, true);
        PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
        IF target.use_exception THEN
            rejected := false;
            BEGIN
                PERFORM public.activate_candidate(applicant, 'QA');
            EXCEPTION WHEN insufficient_privilege THEN rejected := true;
            END;
            ASSERT rejected, 'Missing-budget hire requires independent exception clearances';

            actor_id := current_setting('test.finance');
            PERFORM set_config('request.jwt.claim.sub', actor_id, true);
            PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
            PERFORM public.candidate_decision(applicant, 'finance', 1000, 'QA exception reviewed');

            actor_id := current_setting('test.ceo');
            PERFORM set_config('request.jwt.claim.sub', actor_id, true);
            PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
            PERFORM public.candidate_decision(applicant, 'executive', NULL, 'QA exception authorized');

            actor_id := current_setting('test.hr');
            PERFORM set_config('request.jwt.claim.sub', actor_id, true);
            PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
        END IF;

        employee_id := public.activate_candidate(applicant, 'QA');
        ASSERT employee_id = public.activate_candidate(applicant, 'QA'), 'Activation must be idempotent';
        ASSERT EXISTS (
            SELECT 1 FROM public.employee_directory WHERE id = employee_id AND role = target.role AND status = 'Active'
                AND site_id::text = current_setting('test.' || target.site_key) AND code LIKE 'ET-SIIF%'
        ), 'Activated profile must be visible with the correct role and workplace';
        ASSERT coalesce(current_setting('siifmart.candidate_command', true), '') = '', 'Command context leaked';

        IF target.role = 'picker' THEN
            actor_id := current_setting('test.picker');
            PERFORM set_config('request.jwt.claim.sub', actor_id, true);
            PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', actor_id)::text, true);
            ASSERT EXISTS (SELECT 1 FROM public.employee_directory WHERE id = auth.uid()), 'Staff can read their own profile';
            ASSERT NOT EXISTS (SELECT 1 FROM public.employee_directory WHERE id = employee_id AND salary IS NOT NULL),
                'Floor staff cannot read a colleague’s salary through the directory';
        END IF;
    END LOOP;
END $$;
ROLLBACK;
SELECT 'Adama regional administration, store and distribution-centre onboarding verified with all changes rolled back' AS result;
