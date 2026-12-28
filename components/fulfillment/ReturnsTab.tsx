import React, { useState } from 'react';
import type { RefundTenderMethod, User } from '../../types';
import { useData } from '../../contexts/DataContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useFulfillmentReturns } from '../../hooks/useFulfillmentReturns';
import type { ReturnInput } from '../../services/fulfillment-returns.service';
import { ReturnsIntakeForm } from './returns/ReturnsIntakeForm';
import Pagination from '../shared/Pagination';
import { formatDateTime } from '../../utils/formatting';
import { logger } from '../../utils/logger';

const reviewers = new Set(['group_ceo', 'country_managing_director', 'country_finance_director', 'regional_finance_manager', 'store_manager', 'cfo']);
const cashSettlers = new Set(['group_ceo', 'country_managing_director', 'country_finance_director', 'regional_finance_manager', 'cfo']);

interface Props {
    user: User | null;
    addNotification: (type: 'success' | 'alert' | 'info', message: string) => void;
}

export const ReturnsTab: React.FC<Props> = ({ user, addNotification }) => {
    const { activeSite, effectiveCountry } = useData();
    const { t } = useLanguage();
    const [mode, setMode] = useState<'intake' | 'pending' | 'history'>('intake');
    const [page, setPage] = useState(1);
    const resolvedSite = activeSite?.id || '';
    const resolvedCountry = activeSite?.country || effectiveCountry || '';
    const scope = JSON.stringify([resolvedSite, resolvedCountry, user?.id]);
    return (
        <ReturnsWorkspace
            key={scope}
            site={resolvedSite}
            country={resolvedCountry}
            user={user}
            mode={mode}
            setMode={m => { setMode(m); setPage(1); }}
            page={page}
            setPage={setPage}
            t={t}
            notify={addNotification}
        />
    );
};

function ReturnsWorkspace({
    site, country, user, mode, setMode, page, setPage, t, notify
}: {
    site: string;
    country: string;
    user: User | null;
    mode: 'intake' | 'pending' | 'history';
    setMode: (m: 'intake' | 'pending' | 'history') => void;
    page: number;
    setPage: (n: number) => void;
    t: (k: string, p?: Record<string, string | number>) => string;
    notify: Props['addNotification'];
}) {
    const api = useFulfillmentReturns(site, country, user?.id || '', mode, page);
    const [reason, setReason] = useState<Record<string, string>>({});
    const [settleRef, setSettleRef] = useState<Record<string, string>>({});
    const [settleMethod, setSettleMethod] = useState<Record<string, RefundTenderMethod>>({});
    const actorId = user?.employeeId || user?.id || '';
    const normalizedRole = (user?.role || '').toLowerCase();
    const isReviewer = reviewers.has(normalizedRole);
    const canSettleCash = cashSettlers.has(normalizedRole);
    const channelChoices: RefundTenderMethod[] = country === 'KE'
        ? (canSettleCash ? ['STORE_CREDIT', 'M_PESA', 'CASH'] : ['STORE_CREDIT', 'M_PESA'])
        : (canSettleCash ? ['STORE_CREDIT', 'TELEBIRR', 'CBE_BIRR', 'CASH'] : ['STORE_CREDIT', 'TELEBIRR', 'CBE_BIRR']);

    const submit = async (lines: ReturnInput[]) => {
        try {
            await api.submit.mutateAsync(lines);
            notify('success', t('warehouse.returnPendingSaved'));
        } catch (err) {
            logger.error('ReturnsTab', 'Failed to submit return intake', err);
            notify('alert', t('warehouse.returnSubmitFailed'));
        }
    };

    const decide = async (id: string, approve: boolean) => {
        try {
            await api.decide.mutateAsync({ id, approve, reason: reason[id] || '' });
            setReason(prev => {
                const next = { ...prev };
                delete next[id];
                return next;
            });
            notify('success', t('warehouse.returnDecisionSaved'));
        } catch (err) {
            logger.error('ReturnsTab', 'Failed to save return decision', err);
            notify('alert', t('warehouse.returnDecisionFailed'));
        }
    };

    const settle = async (id: string, defaultMethod?: RefundTenderMethod | null) => {
        const method = settleMethod[id] || defaultMethod || 'STORE_CREDIT';
        try {
            await api.settle.mutateAsync({ id, refundMethod: method, reference: settleRef[id] || '' });
            setSettleRef(prev => {
                const next = { ...prev };
                delete next[id];
                return next;
            });
            notify('success', t('warehouse.returnSettlementSaved'));
        } catch (err) {
            logger.error('ReturnsTab', 'Failed to settle return refund', err);
            notify('alert', t('warehouse.returnSettlementFailed'));
        }
    };

    const button = 'min-h-11 px-3 py-2 rounded-lg border border-[var(--theme-border)] disabled:opacity-50 focus-visible:outline-2';

    return (
        <section className="min-w-0 space-y-4 text-[var(--theme-text-primary)]">
            <h2 className="text-lg font-semibold">{t('warehouse.returnIntakeTitle')}</h2>
            <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.returnControlNote')}</p>
            <nav aria-label={t('warehouse.returnIntakeTitle')} className="flex flex-wrap gap-2">
                {(['intake', 'pending', 'history'] as const).map(m => (
                    <button
                        key={m}
                        type="button"
                        aria-pressed={mode === m}
                        className={`${button} ${mode === m ? 'bg-[var(--theme-bg-subtle)] font-semibold' : ''}`}
                        onClick={() => setMode(m)}
                    >
                        {t(`warehouse.returnMode_${m}`)}
                    </button>
                ))}
            </nav>

            {mode === 'intake' ? (
                <ReturnsIntakeForm
                    sale={api.sale}
                    pending={api.submit.isPending}
                    lookupPending={api.lookup.isPending}
                    onLookup={async ref => {
                        api.setSale(null);
                        try {
                            await api.lookup.mutateAsync(ref);
                        } catch (err) {
                            logger.error('ReturnsTab', 'Receipt lookup failed', err);
                            notify('alert', t('warehouse.returnLookupFailed'));
                        }
                    }}
                    onClear={() => api.setSale(null)}
                    onSubmit={submit}
                />
            ) : !site || !country ? (
                <p role="status" className="text-sm text-[var(--theme-text-secondary)]">
                    {t('warehouse.returnSelectFacility')}
                </p>
            ) : (
                <div className="space-y-3" aria-busy={api.requests.isFetching}>
                    {api.requests.isError ? (
                        <div role="alert">
                            {t('warehouse.returnLoadFailed')}{' '}
                            <button type="button" className={button} onClick={() => api.requests.refetch()}>
                                {t('warehouse.recoveryRetry')}
                            </button>
                        </div>
                    ) : api.requests.isPending ? (
                        <p role="status">{t('warehouse.recoveryLoading')}</p>
                    ) : (
                        <>
                            {!api.requests.data?.data.length && <p>{t('warehouse.returnNoRequests')}</p>}
                            {api.requests.data?.data.map(r => {
                                const chosenMethod = settleMethod[r.id] || (r.refund_method && channelChoices.includes(r.refund_method) ? r.refund_method : 'STORE_CREDIT');
                                const refVal = settleRef[r.id] || '';
                                const needsRef = chosenMethod !== 'STORE_CREDIT';
                                return (
                                    <article key={r.id} className="p-3 rounded-xl border border-[var(--theme-border)] space-y-3 min-w-0">
                                        <div className="flex flex-wrap justify-between gap-2 text-sm">
                                            <time dateTime={r.requested_at}>{formatDateTime(r.requested_at)}</time>
                                            <span>
                                                {t(`warehouse.returnStatus_${r.status}`)} · {r.currency} {r.refund_amount}
                                                {r.refund_method ? ` · ${r.refund_method.replace(/_/g, ' ')}` : ''}
                                                {r.settlement_reference ? ` · ${r.settlement_reference}` : ''}
                                            </span>
                                        </div>
                                        {r.lines.map(l => (
                                            <div key={l.saleItemId} className="flex flex-wrap gap-x-3 text-sm break-words">
                                                <span className="font-medium">{l.name}</span>
                                                <span>{l.quantity}</span>
                                                <span>{t(`warehouse.returnAction_${l.action}`)}</span>
                                                <span>{l.reason}</span>
                                            </div>
                                        ))}
                                        <details className="text-xs break-all">
                                            <summary>{t('warehouse.returnReferences')}</summary>
                                            {r.id}<br />{r.sale_id}
                                        </details>
                                        {mode === 'pending' && isReviewer && r.requested_by !== actorId && (
                                            <div className="flex flex-wrap gap-2">
                                                <input
                                                    className="min-h-11 min-w-0 flex-1 rounded-lg p-2 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)]"
                                                    aria-label={t('warehouse.returnDecisionReason')}
                                                    placeholder={t('warehouse.returnDecisionReason')}
                                                    value={reason[r.id] || ''}
                                                    onChange={e => setReason({ ...reason, [r.id]: e.target.value })}
                                                />
                                                <button
                                                    type="button"
                                                    className={button}
                                                    disabled={api.decide.isPending || (reason[r.id] || '').trim().length < 3}
                                                    onClick={() => decide(r.id, true)}
                                                >
                                                    {t('warehouse.returnApproveCredit')}
                                                </button>
                                                <button
                                                    type="button"
                                                    className={button}
                                                    disabled={api.decide.isPending || (reason[r.id] || '').trim().length < 3}
                                                    onClick={() => decide(r.id, false)}
                                                >
                                                    {t('warehouse.returnReject')}
                                                </button>
                                            </div>
                                        )}
                                        {mode === 'history' && r.status === 'approved' && isReviewer && r.requested_by !== actorId && (
                                            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--theme-border)]">
                                                <select
                                                    aria-label={t('warehouse.returnSettleRefund')}
                                                    value={chosenMethod}
                                                    onChange={e => setSettleMethod({ ...settleMethod, [r.id]: e.target.value as RefundTenderMethod })}
                                                    className="min-h-11 rounded-lg p-2 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-sm"
                                                >
                                                    {channelChoices.map(ch => (
                                                        <option key={ch} value={ch}>{ch.replace(/_/g, ' ')}</option>
                                                    ))}
                                                </select>
                                                <input
                                                    className="min-h-11 min-w-0 flex-1 rounded-lg p-2 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-sm"
                                                    aria-label={t('warehouse.returnSettlementRef')}
                                                    placeholder={t('warehouse.returnSettlementRef')}
                                                    value={refVal}
                                                    onChange={e => setSettleRef({ ...settleRef, [r.id]: e.target.value })}
                                                />
                                                <button
                                                    type="button"
                                                    className={button}
                                                    disabled={api.settle.isPending || (needsRef && refVal.trim().length < 4)}
                                                    onClick={() => settle(r.id, chosenMethod)}
                                                >
                                                    {t('warehouse.returnSettleRefund')}
                                                </button>
                                            </div>
                                        )}
                                    </article>
                                );
                            })}
                            <Pagination
                                currentPage={page}
                                totalPages={Math.max(1, Math.ceil((api.requests.data?.count || 0) / 25))}
                                totalItems={api.requests.data?.count || 0}
                                itemsPerPage={25}
                                onPageChange={setPage}
                                isLoading={api.requests.isFetching}
                            />
                        </>
                    )}
                </div>
            )}
        </section>
    );
}
