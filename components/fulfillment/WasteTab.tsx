import React, { useMemo, useState } from 'react';
import type { StockMovement, WMSJob } from '../../types';
import { useData } from '../../contexts/DataContext';
import { useStore } from '../../contexts/CentralStore';
import { useFulfillment } from './FulfillmentContext';
import { WasteHeader } from './waste/WasteHeader';
import { WasteLog } from './waste/WasteLog';
import { WasteHistory } from './waste/WasteHistory';

interface WasteTabProps {
    filteredMovements: StockMovement[];
    setSelectedJob: ((job: StockMovement) => void) | ((job: WMSJob | null) => void);
    setIsDetailsOpen: (open: boolean) => void;
}

export const WasteTab: React.FC<WasteTabProps> = ({
    filteredMovements, setSelectedJob, setIsDetailsOpen
}) => {
    const { products, addNotification, activeSite: dataActiveSite } = useData();
    const { user } = useStore();

    let fulfillmentContext: ReturnType<typeof useFulfillment> | null = null;
    try {
        fulfillmentContext = useFulfillment();
    } catch {
        // Fallback when rendered outside FulfillmentProvider
    }

    const activeSite = fulfillmentContext?.activeSite ?? dataActiveSite ?? null;
    const employees = fulfillmentContext?.employees ?? [];

    const scopedProducts = useMemo(() => {
        if (fulfillmentContext?.filteredProducts) {
            return fulfillmentContext.filteredProducts;
        }
        if (!activeSite?.id) return products;
        return products.filter(p => p.siteId === activeSite.id);
    }, [fulfillmentContext?.filteredProducts, products, activeSite?.id]);

    const [wasteViewMode, setWasteViewMode] = useState<'Log' | 'History'>('Log');

    return (
        <div className="min-w-0 w-full space-y-4 sm:space-y-5">
            <WasteHeader
                wasteViewMode={wasteViewMode}
                setWasteViewMode={setWasteViewMode}
            />

            {wasteViewMode === 'Log' && (
                <WasteLog
                    products={scopedProducts}
                    activeSite={activeSite}
                    user={user}
                    addNotification={addNotification}
                />
            )}

            {wasteViewMode === 'History' && (
                <WasteHistory
                    movements={filteredMovements}
                    products={scopedProducts}
                    employees={employees}
                    setSelectedJob={(movement) => (setSelectedJob as (job: StockMovement) => void)(movement)}
                    setIsDetailsOpen={setIsDetailsOpen}
                />
            )}
        </div>
    );
};
