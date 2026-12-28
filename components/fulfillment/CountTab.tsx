import React, { useState } from 'react';
import type { Product, Site, StockMovement, User, WMSJob } from '../../types';
import { CountHeader } from './count/CountHeader';
import { CountOperations } from './count/CountOperations';
import { StoreInventoryClosing } from './count/StoreInventoryClosing';
import { CountHistory } from './count/CountHistory';
import { useLanguage } from '../../contexts/LanguageContext';
import { useCountSession } from '../../hooks/useCountSession';

interface CountTabProps {
    products: Product[];
    activeSite?: Site | null;
    movements: StockMovement[];
    user: User | null;
    isSubmitting: boolean;
    setIsSubmitting: (v: boolean) => void;
    setSelectedJob: ((job: StockMovement) => void) | ((job: WMSJob | null) => void);
    setIsDetailsOpen: (open: boolean) => void;
    inventoryRequestsService?: unknown;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
}

export const CountTab: React.FC<CountTabProps> = ({
    products, movements, user, activeSite, isSubmitting, setIsSubmitting,
    setSelectedJob, setIsDetailsOpen, addNotification,
}) => {
    const { t } = useLanguage();
    const [countViewMode, setCountViewMode] = useState<'Operations' | 'Reports' | 'Closing'>('Operations');

    const {
        session,
        sessionLoading,
        loadError,
        startSession,
        recordCount,
        completeSession,
        cancelSession,
    } = useCountSession({
        user,
        activeSite,
        setIsSubmitting,
        addNotification,
        t,
    });

    const closingCountry = activeSite?.country;
    const closingAvailable = Boolean(user?.id && (closingCountry === 'ET' || closingCountry === 'KE')
        && (activeSite?.type === 'Store' || activeSite?.type === 'Dark Store'));
    const view = countViewMode === 'Closing' && !closingAvailable ? 'Operations' : countViewMode;
    const countStatus = session ? 'Active' : 'Idle';

    return (
        <div className="min-w-0 w-full space-y-4 sm:space-y-5">
            <CountHeader
                countViewMode={view}
                closingAvailable={closingAvailable}
                setCountViewMode={setCountViewMode}
                countSessionStatus={countStatus}
                onCancelSession={cancelSession}
                isSubmitting={isSubmitting}
            />
            {loadError && <p role="alert" className="rounded-xl border border-[var(--theme-status-danger-border)] bg-[var(--theme-status-danger-bg)] p-3 text-sm text-[var(--theme-text-primary)]">{t('warehouse.couldNotRestoreActiveCount')}</p>}
            {view === 'Closing' && activeSite && closingCountry && user ? (
                <StoreInventoryClosing key={`${activeSite.id}:${closingCountry}:${user.id}`} siteId={activeSite.id} country={closingCountry} viewerId={user.id} />
            ) : view === 'Operations' ? (
                <CountOperations
                    products={products}
                    user={user}
                    session={session}
                    isLoading={sessionLoading || isSubmitting}
                    onStart={startSession}
                    onRecordCount={recordCount}
                    onComplete={completeSession}
                    addNotification={addNotification}
                />
            ) : (
                <CountHistory
                    movements={movements}
                    products={products}
                    setSelectedJob={(movement) => (setSelectedJob as (job: StockMovement) => void)(movement)}
                    setIsDetailsOpen={setIsDetailsOpen}
                />
            )}
        </div>
    );
};

export default CountTab;
