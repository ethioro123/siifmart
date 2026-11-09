
import React from 'react';
import { TrendingUp, CheckCircle, Clock, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import { formatDateTime } from '../utils/formatting';
import { dashboardPanelClass } from './dashboard/shared/DashboardLayout';

interface FiscalYearDeckProps {
    year: number;
    currentQuarter: number; // 1-4
    metrics?: {
        q1: { value: string; label: string; trend?: string };
        q2: { value: string; label: string; trend?: string };
        q3: { value: string; label: string; trend?: string };
        q4: { value: string; label: string; trend?: string };
    };
    onQuarterSelect?: (q: number) => void;
}

const FiscalYearDeck: React.FC<FiscalYearDeckProps> = ({ year, currentQuarter, metrics, onQuarterSelect }) => {
    // Helper to get quarter dates
    const getQuarterDates = (q: number) => {
        const start = new Date(year, (q - 1) * 3, 1);
        const end = new Date(year, q * 3, 0);
        return `${formatDateTime(start)} - ${formatDateTime(end)}`;
    };

    // Helper calculate progress for CURRENT quarter
    const getProgress = () => {
        const now = new Date();
        const q = Math.floor(now.getMonth() / 3) + 1;
        if (q !== currentQuarter || now.getFullYear() !== year) return 100;

        const start = new Date(year, (q - 1) * 3, 1);
        const end = new Date(year, q * 3, 0);
        const totalDays = (end.getTime() - start.getTime()) / (1000 * 3600 * 24);
        const daysPassed = (now.getTime() - start.getTime()) / (1000 * 3600 * 24);
        return Math.min(100, Math.max(0, (daysPassed / totalDays) * 100));
    };

    const quarters = [1, 2, 3, 4];

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {quarters.map((q) => {
                const isCompleted = year < new Date().getFullYear() || (year === new Date().getFullYear() && q < currentQuarter);
                const isCurrent = year === new Date().getFullYear() && q === currentQuarter;
                const isFuture = year > new Date().getFullYear() || (year === new Date().getFullYear() && q > currentQuarter);

                const data = metrics ? metrics[`q${q}` as keyof typeof metrics] : null;

                return (
                    <motion.div
                        key={q}
                        whileHover={{ y: -2 }}
                        transition={{ duration: 0.15 }}
                        onClick={() => onQuarterSelect && onQuarterSelect(q)}
                        className={`
                            ${dashboardPanelClass} relative min-w-0 flex flex-col justify-between transition-all duration-200 cursor-pointer
                            ${isCurrent
                                ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-subtle)]/40 shadow-xs ring-1 ring-[var(--theme-accent)]/20'
                                : isCompleted
                                    ? 'hover:border-[var(--theme-border-focus)] hover:bg-[var(--theme-bg-card-hover)]'
                                    : 'opacity-65 hover:opacity-85'}
                        `}
                    >
                        <div>
                            {/* Header */}
                            <div className="flex justify-between items-start mb-3">
                                <div>
                                    <h3 className={`font-mono font-bold text-lg ${isCurrent ? 'text-[var(--theme-accent)]' : 'text-[var(--theme-text-primary)]'}`}>
                                        Q{q}
                                    </h3>
                                    <p className="text-[11px] text-[var(--theme-text-secondary)] font-mono mt-0.5">
                                        {getQuarterDates(q)}
                                    </p>
                                </div>
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                                    isCurrent
                                        ? 'bg-[var(--theme-accent-subtle)] text-[var(--theme-accent)] border-[var(--theme-border-accent)]'
                                        : isCompleted
                                            ? 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] border-[var(--theme-status-success-border)]'
                                            : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                                }`}>
                                    {isCurrent ? <Clock size={15} /> : isCompleted ? <CheckCircle size={15} /> : <Lock size={15} />}
                                </div>
                            </div>

                            {/* Metric (if provided) */}
                            {data ? (
                                <div className="mb-2">
                                    <p className="text-2xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">
                                        {data.value}
                                    </p>
                                    <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">{data.label}</p>
                                    {data.trend && (
                                        <div className="mt-1 text-xs flex items-center gap-1 text-[var(--theme-status-success-text)] font-mono">
                                            <TrendingUp size={12} /> {data.trend}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="h-10 flex items-center">
                                    {isFuture ? (
                                        <p className="text-xs text-[var(--theme-text-secondary)] italic">Locked</p>
                                    ) : (
                                        <p className="text-xs text-[var(--theme-text-secondary)] italic">--</p>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Progress Bar (Current Only) */}
                        {isCurrent && (
                            <div className="mt-3 pt-2.5 border-t border-[var(--theme-border)]/50">
                                <div className="w-full bg-[var(--theme-border)] h-1.5 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-[var(--theme-accent)] rounded-full transition-all duration-300"
                                        style={{ width: `${getProgress()}%` }}
                                    />
                                </div>
                                <p className="text-[11px] font-mono text-[var(--theme-accent)] text-right mt-1.5 font-medium">
                                    {Math.round(getProgress())}% Elapsed
                                </p>
                            </div>
                        )}
                    </motion.div>
                );
            })}
        </div>
    );
};

export default FiscalYearDeck;
