import React, { useState, useRef, useEffect } from 'react';
import {
    X, AlertTriangle, Clock, Truck, ShieldAlert,
    MessageSquare, Send, CheckCircle, Navigation
} from 'lucide-react';
import { User, WMSJob } from '../../../types';
import { useFulfillmentDialogFocus } from '../../../hooks/useFulfillmentDialogFocus';
import { formatJobId } from '../../../utils/jobIdFormatter';
import { logger } from '../../../utils/logger';

interface IncidentReportModalProps {
    t: (key: string) => string;
    isOpen: boolean;
    onClose: () => void;
    user: User | null;
    activeJob?: WMSJob | null;
    shipments?: WMSJob[];
    onReport: (data: {
        type: string;
        description: string;
        jobId?: string;
    }) => Promise<void>;
}

export const IncidentReportModal: React.FC<IncidentReportModalProps> = ({
    t,
    isOpen,
    onClose,
    user,
    activeJob,
    shipments = [],
    onReport
}) => {
    const [issueType, setIssueType] = useState('Traffic / Delay');
    const [description, setDescription] = useState('');
    const saveLock = useRef(false);
    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);

    const [jobId, setJobId] = useState('');
    const close = () => { if (!saveLock.current) onClose(); };
    const dialogRef = useFulfillmentDialogFocus(isOpen, close, !isSubmitting);
    useEffect(() => {
        if (!isOpen) return;
        setDescription('');
        setIssueType('Traffic / Delay');
        setError('');
        setIsSuccess(false);
        setJobId(activeJob?.id || '');
    }, [isOpen]);
    const reportJob = shipments.find(job => job.id === jobId) || (activeJob?.id === jobId ? activeJob : null);
    if (!isOpen) return null;

    const issueTypes = [
        { id: 'Traffic / Delay', label: t('warehouse.driverHub.trafficDelay'), icon: Clock, color: 'text-[var(--theme-status-warning-text)]', bg: 'bg-[var(--theme-status-warning-bg)]' },
        { id: 'Vehicle Issue', label: t('warehouse.driverHub.vehicleIssue'), icon: Truck, color: 'text-[var(--theme-status-warning-text)]', bg: 'bg-[var(--theme-status-warning-bg)]' },
        { id: 'Customer Not Found', label: t('warehouse.driverHub.customerNotFound'), icon: Navigation, color: 'text-[var(--theme-primary)]', bg: 'bg-[var(--theme-primary)]/10' },
        { id: 'Security / Access', label: t('warehouse.driverHub.securityAccess'), icon: ShieldAlert, color: 'text-[var(--theme-status-danger-text)]', bg: 'bg-[var(--theme-status-danger-bg)]' },
        { id: 'Package Damage', label: t('warehouse.driverHub.packageDamage'), icon: AlertTriangle, color: 'text-[var(--theme-status-danger-text)]', bg: 'bg-[var(--theme-status-danger-bg)]' },
        { id: 'Other', label: t('warehouse.driverHub.other'), icon: MessageSquare, color: 'text-[var(--theme-text-muted)]', bg: 'bg-[var(--theme-bg-subtle)]' }
    ];

    const handleSubmit = async () => {
        if (!description.trim() || saveLock.current) return;
        saveLock.current = true;
        setError('');
        setIsSubmitting(true);
        try {
            await onReport({
                type: issueType,
                description: description.trim(),
                jobId: reportJob?.id
            });
            setIsSuccess(true);
        } catch (err) {
            logger.error('IncidentReportModal', 'caught error', err as Error);
            setError(t('warehouse.driverHub.incidentUnconfirmed'));
        } finally {
            saveLock.current = false;
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4 bg-[color-mix(in_srgb,var(--theme-overlay)_60%,transparent)] overflow-x-hidden animate-in fade-in duration-200">
            <div ref={dialogRef} role="dialog" aria-modal="true" tabIndex={-1} aria-label={t('warehouse.driverHub.report')} className="bg-[var(--theme-bg-card)] w-full max-w-md rounded-3xl border border-[var(--theme-border)] shadow-xl flex flex-col isolate overflow-hidden max-h-[90dvh] relative">

                {/* Header */}
                <div className="p-4 sm:p-5 border-b border-[var(--theme-border)] flex justify-between items-center bg-[var(--theme-bg-subtle)] shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] flex items-center justify-center shrink-0">
                            <AlertTriangle size={18} />
                        </div>
                        <div>
                            <h2 className="text-base font-semibold text-[var(--theme-text-primary)] tracking-tight">
                                {t('warehouse.driverHub.reportIncident')}
                            </h2>
                            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                                {t('warehouse.driverHub.incidentInstructions')}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={close}
                        disabled={isSubmitting}
                        aria-label={t('warehouse.driverHub.close')}
                        className="w-10 h-10 min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-[var(--theme-bg-card)] rounded-full text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] transition-colors shrink-0 touch-manipulation"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
                    {isSuccess ? (
                        <div className="py-10 flex flex-col items-center text-center animate-in zoom-in-95">
                            <div className="w-14 h-14 bg-[var(--theme-status-success-bg)] rounded-2xl flex items-center justify-center border border-[var(--theme-status-success-border)] mb-3">
                                <CheckCircle className="text-[var(--theme-status-success-text)]" size={28} />
                            </div>
                            <h3 className="text-[var(--theme-text-primary)] font-semibold text-sm mb-1">
                                {t('warehouse.driverHub.reportLogged')}
                            </h3>
                            <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={close}>{t('warehouse.driverHub.done')}</button>
                        </div>
                    ) : (
                        <>
                            {shipments.length > 0 && <label className="block text-sm">
                                {t('warehouse.driverHub.incidentShipment')}
                                <select className="ui-input min-h-11 w-full" value={jobId} disabled={isSubmitting} onChange={event => setJobId(event.target.value)}>
                                    <option value="">{t('warehouse.driverHub.incidentNoShipment')}</option>
                                    {shipments.map(job => <option key={job.id} value={job.id}>{formatJobId(job)}</option>)}
                                </select>
                            </label>}
                            {/* Type Selection */}
                            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 min-w-0">
                                {issueTypes.map((type) => (
                                    <button
                                        key={type.id}
                                        disabled={isSubmitting}
                                        aria-pressed={issueType===type.id}
                                        onClick={() => setIssueType(type.id)}
                                        className={`flex items-center gap-2.5 p-2.5 min-h-[44px] min-w-0 rounded-xl border transition-all active:scale-[0.98] touch-manipulation ${
                                            issueType === type.id
                                                ? 'bg-[var(--theme-bg-card)] border-[var(--theme-primary)] text-[var(--theme-text-primary)] ring-1 ring-[var(--theme-primary)]/30'
                                                : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
                                        }`}
                                    >
                                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${type.bg}`}>
                                            <type.icon size={14} className={type.color} />
                                        </div>
                                        <span className="text-xs font-medium text-left leading-tight min-w-0 break-words">{type.label}</span>
                                    </button>
                                ))}
                            </div>

                            {/* Details Input */}
                            <div className="space-y-1.5">
                                <label className="text-xs font-medium text-[var(--theme-text-secondary)]">
                                    {t('warehouse.driverHub.incidentIntel')}
                                </label>
                                <textarea
                                    value={description}
                                    disabled={isSubmitting}
                                    maxLength={1500}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder={t('warehouse.driverHub.describeSituation')}
                                    aria-label={t('warehouse.driverHub.incidentIntel')}
                                    title={t('warehouse.driverHub.incidentIntel')}
                                    rows={3}
                                    className="w-full bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-xl p-3 text-xs text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] min-h-[96px] focus:outline-none border-[var(--theme-status-danger-border)] focus:ring-1 ring-[var(--theme-status-danger-border)] transition-colors"
                                />
                            </div>

                            {/* Submit */}
                            {error && <p role="alert" className="text-sm text-[var(--theme-text-primary)]">{error}</p>}
                        <button
                                onClick={handleSubmit}
                                disabled={isSubmitting || !description.trim()}
                                className="w-full min-h-[44px] py-3 bg-[var(--theme-status-danger-bg)] bg-[var(--theme-status-danger-bg)] disabled:opacity-50 text-[var(--theme-text-primary)] rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98] touch-manipulation shrink-0"
                            >
                                <Send size={14} />
                                {isSubmitting ? t('warehouse.driverHub.sending') : t('warehouse.driverHub.transmitReport')}
                            </button>
                        </>
                    )}
                </div>

                {/* Footer Context */}
                {!isSuccess && reportJob && (
                    <div className="p-3 bg-[var(--theme-bg-subtle)] border-t border-[var(--theme-border)] flex items-center justify-center shrink-0">
                        <span className="text-xs text-[var(--theme-text-secondary)]">
                            {t('warehouse.driverHub.linkedToJob')}: <span className="text-[var(--theme-text-primary)] font-mono font-medium">#{formatJobId(reportJob)}</span>
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
};
