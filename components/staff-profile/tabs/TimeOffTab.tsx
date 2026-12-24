import { useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useStore } from '../../../contexts/CentralStore';
import { readCountryLeaveAllowances } from '../../../services/hrPolicySettings';
import { leaveRequestsService } from '../../../services/leave-requests.service';
import type { Employee } from '../../../types';
import { RequestTimeOffModal, type LeaveSubmission } from '../modals/RequestTimeOffModal';
import PersonalProfileSectionState from '../PersonalProfileSectionState';

interface TimeOffTabProps {
    employee: Employee;
    isOwnProfile: boolean;
    canReview: boolean;
    country: string;
}

export default function TimeOffTab({ employee, isOwnProfile, canReview, country }: TimeOffTabProps) {
    const { user, showToast } = useStore();
    const cache = useQueryClient();
    const [isRequestOpen, setIsRequestOpen] = useState(false);
    const queryKey = ['profile-leave', user?.id, country, employee.id];
    const enabled = Boolean(user?.id && country);
    const requests = useQuery({
        queryKey, enabled, retry: false,
        queryFn: () => leaveRequestsService.fetchLeaves(country, employee.id)
    });
    const allowance = useQuery({
        queryKey: ['leave-allowances', user?.id, country],
        queryFn: () => readCountryLeaveAllowances(country),
        enabled, retry: false
    });
    const siteId = employee.siteId || employee.site_id;
    const refresh = () => { void cache.invalidateQueries({ queryKey }); };
    const submit = useMutation({
        mutationFn: (request: LeaveSubmission) => leaveRequestsService.createLeave({
            country_code: country, site_id: siteId, employee_id: employee.id,
            employee_name: employee.name, requested_by: user!.name, leave_type: request.type,
            start_date: request.startDate, end_date: request.endDate, days: request.days, reason: request.reason
        }),
        onSuccess: () => {
            setIsRequestOpen(false);
            refresh();
            showToast('Leave request submitted', 'success');
        }
    });
    const review = useMutation({
        mutationFn: async ({ id, decision }: { id: string; decision: 'Approved' | 'Rejected' }) => {
            if (!user) throw new Error('Sign in to review requests');
            const saved = await leaveRequestsService.reviewLeave(id, user, decision);
            if (!saved) throw new Error('Leave review was not confirmed');
        },
        onSuccess: refresh,
        onError: () => showToast('Could not save the leave decision', 'error')
    });

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">Leave requests</h3>
                {isOwnProfile && enabled && siteId && (
                    <button type="button" className="ui-action ui-action--primary min-h-11 gap-2" onClick={() => { submit.reset(); setIsRequestOpen(true); }}>
                        <Plus size={16} aria-hidden="true" />Request time off
                    </button>
                )}
            </div>
            {enabled ? <>
                <div className="rounded-xl bg-[var(--theme-bg-subtle)] px-4 py-3 text-sm text-[var(--theme-text-secondary)]">
                    {allowance.data
                        ? `Country policy (${country}): ${allowance.data.annualLeaveDays} annual days · ${allowance.data.sickLeaveDays} sick days`
                        : allowance.isError ? 'Country leave policy is unavailable.' : 'Loading country leave policy…'}
                </div>
                <PersonalProfileSectionState loading={requests.isPending} error={requests.isError} retry={() => void requests.refetch()} resource="leave requests" empty={requests.data?.length === 0 ? 'No leave requests on record.' : undefined} />
            </> : <p className="text-sm text-[var(--theme-text-secondary)]">Leave requests require a recorded workplace country.</p>}
            {Boolean(requests.data?.length) && <ul className="ui-panel divide-y divide-[var(--theme-border)]">
                {requests.data?.map(request => (
                    <li key={request.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <CalendarDays size={19} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-[var(--theme-text-primary)]">{request.leave_type}</p>
                            <p className="text-xs text-[var(--theme-text-secondary)]">
                                <time dateTime={request.start_date}>{request.start_date}</time> – <time dateTime={request.end_date}>{request.end_date}</time> · {request.days} {request.days === 1 ? 'day' : 'days'}
                            </p>
                            {request.reason && <p className="mt-1 break-words text-sm text-[var(--theme-text-secondary)]">{request.reason}</p>}
                            {request.rejection_reason && <p className="mt-1 break-words text-sm text-[var(--theme-status-danger-text)]">{request.rejection_reason}</p>}
                        </div>
                        <span className="rounded-lg bg-[var(--theme-bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--theme-text-primary)]">{request.status}</span>
                        {canReview && !isOwnProfile && request.status === 'Pending' && (
                            <div className="flex gap-2">
                                <button type="button" className="ui-action ui-action--secondary min-h-11" disabled={review.isPending} onClick={() => review.mutate({ id: request.id, decision: 'Rejected' })}>Reject</button>
                                <button type="button" className="ui-action ui-action--primary min-h-11" disabled={review.isPending} onClick={() => review.mutate({ id: request.id, decision: 'Approved' })}>Approve</button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>}
            {isRequestOpen && <RequestTimeOffModal onClose={() => setIsRequestOpen(false)} onSubmit={request => submit.mutate(request)} isPending={submit.isPending} hasError={submit.isError} />}
        </section>
    );
}
