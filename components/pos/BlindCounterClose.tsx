import { useEffect, useState, useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from '../Modal';
import { useLanguage } from '../../contexts/LanguageContext';
import { useData } from '../../contexts/DataContext';
import { getSyncQueueTelemetry, subscribeSyncQueueTelemetry } from '../../utils/terminalTelemetryState';
export function BlindCounterClose({ isOpen, pending, onClose, onSubmit, denominations, setDenominations, notes, setNotes }: {
    isOpen: boolean; pending: boolean; onClose: () => void; onSubmit: () => void;
    denominations: Record<string, number>; setDenominations: (value: Record<string, number>) => void;
    notes: string; setNotes: (value: string) => void;
}) {
    const { t, currencySymbol } = useLanguage();
    const { effectiveCountry } = useData();
    const queue = useSyncExternalStore(subscribeSyncQueueTelemetry, getSyncQueueTelemetry, getSyncQueueTelemetry);
    const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
    const [confirmed, setConfirmed] = useState(false);
    useEffect(() => {
        setConfirmed(false);
        const syncOnline = () => setIsOnline(navigator.onLine);
        syncOnline();
        window.addEventListener('online', syncOnline);
        window.addEventListener('offline', syncOnline);
        return () => {
            window.removeEventListener('online', syncOnline);
            window.removeEventListener('offline', syncOnline);
        };
    }, [isOpen]);
    const syncBlocked = !isOnline || queue.pendingCount > 0;
    const values = effectiveCountry === 'KE' ? [1000,500,200,100,50,20,10,5,1] : [200,100,50,20,10,5,1];
    const actual = values.reduce((sum, denomination) => sum + denomination * (denominations[denomination] || 0), 0);
    return <Modal isOpen={isOpen} onClose={() => { if (!pending) onClose(); }} title={t('pos.counterCloseTitle')} size="lg" mobileFullScreen={true}>
        <form onSubmit={event => { event.preventDefault(); if (confirmed && !pending && !syncBlocked) onSubmit(); }} className="space-y-4">
            {syncBlocked && (
                <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-500" />
                    <div className="space-y-0.5">
                        <p className="font-semibold">{t(!isOnline ? 'pos.counterOfflineBlock' : 'pos.counterSyncPendingBlock')}</p>
                        {queue.pendingCount > 0 && (
                            <p className="text-[11px]">{t('pos.counterPendingCountLabel')}: {queue.pendingCount}</p>
                        )}
                    </div>
                </div>
            )}
            <p className="text-sm text-[var(--theme-text-secondary)]">{t('pos.counterBlindNotice')}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{values.map(value => <label key={value} className="text-sm font-semibold text-[var(--theme-text-primary)]">{currencySymbol} {value}<input type="number" min="0" max="100000" step="1" value={denominations[value] || ''} disabled={pending} onChange={event => { const count = Number(event.target.value); if (Number.isSafeInteger(count) && count>=0) setDenominations({ ...denominations, [value]: count }); }} className="block w-full min-h-11 p-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)]" /></label>)}</div>
            <p className="font-semibold text-[var(--theme-text-primary)]">{t('pos.counterCounted')}: {currencySymbol} {actual.toLocaleString()}</p>
            <label className="block text-sm text-[var(--theme-text-primary)]">{t('pos.counterReason')}<textarea maxLength={2000} value={notes} disabled={pending} onChange={event => setNotes(event.target.value)} className="block w-full min-h-20 p-2 border border-[var(--theme-border)] rounded-lg bg-[var(--theme-bg-subtle)]" /></label>
            <label className="flex items-start gap-2 text-sm text-[var(--theme-text-primary)] cursor-pointer touch-manipulation"><input type="checkbox" required checked={confirmed} disabled={pending || syncBlocked} onChange={event => setConfirmed(event.target.checked)} className="mt-1" />{t('pos.counterSubmit')}</label>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3"><button type="button" disabled={pending} onClick={onClose} className="ui-action ui-action--secondary w-full sm:w-auto touch-manipulation cursor-pointer">{t('pos.counterCancel')}</button><button type="submit" disabled={!confirmed || pending || syncBlocked} className="ui-action ui-action--primary w-full sm:w-auto touch-manipulation cursor-pointer">{t(pending ? 'pos.counterSaving' : 'pos.counterSubmit')}</button></div>
        </form>
    </Modal>;
}
