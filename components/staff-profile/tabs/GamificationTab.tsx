import { Trophy } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useStore } from '../../../contexts/CentralStore';
import { workerPointsService } from '../../../services/gamification.service';
import PersonalProfileSectionState from '../PersonalProfileSectionState';
import { calculateBonus } from '../../WorkerPointsDisplay';
import { DEFAULT_BONUS_TIERS } from '../../../types';
import type { Employee, Site, SystemConfig } from '../../../types';
import { getCountryProfile } from '../../../utils/localization';

interface GamificationTabProps {
    employee: Employee;
    settings?: SystemConfig;
    sites: Site[];
}

export default function GamificationTab({ employee, settings, sites }: GamificationTabProps) {
    const workplace = sites.find(site => site.id === (employee.siteId || employee.site_id));
    const title = workplace?.type === 'Store' ? 'Store team points'
        : workplace?.type === 'Distribution Center' ? 'Distribution center points' : 'Warehouse points';
    const { user } = useStore();
    const pointsQuery = useQuery({
        queryKey: ['profile-worker-points', user?.id, employee.id, workplace?.id, workplace?.country],
        queryFn: () => workerPointsService.getProfilePoints(employee.id, workplace!.id),
        enabled: Boolean(user?.id && workplace?.country && workplace.type !== 'Store'),
        retry: false
    });
    const points = pointsQuery.data;

    if (workplace?.country && workplace.type !== 'Store' && (pointsQuery.isPending || pointsQuery.isError)) {
        return <PersonalProfileSectionState loading={pointsQuery.isPending} error={pointsQuery.isError}
            retry={() => void pointsQuery.refetch()} resource="points" />;
    }

    if (workplace?.type === 'Store' || !points) {
        return (
            <section className="ui-panel space-y-2 p-4 sm:p-5">
                <h3 className="font-semibold text-[var(--theme-text-primary)]">{title}</h3>
                <p className="text-sm text-[var(--theme-text-secondary)]">
                    {workplace?.type === 'Store'
                        ? 'Verified sales and settled returns contribute to team points. Authorized managers can see the receipt breakdown in Store Performance.'
                        : 'No points record is available for this workplace.'}
                </p>
            </section>
        );
    }

    const partition = workplace?.country ? settings?.countryConfigs?.[workplace.country] : undefined;
    const tiers = (workplace?.type === 'Distribution Center' ? partition?.dcBonusTiers : partition?.bonusTiers) || DEFAULT_BONUS_TIERS;
    const estimate = calculateBonus(points.monthlyPoints, tiers);
    const currency = workplace?.currency || (workplace?.country ? getCountryProfile(workplace.country).currency : undefined);
    const metrics = [
        ['This month', points.monthlyPoints.toLocaleString()],
        ['Lifetime', points.totalPoints.toLocaleString()],
        ['Level', `${points.level} · ${points.levelTitle}`],
        ...(points.rank > 0 ? [['Leaderboard rank', `#${points.rank}`]] : []),
        ...(currency && estimate.bonus > 0 ? [['Estimated bonus', `${currency} ${estimate.bonus.toLocaleString()}`]] : [])
    ];

    return (
        <div className="space-y-4">
            <section className="ui-panel space-y-4 p-4 sm:p-5">
                <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]"><Trophy size={17} aria-hidden="true" />{title}</h3>
                <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                    {metrics.map(([label, value]) => (
                        <div key={label} className="min-w-0">
                            <dt className="text-sm text-[var(--theme-text-secondary)]">{label}</dt>
                            <dd className="break-words text-lg font-semibold tabular-nums text-[var(--theme-text-primary)]">{value}</dd>
                        </div>
                    ))}
                </dl>
            </section>
            <section className="ui-panel p-4 sm:p-5">
                <h3 className="font-semibold text-[var(--theme-text-primary)]">Achievements</h3>
                {points.achievements?.length ? (
                    <ul className="mt-2 divide-y divide-[var(--theme-border)]">
                        {points.achievements.map(achievement => (
                            <li key={achievement.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
                                <div className="min-w-0">
                                    <p className="font-medium text-[var(--theme-text-primary)]">{achievement.name}</p>
                                    <p className="break-words text-[var(--theme-text-secondary)]">{achievement.description}</p>
                                </div>
                                <time className="text-[var(--theme-text-secondary)]" dateTime={achievement.unlockedAt}>{new Date(achievement.unlockedAt).toLocaleDateString()}</time>
                            </li>
                        ))}
                    </ul>
                ) : <p className="mt-2 text-sm text-[var(--theme-text-secondary)]">No achievements recorded yet.</p>}
            </section>
        </div>
    );
}
