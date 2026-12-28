import React, { useEffect, useRef, useState } from 'react';
import { X, ScanLine } from 'lucide-react';
import type { WMSJob } from '../../../types';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';
import { focusWithoutScroll } from '../../../utils/mobileFocus';

interface DriverScannerProps {
    jobs: WMSJob[];
    showChoices?: boolean;
    resolveOrderRef?: (ref: string) => string;
    onClose: () => void;
    onSelect: (job: WMSJob) => void;
}

/** Shipment lookup never changes custody or delivery status. */
export const DriverScanner: React.FC<DriverScannerProps> = ({ jobs, showChoices, resolveOrderRef, onClose, onSelect }) => {
    const { t } = useLanguage();
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [matches, setMatches] = useState<WMSJob[]>([]);
    const dialogRef = useFulfillmentDialogFocus(true, onClose);
    const choices = matches.length ? matches : showChoices && !error ? jobs : [];
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const frame = window.requestAnimationFrame(() => focusWithoutScroll(inputRef.current, true));
        return () => window.cancelAnimationFrame(frame);
    }, []);
    return <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="driver-scan-title"
        className="fixed inset-0 z-[110] flex items-start pt-6 sm:items-center sm:pt-0 justify-center bg-[var(--theme-bg-app)] p-4 overflow-y-auto h-[100dvh] max-h-[100dvh]">
        <div className="w-full max-w-md space-y-4">
            <div className="flex items-center justify-between gap-3">
                <h2 id="driver-scan-title" className="flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]"><ScanLine size={20} /> {t('warehouse.driverHub.findShipment')}</h2>
                <button type="button" onClick={onClose} aria-label={t('warehouse.driverHub.closeShipmentLookup')} className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)]"><X size={20} /></button>
            </div>
            <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.driverHub.scannerInstructions')}</p>
            <form className="space-y-3" onSubmit={event => {
                event.preventDefault();
                const scan = code.trim().replace(/^#/, '').toLowerCase();
                const found = scan ? jobs.filter(candidate => [
                    candidate.id, candidate.jobNumber, candidate.trackingNumber, formatJobId(candidate),
                    candidate.orderRef, candidate.orderRef && resolveOrderRef?.(candidate.orderRef)
                ].some(value => value?.toLowerCase() === scan)) : [];
                setMatches(found);
                if (found.length === 0) { setError(t('warehouse.driverHub.noShipmentMatch')); return; }
                setError('');
                if (found.length === 1) onSelect(found[0]);
            }}>
                <label className="block text-xs font-medium text-[var(--theme-text-primary)]" htmlFor="shipment-scan-code">{t('warehouse.driverHub.shipmentOrTrackingCode')}</label>
                <input ref={inputRef} id="shipment-scan-code" autoComplete="off" value={code} onChange={event => { setCode(event.target.value); setError(''); setMatches([]); }}
                    className="min-h-11 w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] p-3 font-mono text-sm text-[var(--theme-text-primary)] focus:outline-2 focus:outline-[var(--theme-primary)] scroll-mt-16 scroll-mb-16" />
                {error && <p role="alert" className="text-xs text-[var(--theme-text-secondary)]">{error}</p>}
                <button type="submit" className="min-h-11 w-full rounded-xl bg-[var(--theme-primary)] px-4 text-sm font-semibold text-[var(--theme-primary-text)]">{t('warehouse.driverHub.openManifest')}</button>
            </form>
            {choices.length > 0 && <section aria-label={t('warehouse.driverHub.chooseShipment')} className="space-y-2">
                <p role="status">{t('warehouse.driverHub.chooseShipment')}</p>
                <ul className="space-y-2">{choices.map(job => <li key={job.id}>
                    <button type="button" className="ui-action ui-action--secondary min-h-11 break-all" onClick={() => {
                        const current = jobs.find(candidate => candidate.id === job.id);
                        if (current) onSelect(current);
                        else { setMatches([]); setError(t('warehouse.driverHub.noShipmentMatch')); }
                    }}>{[formatJobId(job), job.orderRef && (resolveOrderRef?.(job.orderRef) || job.orderRef), job.trackingNumber].filter(Boolean).join(' · ')}</button>
                </li>)}</ul>
            </section>}
        </div>
    </div>;
};
