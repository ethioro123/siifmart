import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Employee } from '../../../../types';
import { employeesService } from '../../../../services/employees.service';

const contact = (employee: Employee) => ({
    phone: employee.phone || '',
    address: employee.address || '',
    emergencyContact: employee.emergencyContact || ''
});

interface PersonalContactSettingsProps {
    employee: Employee;
    onSaved?: () => void;
}

export default function PersonalContactSettings({ employee, onSaved }: PersonalContactSettingsProps) {
    const [saved, setSaved] = useState(() => contact(employee));
    const [draft, setDraft] = useState(saved);
    const update = useMutation({
        mutationFn: () => employeesService.update(employee.id, {
            phone: draft.phone.trim(), address: draft.address.trim(), emergencyContact: draft.emergencyContact.trim()
        }),
        onSuccess: record => {
            const next = contact(record);
            setSaved(next);
            setDraft(next);
            onSaved?.();
        }
    });
    const hasChanges = draft.phone !== saved.phone || draft.address !== saved.address || draft.emergencyContact !== saved.emergencyContact;

    return (
        <section className="ui-panel space-y-4 p-4 sm:p-5">
            <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Contact details</h3>
            <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (hasChanges && !update.isPending) update.mutate(); }}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-sm">
                        <span>Phone</span>
                        <input className="ui-input min-h-11 w-full" type="tel" autoComplete="tel" disabled={update.isPending} value={draft.phone} onChange={event => setDraft({ ...draft, phone: event.target.value })} />
                    </label>
                    <label className="block space-y-1 text-sm">
                        <span>Emergency contact</span>
                        <input className="ui-input min-h-11 w-full" disabled={update.isPending} value={draft.emergencyContact} onChange={event => setDraft({ ...draft, emergencyContact: event.target.value })} />
                    </label>
                </div>
                <label className="block space-y-1 text-sm">
                    <span>Address</span>
                    <textarea className="ui-input w-full" rows={2} autoComplete="street-address" disabled={update.isPending} value={draft.address} onChange={event => setDraft({ ...draft, address: event.target.value })} />
                </label>
                <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" className="ui-action ui-action--primary min-h-11" disabled={!hasChanges || update.isPending}>
                        {update.isPending ? 'Saving…' : 'Save contact details'}
                    </button>
                    {update.isSuccess && !hasChanges && <span role="status" className="text-sm text-[var(--theme-status-success-text)]">Contact details saved.</span>}
                    {update.isError && <span role="alert" className="text-sm text-[var(--theme-status-danger-text)]">Could not save your contact details.</span>}
                </div>
            </form>
            {(employee.dateOfBirth || employee.nationalIdNumber) && (
                <details className="border-t border-[var(--theme-border)] pt-2">
                    <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Identity on file</summary>
                    <dl className="space-y-2 text-sm">
                        {employee.dateOfBirth && <div className="flex flex-wrap justify-between gap-2"><dt>Date of birth</dt><dd>{employee.dateOfBirth}</dd></div>}
                        {employee.nationalIdNumber && <div className="flex flex-wrap justify-between gap-2"><dt>National ID number</dt><dd>{employee.nationalIdNumber}</dd></div>}
                    </dl>
                </details>
            )}
        </section>
    );
}
