import React, { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';

interface CountHeaderProps {
    countViewMode: 'Operations' | 'Reports' | 'Closing';
    setCountViewMode: (mode: 'Operations' | 'Reports' | 'Closing') => void;
    countSessionStatus: 'Idle' | 'Active' | 'Review';
    onCancelSession: () => void;
    isSubmitting: boolean;
    closingAvailable?: boolean;
}

export const CountHeader: React.FC<CountHeaderProps> = ({
    countViewMode, setCountViewMode, countSessionStatus, onCancelSession, isSubmitting, closingAvailable,
}) => {
    const { t } = useLanguage();
    const [confirmCancel, setConfirmCancel] = useState(false);

    useEffect(() => {
        if (countSessionStatus === 'Idle' || countViewMode !== 'Operations') {
            setConfirmCancel(false);
        }
    }, [countSessionStatus, countViewMode]);

    const description = countViewMode === 'Closing' ? null : countViewMode === 'Reports' ? t('warehouse.historicalAccuracyReports') :
        countSessionStatus === 'Idle' ? t('warehouse.startCountSession') :
        countSessionStatus === 'Active' ? t('warehouse.blindCountInProgress') : t('warehouse.reviewApproveVariances');

    return <header className="ui-panel min-w-0 p-4 sm:p-5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
                <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold text-[var(--theme-text-primary)]">
                    <ClipboardCheck size={20} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                    <span className="min-w-0 break-words">{t('warehouse.inventoryAuditTitle')}</span>
                </h2>
                {description && <p className="mt-1 text-sm text-[var(--theme-text-secondary)] break-words">{description}</p>}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented min-w-0 max-w-full">
                    <button type="button" onClick={() => setCountViewMode('Operations')} aria-pressed={countViewMode === 'Operations'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.operations')}</button>
                    <button type="button" onClick={() => setCountViewMode('Reports')} aria-pressed={countViewMode === 'Reports'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.reports')}</button>
                    {closingAvailable && <button type="button" onClick={() => setCountViewMode('Closing')} aria-pressed={countViewMode === 'Closing'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.storeClosing')}</button>}
                </div>
                {countSessionStatus !== 'Idle' && countViewMode === 'Operations' && (
                    confirmCancel ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setConfirmCancel(false);
                                    onCancelSession();
                                }}
                                disabled={isSubmitting}
                                className="ui-action min-h-11 bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] disabled:opacity-50"
                            >
                                {t('warehouse.confirmCancelShort')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setConfirmCancel(false)}
                                disabled={isSubmitting}
                                className="ui-action ui-action--secondary min-h-11 disabled:opacity-50"
                            >
                                {t('warehouse.keepSessionShort')}
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setConfirmCancel(true)}
                            disabled={isSubmitting}
                            className="ui-action min-h-11 bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] disabled:opacity-50"
                        >
                            {t('warehouse.cancelSession')}
                        </button>
                    )
                )}
            </div>
        </div>
    </header>;
};

export default CountHeader;
