import React from 'react';
import { TransferWorkspace } from './TransferWorkspace';
import { useLanguage } from '../../../contexts/LanguageContext';
import { Product, Site, User } from '../../../types';
import { useData } from '../../../contexts/DataContext';

// --- Hook and Sub-Components ---
import { useSmartReplenishState } from './hooks/useSmartReplenishState';
import { SmartReplenishHeader } from './components/SmartReplenishHeader';
import { CriticalNeedsPanel } from './components/CriticalNeedsPanel';
import { AllocationSidebar } from './components/AllocationSidebar';

interface SmartReplenishModalProps {
    isOpen: boolean;
    onClose: () => void;
    sites: Site[];
    products: Product[];
    allProducts: Product[];
    user: User | null;
    wmsJobsService: any;
    productsService: any;
    addNotification: (type: any, message: string) => void;
    refreshData: () => Promise<void>;
    renderTabs: () => React.ReactNode;
}

export const SmartReplenishModal: React.FC<SmartReplenishModalProps> = ({
    isOpen,
    onClose,
    sites,
    products,
    allProducts,
    user,
    wmsJobsService,
    productsService,
    addNotification,
    refreshData,
    renderTabs
}) => {
    const { settings, effectiveCountry } = useData();
    const { t } = useLanguage();
    const activeCountry = effectiveCountry || settings?.country || 'ET';

    const state = useSmartReplenishState({
        isOpen,
        onClose,
        sites,
        products,
        allProducts,
        user,
        wmsJobsService,
        productsService,
        addNotification,
        refreshData,
        settings,
        activeCountry
    });

    if (!isOpen) return null;

    // Filter needs list based on search and status/store selectors
    const filteredItems = state.distHubLowStockItems.filter(item => {
        const siteName = sites.find((s: Site) => s.id === (item.siteId || item.site_id))?.name || '';
        const matchQuery =
            item.name.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
            item.sku.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
            siteName.toLowerCase().includes(state.searchQuery.toLowerCase());

        if (!matchQuery) return false;

        const stockRatio = item.stock / (item.minStock || 1);
        const isCritical = stockRatio <= 0.3;
        if (state.filterStatus === 'CRITICAL' && !isCritical) return false;
        if (state.filterStatus === 'LOW' && isCritical) return false;

        const storeId = item.siteId || item.site_id;
        if (state.filterStoreId !== 'ALL' && storeId !== state.filterStoreId) return false;

        return true;
    });

    const criticalCount = state.distHubLowStockItems.filter(item => (item.stock / (item.minStock || 1)) <= 0.3).length;
    const stagedCount = state.dbDraftJobs.length;

    return (
        <TransferWorkspace title={t('warehouse.smartReplenish')} closeLabel={t('warehouse.dismiss')}
            onClose={onClose} navigation={renderTabs()}>
            <SmartReplenishHeader criticalCount={criticalCount} stagedCount={stagedCount} t={t} />
            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:overflow-hidden">
                        {/* Left Panel: Store Needs List */}
                        <CriticalNeedsPanel
                            filteredItems={filteredItems}
                            searchQuery={state.searchQuery}
                            setSearchQuery={state.setSearchQuery}
                            filterStoreId={state.filterStoreId}
                            setFilterStoreId={state.setFilterStoreId}
                            filterStatus={state.filterStatus}
                            setFilterStatus={state.setFilterStatus}
                            distHubLowStockItems={state.distHubLowStockItems}
                            distHubLoading={state.distHubLoading}
                            fetchDistHubData={state.fetchDistHubData}
                            distHubSelectedSku={state.distHubSelectedSku}
                            distHubSelectedDestSite={state.distHubSelectedDestSite}
                            handleSelectLowStockProduct={state.handleSelectLowStockProduct}
                            sites={sites}
                        />

                        {/* Right Panel: Source Allocations Sidebar & Launchpad */}
                        <AllocationSidebar
                            distHubSelectedSku={state.distHubSelectedSku}
                            distHubSelectedDestSite={state.distHubSelectedDestSite}
                            distHubAvailableSources={state.distHubAvailableSources}
                            distHubAllocQty={state.distHubAllocQty}
                            incrementQty={state.incrementQty}
                            decrementQty={state.decrementQty}
                            handleQtyChange={state.handleQtyChange}
                            addToDistDraft={state.addToDistDraft}
                            dbDraftJobs={state.dbDraftJobs}
                            settings={settings}
                            user={user}
                            sites={sites}
                            allProducts={allProducts}
                            distHubLoading={state.distHubLoading}
                            setDistHubLoading={state.setDistHubLoading}
                            wmsJobsService={wmsJobsService}
                            addNotification={addNotification}
                            fetchDistHubData={state.fetchDistHubData}
                            updateDraftItemQty={state.updateDraftItemQty}
                            removeDraftItem={state.removeDraftItem}
                            deleteDraftManifest={state.deleteDraftManifest}
                            submitDistTransfers={state.submitDistTransfers}
                            getZoneName={state.getZoneName}
                            distHubLowStockItems={state.distHubLowStockItems}
                        />
            </div>
        </TransferWorkspace>
    );
};
