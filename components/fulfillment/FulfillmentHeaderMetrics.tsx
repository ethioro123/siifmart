import React from 'react';

export interface FulfillmentHeaderMetricsProps {
    pending: number;
    active: number;
    completed: number;
    labels?: {
        pending?: string;
        active?: string;
        completed?: string;
    };
    className?: string;
}

/**
 * Compact operational summary for fulfillment headers.
 * Hidden on phones so the active job keeps the first screen.
 */
export const FulfillmentHeaderMetrics: React.FC<FulfillmentHeaderMetricsProps> = ({
    pending,
    active,
    completed,
    labels,
    className = ''
}) => {
    const stats = [
        {
            value: pending,
            label: labels?.pending || 'Pending',
            dotColor: 'bg-[var(--theme-status-warning)]'
        },
        {
            value: active,
            label: labels?.active || 'In Progress',
            dotColor: 'bg-[var(--theme-accent)]'
        },
        {
            value: completed,
            label: labels?.completed || 'Completed',
            dotColor: 'bg-[var(--theme-status-success)]'
        }
    ];

    return (
        <div className={`hidden sm:grid grid-cols-3 gap-0 w-auto shrink-0 select-none ${className}`}>
            {stats.map((stat, i) => (
                <div
                    key={i}
                    className={`px-3 py-2.5 text-left min-w-[82px] flex flex-col justify-center ${i > 0 ? 'border-l border-[var(--theme-border-subtle)]' : ''}`}
                >
                    <div className="flex items-center gap-1.5 mb-1">
                        <span className={`w-1.5 h-1.5 rounded-full ${stat.dotColor} shrink-0`} />
                        <span className="text-lg font-semibold tabular-nums leading-none tracking-tight text-[var(--theme-text-primary)]">
                            {stat.value}
                        </span>
                    </div>
                    <p className="text-xs text-[var(--theme-text-secondary)] font-medium leading-tight">
                        {stat.label}
                    </p>
                </div>
            ))}
        </div>
    );
};
