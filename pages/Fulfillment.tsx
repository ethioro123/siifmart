import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
    Check, Filter, Grid, History as HistoryIcon, Map as MapIcon, User as UserIcon,
    AlertTriangle, Loader2, ArrowRight
} from 'lucide-react';
import { JobItem, User, Site, WMSJob, Product, PurchaseOrder } from '../types';
import { playBeep } from '../utils/audioUtils';
import { Protected } from '../components/Protected';
import Modal, { WorkspaceModalDesignProvider } from '../components/Modal';
import '../styles/workspace-modals.css';

import { useStore } from '../contexts/CentralStore';
import { useLanguage } from '../contexts/LanguageContext';
import { useData } from '../contexts/DataContext';
import { useFulfillmentData } from '../components/fulfillment/FulfillmentDataProvider';
import { useGamification } from '../contexts/GamificationContext';
import { FulfillmentProvider } from '../components/fulfillment/FulfillmentContext';
import Pagination from '../components/shared/Pagination';

import { useAdjustStockMutation } from '../hooks/useAdjustStockMutation';
import { useRelocateProductMutation } from '../hooks/useRelocateProductMutation';
import { CURRENCY_SYMBOL } from '../constants';
import { wmsJobsService, purchaseOrdersService, productsService, inventoryRequestsService, stockMovementsService } from '../services/supabase.service';
import { filterBySite } from '../utils/locationAccess';
import { generatePackLabelHTML } from '../utils/labels/PackLabelGenerator';
import { formatJobId, generateTrackingNumber } from '../utils/jobIdFormatter';
import { formatDateTime, formatRelativeTime } from '../utils/formatting';

import { FulfillmentContent } from '../components/fulfillment/FulfillmentContent';
import { useFilteredFulfillmentData } from '../hooks/useFilteredFulfillmentData';
import { useFulfillmentActions } from '../hooks/useFulfillmentActions';
import { usePutawayStock } from '../components/fulfillment/receive/hooks/usePutawayStock';
import { logger } from '../utils/logger';
import { useSearchParams } from 'react-router-dom';
import { getDefaultFulfillmentTab, getVisibleFulfillmentTabs } from '../utils/fulfillmentTabPermissions';

import { warehouse } from '../utils/translations/warehouse';
import { registerTranslationNamespace } from '../utils/translations/registry';

registerTranslationNamespace('warehouse', warehouse as Record<string, unknown>);

type OpTab = 'DOCKS' | 'RECEIVE' | 'PUTAWAY' | 'PICK' | 'PACK' | 'REPLENISH' | 'COUNT' | 'WASTE' | 'RETURNS' | 'ASSIGN' | 'LABELS' | 'TRANSFER' | 'DRIVER';



// --- SUB-COMPONENTS ---

const isUUID = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim());




// --- MAIN COMPONENT ---

export default function WarehouseOperations() {
    const { user } = useStore();
    const { t } = useLanguage();
    const {
        orders, products, allProducts, settings, sales, processReturn, employees, activeSite, sites, movements,
        addNotification, addProduct, refreshData, logSystemEvent
    } = useData();

    const {
        jobs, transfers, jobAssignments, historicalJobs, zones, zonesLoading, zonesError,
        receivePO, receivePOSplit, finalizePO, assignJob, updateJobItem, completeJob, resetJob, updateJobStatus, deleteJob,
        refreshJobs, fixBrokenJobs, loadHistoricalJobs
    } = useFulfillmentData();

    const { workerPoints, getWorkerPoints, getLeaderboard } = useGamification();

    const refreshOperationalData = useCallback(async () => {
        await refreshData(['products', 'orders', 'movements']);
    }, [refreshData]);

    const adjustStockMutation = useAdjustStockMutation();
    const relocateProductMutation = useRelocateProductMutation();

    const canApprove = ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'country_operations_director', 'country_supply_chain_director'].includes(user?.role || '');


    const [isMobileTabMenuOpen, setIsMobileTabMenuOpen] = useState(false); // Mobile Tab Selector Toggle


    // PO UUID RESOLUTION HELPER
    // Maps UUIDs (orderRef) back to readable PO Numbers for display
    const poNumberMap = useMemo(() => {
        const map = new Map<string, string>();
        orders?.forEach(o => {
            if (o.id) {
                // Prioritize real PO number from procurement if it exists
                const poRef = o.poNumber || o.po_number;
                map.set(o.id.toLowerCase(), poRef || o.id.slice(-4).toUpperCase());
            }
        });
        sales?.forEach(s => {
            if (s.id) map.set(s.id.toLowerCase(), s.receiptNumber || s.id.slice(-4).toUpperCase());
        });
        transfers?.forEach(t => {
            if (t.id) map.set(t.id.toLowerCase(), t.jobNumber || t.id.slice(-4).toUpperCase());
        });
        return map;
    }, [orders, sales, transfers]);

    const resolveOrderRef = useCallback((ref: string | undefined): string => {
        if (!ref) return '';
        // Try direct lookup
        const found = poNumberMap.get(ref.toLowerCase());
        if (found) return found;

        // Lenient fallback: If it's long and contains dashes (or looks like a full hex string), shorten it
        if (ref.length > 20 || isUUID(ref)) {
            return ref.slice(-4).toUpperCase();
        }
        return ref;
    }, [poNumberMap]);


    // --- SHARED FILTRATION & PAGINATION STATES ---













    // Gamification State
    const [showPointsPopup, setShowPointsPopup] = useState(false);
    const [earnedPoints, setEarnedPoints] = useState({ points: 0, message: '', bonuses: [] as { label: string; points: number }[] });




    // Calculate bonus for current user


    // LOCATION-BASED ACCESS CONTROL
    // CEOs MUST select a specific warehouse/store to view operations
    // If at HQ or no site selected, show empty results
    const isMultiSiteRole = ['group_ceo', 'auditor'].includes(user?.role || '');

    const isHQ = activeSite ? ['Administration', 'Administrative', 'Central Operations'].includes(activeSite.type) : 'N/A';
    const needsSiteSelection = isMultiSiteRole && (!activeSite || ['Administration', 'Administrative', 'Central Operations'].includes(activeSite.type));



    const {
        filteredJobs,
        filteredEmployees,
        filteredProducts,
        filteredMovements
    } = useFilteredFulfillmentData({
        jobs,
        employees: employees as any,
        products,
        movements,
        user,
        activeSite: activeSite || null
    });
    // RULE 10: historicalJobs comes from FulfillmentDataProvider (on-demand),
    // NOT derived from filteredJobs (which only contains active jobs).


    // TAB-LEVEL ACCESS CONTROL & WORKER SOVEREIGN LANDING
    const [searchParams, setSearchParams] = useSearchParams();

    const visibleTabs = useMemo(() => {
        return getVisibleFulfillmentTabs(user?.role);
    }, [user?.role]);

    const defaultRoleTab = useMemo(() => {
        return getDefaultFulfillmentTab(user?.role);
    }, [user?.role]);

    const resolveInitialTab = (): OpTab => {
        const queryTab = (searchParams.get('tab') || '').toUpperCase() as OpTab;
        if (queryTab && visibleTabs.includes(queryTab)) {
            return queryTab;
        }
        if (visibleTabs.includes(defaultRoleTab)) {
            return defaultRoleTab;
        }
        return visibleTabs[0] ?? 'RECEIVE';
    };

    const [activeTab, setActiveTab] = useState<OpTab>(resolveInitialTab);

    // Keep active tab synchronized when role changes or when URL search param updates
    useEffect(() => {
        const queryTab = (searchParams.get('tab') || '').toUpperCase() as OpTab;
        if (queryTab && visibleTabs.includes(queryTab)) {
            if (activeTab !== queryTab) setActiveTab(queryTab);
        } else if (!searchParams.get('tab')) {
            const roleDefault = defaultRoleTab && visibleTabs.includes(defaultRoleTab) ? defaultRoleTab : (visibleTabs[0] ?? 'RECEIVE');
            if (activeTab !== roleDefault) {
                setActiveTab(roleDefault);
            }
        } else if (!visibleTabs.includes(activeTab)) {
            const nextTab = visibleTabs.includes(defaultRoleTab) ? defaultRoleTab : (visibleTabs[0] ?? 'RECEIVE');
            setActiveTab(nextTab);
        }
    }, [user?.role, user?.id, searchParams, visibleTabs, defaultRoleTab, activeTab]);

    const handleSelectTab = useCallback((tab: OpTab) => {
        setActiveTab(tab);
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('tab', tab);
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const [selectedJob, setSelectedJob] = useState<WMSJob | null>(null);
    const [isDetailsOpen, setIsDetailsOpen] = useState(false);



    // --- SCANNER STATE ---
    const [receivingPO, setReceivingPO] = useState<PurchaseOrder | null>(null);
    const [isScannerMode, setIsScannerMode] = useState(false);

    // --- PICKING STATE ---
    // DISCREPANCY RESOLUTION STATE
    // Derived Confidence Score for Receiving
    // PICK Tab States    // pickJobsTotalPages and paginatedPickJobs moved to PickTab.tsx
    // dispatchTotalPages and paginatedDispatchJobs moved to DriverTab.tsx    // Assign Pagination State    // Count States    // Waste States    // Driver/Dispatch States    // Dock States    // Transfer History States    // Additional Missing States
    // Derived state for PO completion





    // --- RETURNS DATA --- moved to ReturnsTab.tsx

    // --- REVIEW & PRINT STATE ---


    // Pack Job Reprint State (uses same size/format as above)-Rich data for detailed labels

    // --- LOADING STATES (prevent double-clicking) ---
    const [label_sRePrint] = useState<string[]>([]);
    // const [creatingReplenishTask, setCreatingReplenishTask] = useState<string | null>(null); // Moved to ReplenishTab.tsx
    // const [approvingVariance, setApprovingVariance] = useState<number | null>(null); // Moved to CountTab.tsx
    // const [isDisposingWaste, setIsDisposingWaste] = useState(false); // Moved to WasteTab.tsx





    // --- PACKING STATE ---

    // Docks Tab State & Logic - Moved to DocksTab.tsx


    // [NEW] Quick one-click unload confirmation - stays on DOCKS tab

    // --- WAVE STATE ---

    // --- REPLENISH STATE ---
    // Moved to ReplenishTab.tsx

    // --- PUTAWAY STATE ---
    // Moved to PutawayTab.tsx

    // --- TRANSFER STATE ---
    // Moved to TransferTab.tsx







    const {
        isSubmitting,
        setIsSubmitting,
        handleStartJob
    } = useFulfillmentActions({
        user,
        filteredProducts,
        assignJob,
        updateJobStatus: updateJobStatus as any,
        addNotification,
        setSelectedJob,
        setIsDetailsOpen,
        setIsScannerMode,
        logSystemEvent,
        t
    });






    // Handle location selection
    // Handle location selection





    // --- UTILS ---

    const { putawayStock } = usePutawayStock();

    // --- RENDERERS ---

    // ScannerInterface extracted to ../components/fulfillment/ScannerInterface.tsx
    const contextValue: any = useMemo(() => ({
        user,
        activeSite,
        sites,
        products,
        allProducts,
        orders,
        sales,
        movements,
        transfers,
        employees,
        jobs,
        settings,
        workerPoints,
        getWorkerPoints,
        getLeaderboard,
        jobAssignments,
        refreshData: refreshOperationalData,
        addNotification,
        receivePO,
        receivePOSplit,
        finalizePO,
        assignJob,
        updateJobItem,
        completeJob,
        resetJob,
        addProduct,
        updateJobStatus,
        logSystemEvent,
        processReturn,
        deleteJob,
        t,
        adjustStockMutation,
        relocateProductMutation,
        putawayStock,
        zones, zonesLoading, zonesError,
        filteredJobs,
        filteredProducts,
        filteredEmployees,
        filteredMovements,
        historicalJobs,
        loadHistoricalJobs,
        resolveOrderRef,
        canApprove,
        isMultiSiteRole,
        isHQ,
        needsSiteSelection,
        handleStartJob,
        activeTab,
        setActiveTab: handleSelectTab,
        selectedJob,
        setSelectedJob,
        isDetailsOpen,
        setIsDetailsOpen,
        isSubmitting,
        setIsSubmitting,
        showPointsPopup,
        setShowPointsPopup,
        earnedPoints,
        setEarnedPoints,
        wmsJobsService,
        formatJobId,
        formatDateTime,
        generateTrackingNumber,
        isScannerMode,
        setIsScannerMode,
        receivingPO,
        setReceivingPO,
        refreshJobs,
        fixBrokenJobs
    }), [
        user, activeSite, sites, products, allProducts, orders, sales, movements, transfers,
        employees, jobs, settings, workerPoints, getWorkerPoints, getLeaderboard, jobAssignments,
        refreshOperationalData, addNotification, receivePO, receivePOSplit, finalizePO,
        assignJob, updateJobItem, completeJob, resetJob, addProduct, updateJobStatus,
        logSystemEvent, processReturn, deleteJob, t, adjustStockMutation, relocateProductMutation,
        putawayStock, zones, zonesLoading, zonesError, filteredJobs, filteredProducts,
        filteredEmployees, filteredMovements, historicalJobs, loadHistoricalJobs,
        resolveOrderRef, canApprove, isMultiSiteRole, isHQ, needsSiteSelection, handleStartJob,
        activeTab, handleSelectTab, selectedJob, isDetailsOpen, isSubmitting, setIsSubmitting,
        showPointsPopup, earnedPoints, isScannerMode, receivingPO, refreshJobs, fixBrokenJobs
    ]);



    // SITE SELECTION REMOVED: User requested to delete the "Select a Location" page.
    // If we are in Global View, we simply fall through to the main UI.
    // Filter logic below handles what data is shown.




    return (
        <Protected permission="ACCESS_WAREHOUSE" showMessage>
            <FulfillmentProvider value={contextValue}>
                <WorkspaceModalDesignProvider value={true}>
                    <FulfillmentContent />
                </WorkspaceModalDesignProvider>
            </FulfillmentProvider>
        </Protected>
    );
}
