import React, { useMemo } from 'react';
import { Crown, Award, User as UserIcon } from 'lucide-react';
import type { WorkerPoints } from '../../types';
import { dashboardPanelBaseClass } from '../dashboard/shared/DashboardLayout';

interface LeaderboardWidgetProps {
    workers: WorkerPoints[];
    currentUserId?: string;
}

export function LeaderboardWidget({ workers, currentUserId }: LeaderboardWidgetProps) {
    const sortedWorkers = useMemo(() =>
        [...workers].sort((a, b) => {
            const diffWeekly = (b.weeklyPoints || 0) - (a.weeklyPoints || 0);
            if (diffWeekly !== 0) return diffWeekly;
            return (b.totalPoints || 0) - (a.totalPoints || 0);
        }).slice(0, 5),
        [workers]
    );

    return (
        <div className={`${dashboardPanelBaseClass} flex flex-col justify-between overflow-hidden p-0`}>
            <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-[var(--theme-border)]">
                <h4 className="text-xs font-semibold text-[var(--theme-text-primary)] flex items-center gap-1.5">
                    <Crown className="text-[var(--theme-status-warning-text)]" size={14} />
                    <span>Top Performers</span>
                </h4>
                <span className="text-[10px] font-medium text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)] px-2.5 py-0.5 rounded-full">
                    This Week
                </span>
            </div>

            {sortedWorkers.length === 0 ? (
                <div className="p-4 text-center">
                    <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-subtle)] flex items-center justify-center mx-auto mb-2 text-[var(--theme-text-secondary)]">
                        <Award size={16} className="text-[var(--theme-status-warning-text)]" />
                    </div>
                    <p className="text-xs font-semibold text-[var(--theme-text-primary)]">No Activity Yet This Week</p>
                    <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5 max-w-[210px] mx-auto leading-snug">
                        Cashiers and fulfillment staff will rank here as transactions and jobs are completed.
                    </p>
                </div>
            ) : (
                <div className="divide-y divide-[var(--theme-border)]">
                    {sortedWorkers.map((worker, index) => {
                        const rank = index + 1;
                        const isCurrentUser = worker.employeeId === currentUserId;

                        return (
                            <div
                                key={worker.id || worker.employeeId || index}
                                className={`flex items-center gap-2.5 px-3.5 py-2 transition-colors ${
                                    isCurrentUser
                                        ? 'bg-[var(--theme-accent)]/5'
                                        : 'hover:bg-[var(--theme-bg-subtle)]'
                                }`}
                            >
                                {/* Rank badge */}
                                <div
                                    className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-[11px] font-mono shrink-0 ${
                                        rank === 1
                                            ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-text-primary)] shadow-2xs'
                                            : rank === 2
                                            ? 'bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-muted)]'
                                            : rank === 3
                                            ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-text-primary)]'
                                            : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)]'
                                    }`}
                                >
                                    {rank}
                                </div>

                                {/* Avatar */}
                                <div className="w-7 h-7 rounded-full bg-[var(--theme-bg-subtle)] flex items-center justify-center text-[var(--theme-text-secondary)] shrink-0 font-semibold text-[11px] overflow-hidden">
                                    {worker.employeeAvatar ? (
                                        <img src={worker.employeeAvatar} alt="" className="w-full h-full object-cover" />
                                    ) : (
                                        worker.employeeName?.charAt(0)?.toUpperCase() || <UserIcon size={12} />
                                    )}
                                </div>

                                {/* Name & Level */}
                                <div className="flex-1 min-w-0">
                                    <p
                                        className={`text-xs font-medium truncate flex items-center gap-1.5 ${
                                            isCurrentUser
                                                ? 'text-[var(--theme-accent)] font-semibold'
                                                : 'text-[var(--theme-text-primary)]'
                                        }`}
                                    >
                                        <span className="truncate">{worker.employeeName}</span>
                                        {isCurrentUser && (
                                            <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-[var(--theme-accent)]/10 text-[var(--theme-accent)]">
                                                You
                                            </span>
                                        )}
                                    </p>
                                    <p className="text-[10px] text-[var(--theme-text-secondary)]">
                                        Lv.{worker.level || 1} {worker.levelTitle || 'Rookie'}
                                    </p>
                                </div>

                                {/* Points */}
                                <div className="text-right shrink-0">
                                    <p className="text-xs font-mono font-bold text-[var(--theme-status-warning-text)]">
                                        {(worker.weeklyPoints || worker.totalPoints || 0).toLocaleString()}
                                    </p>
                                    <p className="text-[10px] font-semibold text-[var(--theme-text-secondary)] uppercase">
                                        pts
                                    </p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default LeaderboardWidget;
