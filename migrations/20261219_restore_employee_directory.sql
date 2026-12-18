SET LOCAL lock_timeout = '3s';

-- Use the existing employee row policies, including site and country boundaries.
CREATE VIEW public.employee_directory
WITH (security_invoker = true) AS
SELECT
    employee.id,
    employee.site_id,
    employee.name,
    employee.role,
    employee.job_title,
    employee.email,
    CASE WHEN access.can_view_private THEN employee.phone END AS phone,
    employee.status,
    employee.join_date,
    employee.department,
    employee.avatar,
    employee.performance_score,
    employee.specialization,
    CASE WHEN access.can_view_private THEN employee.salary END AS salary,
    employee.badges,
    employee.attendance_rate,
    employee.created_at,
    employee.updated_at,
    employee.code,
    CASE WHEN access.can_view_private THEN employee.last_login_gps END AS last_login_gps,
    employee.last_login_at,
    CASE WHEN access.can_view_private THEN employee.last_login_device END AS last_login_device,
    CASE WHEN access.can_view_private THEN employee.login_history END AS login_history,
    CASE WHEN access.can_view_private THEN employee.age END AS age,
    CASE WHEN access.can_view_private THEN employee.date_of_birth END AS date_of_birth,
    employee.region_code,
    employee.scope_level,
    CASE WHEN access.can_view_private THEN employee.emergency_contact END AS emergency_contact,
    CASE WHEN access.can_view_private THEN employee.address END AS address,
    CASE WHEN access.can_view_private THEN employee.national_id_number END AS national_id_number,
    employee.home_site_id,
    employee.is_loaned,
    employee.loaned_at,
    employee.quota_approved_by,
    employee.onboarding_tier,
    employee.quota_status,
    employee.credentials_handed_over_at,
    employee.credentials_handed_over_by,
    employee.reports_to_employee_id,
    employee.functional_manager_employee_id
FROM public.employees AS employee
CROSS JOIN LATERAL (
    SELECT employee.id = (SELECT auth.uid()) OR (
        (SELECT public.normalize_role(public.get_my_role())) IN (
            'group_ceo', 'group_chro', 'group_cfo', 'country_managing_director',
            'country_hr_director', 'country_finance_director', 'regional_hr_manager',
            'regional_finance_manager', 'hr_generalist', 'payroll_specialist',
            'accountant', 'auditor', 'country_compliance_manager'
        ) AND (SELECT private.has_active_operational_employee())
    ) AS can_view_private
) AS access;

REVOKE ALL ON public.employee_directory FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.employee_directory TO authenticated;
