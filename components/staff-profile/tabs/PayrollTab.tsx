import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import type { Employee, SalaryChangeRequest } from '../../../types';
import { salaryRequestsService } from '../../../services/salary-requests.service';

interface PayrollTabProps {
    employee: Employee;
    canManageEmployees: boolean;
    handleEditSalary: () => void;
    currency?: string;
}

export default function PayrollTab({ employee, canManageEmployees, handleEditSalary, currency }: PayrollTabProps) {
    const [pending, setPending] = useState<SalaryChangeRequest | null>(null);
    const siteId = employee.siteId || employee.site_id;
    const country = employee.country || employee.country_code;

    useEffect(() => {
        if (!canManageEmployees || !siteId || !country) return;
        let active = true;
        const load = () => {
            void salaryRequestsService.getPending(siteId, country).then(items => {
                if (active) setPending(items.find(item => item.employeeId === employee.id) || null);
            }).catch(() => { if (active) setPending(null); });
        };
        load();
        const events = ['salary:request-created', 'salary:request-approved', 'salary:request-rejected'];
        events.forEach(event => window.addEventListener(event, load));
        return () => {
            active = false;
            events.forEach(event => window.removeEventListener(event, load));
        };
    }, [canManageEmployees, country, employee.id, siteId]);

    const wages = typeof employee.salary === 'number' && Number.isFinite(employee.salary)
        ? [currency, employee.salary.toLocaleString(undefined, { maximumFractionDigits: 2 })].filter(Boolean).join(' ')
        : 'Unavailable';

    return (
        <section className="space-y-4">
            <div className="ui-panel flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
                <div>
                    <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]"><Wallet size={17} aria-hidden="true" />Base monthly salary</h3>
                    <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--theme-text-primary)]">{wages}</p>
                    {pending && canManageEmployees && <p className="mt-2 text-sm text-[var(--theme-status-warning-text)]">A salary adjustment is awaiting review.</p>}
                </div>
                {canManageEmployees && <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={handleEditSalary}>Adjust compensation</button>}
            </div>
            <div className="ui-panel space-y-1 p-4 sm:p-5">
                <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Payslips</h3>
                <p className="text-sm text-[var(--theme-text-secondary)]">Individual payroll statements are not available in this profile.</p>
            </div>
        </section>
    );
}
