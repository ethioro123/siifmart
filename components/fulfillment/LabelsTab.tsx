import React from 'react';
import { useFulfillment } from './FulfillmentContext';
import { AssignLabelHub } from './assign/AssignLabelHub';
import { useLanguage } from '../../contexts/LanguageContext';

export const LabelsTab: React.FC = () => {
    const { t } = useLanguage();
    const {
        filteredProducts,
        addNotification,
        user,
        activeSite,
        zones, zonesLoading, zonesError, refreshJobs
    } = useFulfillment();

    return (
        <div className="min-w-0 w-full flex-1 overflow-y-auto space-y-4 sm:space-y-5">
            {activeSite?.id ? (
                <>
                {zonesError && <button type="button" onClick={refreshJobs} className="ui-action ui-action--secondary min-h-11">{t('warehouse.recoveryRetry')}</button>}
                <AssignLabelHub
                    key={activeSite.id}
                    filteredProducts={filteredProducts}
                    addNotification={addNotification}
                    t={t}
                    zones={zones || []}
                    zoneLoadState={zonesError ? 'error' : zonesLoading ? 'loading' : 'ready'}
                    onZoneUpdate={() => {}}
                    user={user}
                    activeSite={activeSite}
                />
                </>
            ) : (
                <p className="p-4 text-sm text-[var(--theme-text-secondary)]">
                    {t('warehouse.selectFacilityToPrepareLabels')}
                </p>
            )}
        </div>
    );
};
