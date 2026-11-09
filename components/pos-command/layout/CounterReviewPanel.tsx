import { useState, useRef, useEffect, useId } from 'react';
import { useCounterReview } from '../../../hooks/useCounterControl';
import { useData } from '../../../contexts/DataContext';
import { useStore } from '../../../contexts/CentralStore';
import { useLanguage } from '../../../contexts/LanguageContext';
import { posCommandSurfaceClass } from '../presentation';

export function CounterReviewPanel({ onBusyChange, surface = true }: { onBusyChange?: (busy: boolean) => void; surface?: boolean } = {}) {
    const { activeSite, effectiveCountry } = useData();
    const { user } = useStore();
    const { t, currencySymbol } = useLanguage();
    const titleId = useId();
    const [notes, setNotes] = useState<Record<string, string>>({});
    const allowed = ['store_manager', 'assistant_store_manager', 'head_cashier', 'shift_supervisor', 'regional_operations_manager', 'area_operations_manager', 'country_operations_director'].includes(user?.role || '');
    const { query, mutation } = useCounterReview(activeSite?.id || '', effectiveCountry || '', user?.id || '', allowed);
    const lock = useRef(false);
    const [saved, setSaved] = useState<string[]>([]);
    useEffect(() => { onBusyChange?.(mutation.isPending); }, [mutation.isPending, onBusyChange]);

    const decide = async (input: { id: string; type: 'shift' | 'drop'; notes: string }) => {
        if (lock.current || mutation.isPending || saved.includes(input.id)) return;
        lock.current = true;
        try {
            await mutation.mutateAsync(input);
            setSaved(previous => [...previous, input.id]);
            setNotes(previous => ({ ...previous, [input.id]: '' }));
        } catch {
            /* Mutation error is shown below. */
        } finally {
            lock.current = false;
        }
    };

    if (!allowed) return null;
    const shifts = (query.data?.shifts || []).filter(row => row.cashier_id !== user?.id);
    const drops = (query.data?.drops || []).filter(row => row.cashier_id !== user?.id);
    const sectionClass = surface
        ? `${posCommandSurfaceClass} space-y-4 sm:space-y-5`
        : 'space-y-4 sm:space-y-5';

    return (
        <section className={`${sectionClass} text-[var(--theme-text-primary)]`} aria-labelledby={titleId}>
            <div className="flex items-center justify-between gap-3">
                <h2 id={titleId} className="text-sm font-semibold">{t('pos.counterReview')}</h2>
                <button
                    type="button"
                    onClick={() => void query.refetch()}
                    disabled={query.isFetching || mutation.isPending}
                    className="min-h-11 px-3 rounded-xl bg-[var(--theme-bg-subtle)]/70 hover:bg-[var(--theme-bg-card-hover)] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50"
                >
                    {t('pos.counterRefresh')}
                </button>
            </div>
            {query.isLoading && <p role="status" className="text-[var(--theme-text-secondary)]">{t('pos.counterSaving')}</p>}
            {(query.isError || mutation.isError) && <p role="alert" className="text-[var(--theme-status-danger-text)]">{t('pos.counterReviewFailed')}</p>}
            {!query.isLoading && !query.isError && !shifts.length && !drops.length && (
                <p className="text-[var(--theme-text-secondary)]">{t('pos.counterReviewEmpty')}</p>
            )}
            {shifts.map(row => (
                <article key={row.id} className="p-4 rounded-2xl bg-[var(--theme-bg-subtle)]/65 space-y-3">
                    <p className="font-mono font-semibold">{row.counter_number} · {row.cashier_name} · {currencySymbol} {Number(row.variance).toLocaleString()}</p>
                    {row.ledger_version === 0 && <p role="status" className="text-[var(--theme-text-secondary)]">{t('pos.counterLegacyReview')}</p>}
                    <label className="block text-xs">
                        {t('pos.counterReviewNotes')}
                        <textarea
                            maxLength={2000}
                            value={notes[row.id] || ''}
                            onChange={event => setNotes({ ...notes, [row.id]: event.target.value })}
                            className="mt-1 block min-h-20 w-full resize-y p-3 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                        />
                    </label>
                    <button
                        type="button"
                        disabled={mutation.isPending || saved.includes(row.id) || (notes[row.id] || '').trim().length < 5}
                        onClick={() => void decide({ id: row.id, type: 'shift', notes: notes[row.id] })}
                        className="min-h-11 px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-primary-text)] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50"
                    >
                        {saved.includes(row.id) ? t('common.completed') : t('pos.counterReviewSubmit')}
                    </button>
                </article>
            ))}
            {drops.map(row => (
                <article key={row.id} className="p-4 rounded-2xl bg-[var(--theme-bg-subtle)]/65 flex flex-wrap items-center justify-between gap-3">
                    <p className="font-mono font-semibold">{row.cashier_name} · {row.currency} {Number(row.amount).toLocaleString()} · {row.safe_bag_number}</p>
                    <button
                        type="button"
                        disabled={mutation.isPending || saved.includes(row.id)}
                        onClick={() => void decide({ id: row.id, type: 'drop', notes: '' })}
                        className="min-h-11 px-4 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-primary-text)] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50"
                    >
                        {saved.includes(row.id) ? t('common.completed') : t('pos.counterDropApprove')}
                    </button>
                </article>
            ))}
        </section>
    );
}
