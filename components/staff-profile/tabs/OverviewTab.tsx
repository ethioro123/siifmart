import { Briefcase, ContactRound, Copy, ShieldCheck } from 'lucide-react';
import type { Employee, EmployeeTask, Site } from '../../../types';
import { formatRole } from '../../../utils/formatting';
import { getEmployeeJobTitle, canViewLocation } from '../../../utils/roles';
import { useStore } from '../../../contexts/CentralStore';
import PersonalProfileRoster from '../PersonalProfileRoster';

interface OverviewTabProps {
    employee: Employee;
    employeeTasks: EmployeeTask[];
    sites: Site[];
    employees?: Employee[];
}

function ProfileFields({ fields, copy }: { fields: Array<[string, string | undefined]>; copy?: (label: string, value: string) => void }) {
    return (
        <dl className="divide-y divide-[var(--theme-border)]">
            {fields.map(([label, value]) => (
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] items-start gap-3 py-2.5" key={label}>
                    <dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt>
                    <dd className="flex min-w-0 items-center gap-1 text-sm font-medium text-[var(--theme-text-primary)]">
                        <span className="min-w-0 break-words">{value || 'Unavailable'}</span>
                        {value && copy && ['Work email', 'Phone'].includes(label) && (
                            <button type="button" className="ui-action ui-action--ghost -my-2 min-w-11 shrink-0 !px-2" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => copy(label, value)}>
                                <Copy size={14} aria-hidden="true" />
                            </button>
                        )}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

export default function OverviewTab({ employee, employeeTasks, sites, employees = [] }: OverviewTabProps) {
    const { user, showToast } = useStore();
    const copy = async (label: string, value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            showToast(`${label} copied`, 'success');
        } catch {
            showToast(`Could not copy ${label.toLowerCase()}`, 'error');
        }
    };
    const isOwn = user?.id === employee.id;
    const canSeeLocation = canViewLocation(user?.role, employee.role, isOwn);
    const workplace = sites.find(site => site.id === (employee.siteId || employee.site_id));
    const managerName = (id?: string) => id
        ? employees.find(person => person.id === id)?.name || 'Assigned outside the visible directory'
        : 'Unassigned';
    const accountAccess = employee.badges?.includes('No App Account') ? 'No app account'
        : employee.status === 'Pending Approval' ? 'Pending onboarding approval'
        : employee.status !== 'Active' ? employee.status
        : isOwn ? 'Signed in'
        : (employee.credentialsHandedOverAt || employee.credentials_handed_over_at) ? 'Credentials handed over'
        : 'Handover pending';

    const complete = employeeTasks.filter(task => task.status === 'Completed').length;
    const heading = 'flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]';

    return (
        <div className="space-y-4">
            <div className="grid items-start gap-4 lg:grid-cols-2">
                <section className="ui-panel min-w-0 p-4 sm:p-5">
                    <h3 className={heading}><Briefcase size={17} aria-hidden="true" />Employment</h3>
                    <ProfileFields fields={[
                        ['Job title', getEmployeeJobTitle(employee)],
                        ['Access role', formatRole(employee.role)],
                        ['Assigned workplace', workplace?.name],
                        ['Department', employee.department],
                        ['Specialization', employee.specialization],
                        ['Start Date', employee.joinDate],
                        ['Primary manager', managerName(employee.reportsToEmployeeId || employee.reports_to_employee_id)],
                        ['Functional manager', managerName(employee.functionalManagerEmployeeId || employee.functional_manager_employee_id)],
                        ['App account', accountAccess]
                    ]} />
                </section>
                <section className="ui-panel min-w-0 p-4 sm:p-5">
                    <h3 className={heading}><ContactRound size={17} aria-hidden="true" />Contact details</h3>
                    <ProfileFields copy={copy} fields={[
                        ['Work email', employee.email], ['Phone', employee.phone],
                        ['Address', employee.address], ['Emergency contact', employee.emergencyContact]
                    ]} />
                </section>
            </div>
            {(employee.performanceScore != null || employee.attendanceRate != null || employeeTasks.length > 0) && (
                <section className="ui-panel p-4 sm:p-5">
                    <h3 className={heading}>Activity summary</h3>
                    <ProfileFields fields={[
                        ...(employee.performanceScore != null ? [['Recorded performance', `${employee.performanceScore} / 100`] as [string, string]] : []),
                        ...(employee.attendanceRate != null ? [['Recorded attendance', `${employee.attendanceRate}%`] as [string, string]] : []),
                        ...(employeeTasks.length > 0 ? [['Tasks completed', `${complete} of ${employeeTasks.length}`] as [string, string]] : [])
                    ]} />
                </section>
            )}
            <PersonalProfileRoster isOwn={isOwn} employeeId={employee.id} siteId={workplace?.id}
                country={workplace?.country} />
            {canSeeLocation && (
                <details className="ui-panel p-4 sm:p-5">
                    <summary className={`${heading} min-h-11 cursor-pointer`}><ShieldCheck size={17} aria-hidden="true" />Sign-in activity</summary>
                    <ProfileFields fields={[
                        ['Last sign-in', employee.lastLoginAt ? new Date(employee.lastLoginAt).toLocaleString() : undefined],
                        ['Device', employee.lastLoginDevice],
                        ['Recorded location', employee.lastLoginGps || (isOwn ? user?.loginLocation : undefined)]
                    ]} />
                    {Boolean(employee.loginHistory?.length) && <ul className="mt-2 divide-y divide-[var(--theme-border)]">
                        {employee.loginHistory?.slice(0, 10).map((login, index) => (
                            <li key={`${login.timestamp}-${index}`} className="flex flex-wrap justify-between gap-2 py-2 text-sm text-[var(--theme-text-secondary)]">
                                <span>{[login.device, login.location].filter(Boolean).join(' · ') || 'Device unavailable'}</span>
                                <time dateTime={login.timestamp}>{new Date(login.timestamp).toLocaleString()}</time>
                            </li>
                        ))}
                    </ul>}
                </details>
            )}
        </div>
    );
}
