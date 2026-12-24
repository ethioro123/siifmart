import { useState } from 'react';
import type { FormEvent } from 'react';
import Modal from '../../Modal';
import type { LeaveType } from '../../../types/hr-zero-trust';

export interface LeaveSubmission {
    type: LeaveType;
    startDate: string;
    endDate: string;
    days: number;
    reason: string;
}

const leaveTypes: LeaveType[] = ['Annual Leave', 'Sick Leave', 'Maternity/Paternity', 'Bereavement', 'Unpaid Leave', 'Compensatory'];

interface RequestTimeOffModalProps {
    onClose: () => void;
    onSubmit: (request: LeaveSubmission) => void;
    isPending: boolean;
    hasError: boolean;
}

export function RequestTimeOffModal({ onClose, onSubmit, isPending, hasError }: RequestTimeOffModalProps) {
    const localNow = new Date();
    const today = new Date(localNow.getTime() - localNow.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const [type, setType] = useState<LeaveType>('Annual Leave');
    const [startDate, setStartDate] = useState(today);
    const [endDate, setEndDate] = useState(today);
    const [reason, setReason] = useState('');
    const days = (Date.parse(endDate) - Date.parse(startDate)) / 86400000 + 1;
    const canSubmit = Number.isFinite(days) && days >= 1;

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (canSubmit && !isPending) onSubmit({ type, startDate, endDate, days, reason: reason.trim() });
    };

    return (
        <Modal isOpen onClose={onClose} title="Request time off" size="md" closeOnClickOutside={!isPending} closeOnEscape={!isPending}>
            <form className="space-y-4" onSubmit={submit}>
                <label className="block space-y-1 text-sm">
                    <span>Leave type</span>
                    <select className="ui-input w-full min-h-11" value={type} onChange={event => setType(event.target.value as LeaveType)}>
                        {leaveTypes.map(label => <option key={label}>{label}</option>)}
                    </select>
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-sm">
                        <span>Start date</span>
                        <input type="date" className="ui-input w-full min-h-11" value={startDate} min={today} required onChange={event => {
                            const date = event.target.value;
                            setStartDate(date);
                            if (date && endDate < date) setEndDate(date);
                        }} />
                    </label>
                    <label className="block space-y-1 text-sm">
                        <span>End date</span>
                        <input type="date" className="ui-input w-full min-h-11" value={endDate} min={startDate || today} required onChange={event => setEndDate(event.target.value)} />
                    </label>
                </div>
                {canSubmit && <p className="text-sm text-[var(--theme-text-secondary)]">{days} calendar {days === 1 ? 'day' : 'days'} requested</p>}
                <label className="block space-y-1 text-sm">
                    <span>Reason <span className="text-[var(--theme-text-secondary)]">(optional)</span></span>
                    <textarea className="ui-input w-full" rows={3} value={reason} onChange={event => setReason(event.target.value)} />
                </label>
                {hasError && <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">The request could not be submitted. Your entries are still here.</p>}
                <div className="flex flex-wrap justify-end gap-2">
                    <button className="ui-action ui-action--secondary min-h-11" type="button" disabled={isPending} onClick={onClose}>Cancel</button>
                    <button className="ui-action ui-action--primary min-h-11" type="submit" disabled={!canSubmit || isPending}>{isPending ? 'Submitting…' : 'Submit request'}</button>
                </div>
            </form>
        </Modal>
    );
}
