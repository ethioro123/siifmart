import React from 'react';
import type { PurchaseOrder } from '../../../types';
import { DocksHistory } from './DocksHistory';
import { DOCK_BAYS } from '../../../utils/shipmentWorkflow';

interface Props {
    orders: PurchaseOrder[];
    arrivals: PurchaseOrder[];
    assignDock: (dock: string, order: PurchaseOrder) => void;
    openReceiving: () => void;
    busy: boolean;
    viewMode: 'Process' | 'History';
    t: (key: string, params?: Record<string, string | number>) => string;
}

export const DocksInboundView: React.FC<Props> = ({ orders, arrivals, assignDock, openReceiving, busy, viewMode, t }) => {
    if (viewMode === 'History') return <DocksHistory orders={orders} t={t} />;
    return <div className="min-w-0 space-y-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div className="min-w-0"><h3 className="text-lg font-semibold text-[var(--theme-text-primary)]">{t('warehouse.docks.arrivalsTitle')}</h3>
                <p className="mt-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.arrivalsHelp')}</p></div>
            <button type="button" onClick={openReceiving} className="ui-action ui-action--primary min-h-11">{t('warehouse.docks.openReceiving')}</button>
        </div>
        <section className="ui-panel min-w-0 p-4 sm:p-5" aria-label={t('warehouse.docks.approvedDeliveries')}>
            <h4 className="text-base font-semibold text-[var(--theme-text-primary)]">{t('warehouse.docks.awaitingReceiving', { count: arrivals.length })}</h4>
            {arrivals.length === 0 ? <p className="mt-4 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.noArrivals')}</p> :
                <div className="mt-3 divide-y divide-[var(--theme-border)]">{arrivals.map(order => {
                    const reference = order.poNumber || order.po_number || order.id;
                    return <article key={order.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-4">
                        <div className="min-w-0"><p className="font-semibold text-sm text-[var(--theme-text-primary)] break-words">{reference} · {order.supplierName}</p>
                            <p className="mt-1 text-xs text-[var(--theme-text-secondary)] break-words">{order.status === 'Approved' ? t('warehouse.docks.statusApproved') : order.status === 'Partially Received' ? t('warehouse.docks.statusPartial') : order.status}{order.expectedDelivery ? ` · ${t('warehouse.docks.expectedDate', { date: order.expectedDelivery.slice(0, 10) })}` : ''}</p></div>
                        <label className="min-w-0 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.optionalBay')}
                            <select aria-label={t('warehouse.docks.bayForReference', { reference })} value={DOCK_BAYS.some(bay => bay === order.dockSlot) ? order.dockSlot : ''} disabled={busy}
                                onChange={event => assignDock(event.target.value, order)} className="ui-input mt-1 block min-h-11 max-w-full text-sm disabled:opacity-50">
                                <option value="">{t('warehouse.docks.noBayAssigned')}</option>
                                {DOCK_BAYS.map(bay => <option key={bay} value={bay} disabled={arrivals.some(other => other.id !== order.id && other.dockSlot === bay)}>{bay}</option>)}
                            </select>
                        </label>
                    </article>;
                })}</div>}
            <details className="mt-3 border-t border-[var(--theme-border)] pt-2 text-sm text-[var(--theme-text-secondary)]">
                <summary className="flex min-h-11 cursor-pointer items-center font-medium focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">{t('warehouse.docks.bayAvailability')}</summary>
                <ul className="mt-2 grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-3 gap-2">{DOCK_BAYS.map(bay => {
                    const order = arrivals.find(candidate => candidate.dockSlot === bay);
                    return <li key={bay} className="min-w-0 rounded-xl bg-[var(--theme-bg-subtle)] p-3 break-words">{bay}: {order ? t('warehouse.docks.bayOccupied', { reference: order.poNumber || order.po_number || 'PO' }) : t('warehouse.docks.bayAvailable')}</li>;
                })}</ul>
            </details>
        </section>
    </div>;
};
