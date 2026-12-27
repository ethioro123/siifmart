interface SmartReplenishHeaderProps {
    criticalCount: number;
    stagedCount: number;
    t: (key: string) => string;
}

export function SmartReplenishHeader({ criticalCount, stagedCount, t }: SmartReplenishHeaderProps) {
    return (
        <dl className="flex shrink-0 flex-wrap gap-x-6 gap-y-2 border-b border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] px-4 py-2.5 text-sm md:px-6">
            <div className="flex items-center gap-2">
                <dt className="text-[var(--theme-text-secondary)]">{t('warehouse.transferCriticalNeeds')}</dt>
                <dd className="font-semibold tabular-nums">{criticalCount}</dd>
            </div>
            <div className="flex items-center gap-2">
                <dt className="text-[var(--theme-text-secondary)]">{t('warehouse.transferStagedDrafts')}</dt>
                <dd className="font-semibold tabular-nums">{stagedCount}</dd>
            </div>
        </dl>
    );
}
