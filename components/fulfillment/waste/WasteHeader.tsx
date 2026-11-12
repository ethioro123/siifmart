import React from 'react';
import { AlertOctagon } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';

interface WasteHeaderProps {
    wasteViewMode: 'Log' | 'History';
    setWasteViewMode: (mode: 'Log' | 'History') => void;
}

export const WasteHeader: React.FC<WasteHeaderProps> = ({ wasteViewMode, setWasteViewMode }) => {
    const { t } = useLanguage();
    return <header className="ui-panel min-w-0 p-4 sm:p-5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
                <h2 className="flex min-w-0 items-center gap-2 text-lg font-semibold text-[var(--theme-text-primary)]">
                    <AlertOctagon size={20} className="shrink-0 text-[var(--theme-text-secondary)]" aria-hidden="true" />
                    <span className="min-w-0 break-words">{t('warehouse.wasteManagementTitle')}</span>
                </h2>
                <p className="mt-1 text-sm text-[var(--theme-text-secondary)] break-words">{t('warehouse.wasteSubtitle')}</p>
            </div>
            <div role="group" aria-label={t('warehouse.queueViews')} className="ui-segmented min-w-0 max-w-full">
                <button type="button" onClick={() => setWasteViewMode('Log')} aria-pressed={wasteViewMode === 'Log'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.logWaste')}</button>
                <button type="button" onClick={() => setWasteViewMode('History')} aria-pressed={wasteViewMode === 'History'} className="ui-segment min-w-0 whitespace-normal">{t('warehouse.history')}</button>
            </div>
        </div>
    </header>;
};
