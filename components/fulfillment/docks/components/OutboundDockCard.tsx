import React, { useState, useEffect } from 'react';
import { Truck, Navigation } from 'lucide-react';
import type { User, WMSJob } from '../../../../types';
import type { ShipmentAction } from '../../../../hooks/useShipmentWorkflow';
import { DOCK_BAYS, getShipmentDepartureError, getShipmentUnits } from '../../../../utils/shipmentWorkflow';
import { formatJobId } from '../../../../utils/jobIdFormatter';
import { useLanguage } from '../../../../contexts/LanguageContext';

interface Props {
    dock: string;
    occupiedDocks?: string[];
    destination?: string;
    job?: WMSJob;
    drivers: User[];
    canManage: boolean;
    busy: boolean;
    onOpen: (job: WMSJob) => void;
    onAction: (job: WMSJob, action: ShipmentAction) => Promise<void>;
}

export function OutboundDockCard({ dock, job, occupiedDocks = [], destination, drivers, canManage, busy, onOpen, onAction }: Props) {
    const { t } = useLanguage();
    const [carrier, setCarrier] = useState(job?.externalCarrierName || '');
    useEffect(() => setCarrier(job?.externalCarrierName || ''), [job?.id, job?.externalCarrierName]);
    const inputClass = 'ui-input min-w-0 min-h-11 w-full text-sm disabled:opacity-50';
    const reference = job ? formatJobId(job) : '';
    return <section className="min-w-0 space-y-3 rounded-2xl bg-[var(--theme-bg-subtle)] p-4">
        <h4 className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold text-[var(--theme-text-primary)]"><Truck size={16} className="shrink-0" aria-hidden="true" /> <span className="min-w-0 break-words">{dock === 'Staging' ? t('warehouse.docks.staging') : dock}</span> <span className="ml-auto text-xs font-normal text-[var(--theme-text-secondary)]">{job ? (dock === 'Staging' ? t('warehouse.docks.awaitingLoading') : t('warehouse.docks.loading')) : t('warehouse.docks.open')}</span></h4>
        {!job ? <p className="py-5 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.chooseDock')}</p> : <>
            <button type="button" onClick={() => onOpen(job)} className="min-h-11 w-full break-words text-left text-sm font-semibold text-[var(--theme-text-primary)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--theme-accent)]">{t('warehouse.docks.manifestUnits', { reference, count: getShipmentUnits(job) })}</button>
            {destination && <p className="text-sm text-[var(--theme-text-secondary)] break-words">{t('warehouse.docks.destination', { site: destination })}</p>}
            <label className="block space-y-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.loadingBay')}
                <select aria-label={t('warehouse.docks.loadingBayFor', { reference })} className={inputClass} value={dock === 'Staging' ? '' : dock} disabled={!canManage || busy}
                    onChange={event => { if (event.target.value) void onAction(job, { type: 'load', dock: event.target.value }); }}>
                    <option value="" disabled>{t('warehouse.docks.selectBayAfterLoading')}</option>
                    {DOCK_BAYS.map(bay => <option key={bay} value={bay} disabled={occupiedDocks.includes(`Dock ${bay}`)}>{bay}</option>)}
                </select>
            </label>
            <label className="block space-y-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.transport')}
                <select aria-label={t('warehouse.docks.transportFor', { reference })} className={inputClass} value={job.deliveryMethod || 'Internal'} disabled={!canManage || busy}
                    onChange={event => void onAction(job, { type: 'transport', method: event.target.value as 'Internal' | 'External' })}>
                    <option value="Internal">{t('warehouse.docks.internalDriver')}</option><option value="External">{t('warehouse.docks.externalCarrier')}</option>
                </select>
            </label>
            {job.deliveryMethod === 'External' ? <form className="flex min-w-0 flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void onAction(job, { type: 'carrier', name: carrier }); }}>
                <input aria-label={t('warehouse.docks.carrierFor', { reference })} placeholder={t('warehouse.docks.carrierName')} value={carrier} className={`${inputClass} flex-1`} disabled={!canManage || busy} onChange={event => setCarrier(event.target.value)} />
                <button type="submit" disabled={!canManage || busy || !carrier.trim() || carrier.trim() === job.externalCarrierName} className="ui-action ui-action--secondary min-h-11 disabled:opacity-40">{t('warehouse.docks.save')}</button>
            </form> : <label className="block space-y-1 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.docks.verifiedDriver')}
                <select aria-label={t('warehouse.docks.driverFor', { reference })} className={inputClass} value={job.assignedTo || ''} disabled={!canManage || busy}
                    onChange={event => void onAction(job, { type: 'assign', driverId: event.target.value })}>
                    <option value="">{t('warehouse.docks.assignDriver')}</option>
                    {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name}</option>)}
                </select>
            </label>}
            {getShipmentDepartureError(job) && <p className="text-sm text-[var(--theme-status-warning-text)]">{getShipmentDepartureError(job)}</p>}
            <button type="button" disabled={!canManage || busy || Boolean(getShipmentDepartureError(job)) || (job.deliveryMethod === 'External' && carrier.trim() !== job.externalCarrierName)}
                onClick={() => void onAction(job, { type: 'depart' })}
                className="ui-action ui-action--primary min-h-11 w-full text-sm disabled:opacity-40"><Navigation size={16} aria-hidden="true" />{t('warehouse.docks.releaseShipment')}</button>
            {dock !== 'Staging' && <button type="button" disabled={!canManage || busy} onClick={() => void onAction(job, { type: 'unstage' })}
                className="ui-action ui-action--secondary min-h-11 w-full text-sm disabled:opacity-40">{t('warehouse.docks.returnToStaging')}</button>}
        </>}
    </section>;
}
