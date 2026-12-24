import { Building2, Camera, IdCard, UserRound } from 'lucide-react';
import type { ChangeEvent, RefObject } from 'react';
import type { Employee, Site } from '../../types';
import { getEmployeeJobTitle } from '../../utils/roles';
import { formatDisplayEmployeeId } from '../../utils/employeeIdGenerator';

interface PersonalProfileHeaderProps {
    employee: Employee;
    sites: Site[];
    onPhotoRequest: () => void;
    onIdCard: () => void;
    photoInputRef: RefObject<HTMLInputElement | null>;
    onPhotoSelect: (event: ChangeEvent<HTMLInputElement>) => void;
}

export default function PersonalProfileHeader({ employee, sites, onPhotoRequest, onIdCard, photoInputRef, onPhotoSelect }: PersonalProfileHeaderProps) {
    const workplace = sites.find(site => site.id === (employee.siteId || employee.site_id));
    return (
        <section className="ui-panel flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-6" aria-label="Profile identity">
            <div className="flex min-w-0 flex-1 items-center gap-4">
                <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[var(--theme-bg-subtle)] text-[var(--theme-text-muted)] sm:size-20">
                    {employee.avatar ? <img src={employee.avatar} alt="" className="size-full object-cover" /> : <UserRound size={29} aria-hidden="true" />}
                </div>
                <div className="min-w-0 space-y-1">
                    <h2 className="break-words text-xl font-semibold leading-tight text-[var(--theme-text-primary)] sm:text-2xl">{employee.name}</h2>
                    <p className="text-sm text-[var(--theme-text-secondary)]">{getEmployeeJobTitle(employee)}</p>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--theme-text-secondary)]">
                        {workplace && <span className="inline-flex items-center gap-1.5"><Building2 size={13} aria-hidden="true" />{workplace.name}</span>}
                        {employee.code && <span className="font-mono">{formatDisplayEmployeeId(employee, sites)}</span>}
                        <span>{employee.status}</span>
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" className="ui-action ui-action--secondary min-h-11 gap-2" onClick={onPhotoRequest}><Camera size={16} aria-hidden="true" />Change photo</button>
                <button type="button" className="ui-action ui-action--secondary min-h-11 gap-2" onClick={onIdCard}><IdCard size={16} aria-hidden="true" />Employee ID</button>
            </div>
            <input type="file" ref={photoInputRef} onChange={onPhotoSelect} accept="image/*" hidden aria-label="Choose profile photo" />
        </section>
    );
}
