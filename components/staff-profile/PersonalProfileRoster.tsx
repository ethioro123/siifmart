import { useQuery } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { useStore } from '../../contexts/CentralStore';
import { useRoster } from '../../contexts/RosterContext';
import { schedulesService } from '../../services/schedules.service';
import { calculateShiftHours, getWeekDates, getWeekMonday } from '../../utils/shiftPlanner';
import PersonalProfileSectionState from './PersonalProfileSectionState';

interface ProfileRosterProps {
    employeeId: string;
    siteId?: string;
    country?: string;
}
type Shift = { id: string; date: string; startTime: string; endTime: string };
type Week = ReturnType<typeof getWeekDates>;

function RosterList({ shifts, week }: { shifts: Shift[]; week: Week }) {
    if (!shifts.length) return <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">No shifts are visible for this week.</p>;
    const hours = shifts.reduce((sum, shift) => sum + calculateShiftHours(shift.startTime, shift.endTime), 0);
    return <>
        <p className="mt-2 text-sm tabular-nums text-[var(--theme-text-secondary)]">{hours.toLocaleString(undefined, { maximumFractionDigits: 1 })} hours scheduled</p>
        <ul className="mt-2 divide-y divide-[var(--theme-border)]">
            {shifts.map(shift => (
                <li key={shift.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
                    <time dateTime={shift.date}>{week.find(day => day.date === shift.date)?.dayName} · {shift.date}</time>
                    <span className="tabular-nums text-[var(--theme-text-secondary)]">{shift.startTime.slice(0, 5)} – {shift.endTime.slice(0, 5)}</span>
                </li>
            ))}
        </ul>
    </>;
}

function OwnRoster({ employeeId, siteId, country, week }: ProfileRosterProps & { week: Week }) {
    const { user } = useStore();
    const start = week[0].date;
    const end = week[week.length - 1].date;
    const enabled = Boolean(user?.id && siteId && country);
    const query = useQuery({
        queryKey: ['profile-roster', user?.id, employeeId, siteId, country, start],
        queryFn: () => schedulesService.getEmployeeWeek(employeeId, siteId!, country!, start, end),
        enabled, retry: false
    });
    if (!enabled) return <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">Roster unavailable for this workplace.</p>;
    if (query.isPending || query.isError) return <PersonalProfileSectionState loading={query.isPending}
        error={query.isError} retry={() => void query.refetch()} resource="this week’s roster" />;
    return <RosterList shifts={query.data} week={week} />;
}

function VisibleRoster({ employeeId, week }: { employeeId: string; week: Week }) {
    const { schedules } = useRoster();
    const days = new Set(week.map(day => day.date));
    const shifts = schedules.filter(shift => shift.employeeId === employeeId && days.has(shift.date) && shift.status !== 'Cancelled')
        .sort((left, right) => left.date.localeCompare(right.date) || left.startTime.localeCompare(right.startTime));
    return <RosterList shifts={shifts} week={week} />;
}

export default function PersonalProfileRoster({ isOwn, ...scope }: ProfileRosterProps & { isOwn: boolean }) {
    const week = getWeekDates(getWeekMonday(new Date()));
    return (
        <section className="ui-panel min-w-0 p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]">
                <CalendarDays size={17} aria-hidden="true" />This week’s roster
            </h3>
            {isOwn ? <OwnRoster {...scope} week={week} /> : <VisibleRoster employeeId={scope.employeeId} week={week} />}
        </section>
    );
}
