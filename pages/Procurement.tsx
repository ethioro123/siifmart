import { useApprovalDestination } from '../hooks/useApprovalDestination';
import { getProcurementScope, filterProcurementSites } from '../utils/procurementScope';
import { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Truck, Plus, RefreshCw, ShieldAlert, Clock } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useStore } from '../contexts/CentralStore';
import { PurchaseOrder, Product } from '../types';
import { realtimeService } from '../services/realtime.service';
import { useDateFilter } from '../hooks/useDateFilter';
import { getDateRangeBounds } from '../hooks/financialsHelpers';
import {
    useProcurementMetricsQuery,
    useProcurementSuppliersQuery,
    usePurchaseOrdersQuery,
} from '../hooks/usePurchaseOrderMutations';
import { ProcurementDashboard } from '../components/procurement/ProcurementDashboard';
import { PurchaseOrdersList } from '../components/procurement/PurchaseOrdersList';
import { SupplierManagement } from '../components/procurement/SupplierManagement';
import { CreatePOModal } from '../components/procurement/CreatePOModal';
import { Protected } from '../components/Protected';
import { logger } from '../utils/logger';
import { getCountryProfile, type Country } from '../utils/localization';
import { VendorRelationsTab } from '../components/procurement/VendorRelationsTab';
import { CustomsImportTab } from '../components/procurement/CustomsImportTab';
import { InboundQCTab } from '../components/procurement/InboundQCTab';
import { RegionalScopeBanner } from '../components/regional-ops/RegionalScopeBanner';
import { useSupplierMutations } from '../hooks/useSupplierMutations';
import { usePausedPODrafts } from '../components/procurement/hooks/usePausedPODrafts';
import type { StoredPODraft } from '../utils/procurementDraftStorage';
import { WeeklyMarketPulseTab } from '../components/procurement/WeeklyMarketPulseTab';
import { CompetitiveSourcingTab } from '../components/procurement/CompetitiveSourcingTab';

const ITEMS_PER_PAGE = 20;

interface MetricsCategoryPoint {
    name: string;
    value: number;
}

interface MetricsTrendPoint {
    name: string;
    spend: number;
}

interface RawProcurementMetrics {
    totalSpend?: number;
    openPO?: number;
    pendingValue?: number;
    pendingSignOffs?: number;
    potentialRevenue?: number;
    categoryData?: MetricsCategoryPoint[];
    trendData?: MetricsTrendPoint[];
}

export default function Procurement() {
    const queryClient = useQueryClient();
    const { user } = useStore();
    const { createSupplier, verifySupplier, verifySupplierSettlement } = useSupplierMutations();
    const { suppliers: allSuppliers, sites, settings, effectiveCountry, regions } = useData();

    const procurementScope = getProcurementScope(user, sites);
    const isRegionalStaff = !['global', 'country'].includes(procurementScope.kind);

    const activeCountry: Country = (effectiveCountry || (settings?.country as Country) || 'ET');
    const countryProfile = getCountryProfile(activeCountry);
    const currencySymbol = countryProfile.currencySymbol;
    const targetRegionCode = procurementScope.regionCode;
    const activeRegion = useMemo(() => {
        return (regions || []).find(r => r.code === targetRegionCode);
    }, [regions, targetRegionCode]);
    const regionalAutonomousPoLimit = activeRegion?.autonomous_po_limit ?? (activeCountry === 'KE' ? 500000 : 150000);
    const countrySiteIds = useMemo(
        () => filterProcurementSites(sites, activeCountry, procurementScope).map(site => site.id),
        [sites, activeCountry, procurementScope]
    );

    const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'suppliers' | 'market_pulse' | 'competitive_sourcing' | 'vendor_relations' | 'customs_import' | 'inbound_qc'>('overview');
    useApprovalDestination(params => { if (params.get('tab') === 'orders') setActiveTab('orders'); });

    const storePulseRole = Boolean(user?.role && ['store_manager', 'area_operations_manager'].includes(user.role));
    const competitiveSourcingRole = Boolean(user?.role && ['group_ceo', 'group_cco', 'country_managing_director', 'country_commercial_director', 'regional_procurement_manager'].includes(user.role));

    const [currentPage, setCurrentPage] = useState(1);
    const [supplierPage, setSupplierPage] = useState(1);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('All');
    const [poSort, setPoSort] = useState('dateDesc');
    const [poSupplierFilter, setPoSupplierFilter] = useState('All');

    const { dateRange, setDateRange } = useDateFilter('This Month');
    const { startDate, endDate } = useMemo(() => getDateRangeBounds(dateRange), [dateRange]);

    const [isCreatePOOpen, setIsCreatePOOpen] = useState(false);
    const [editingPO, setEditingPO] = useState<PurchaseOrder | null>(null);
    const [initialSupplierId, setInitialSupplierId] = useState<string | undefined>(undefined);
    const [initialProduct, setInitialProduct] = useState<Product | null>(null);
    const [resumingDraft, setResumingDraft] = useState<StoredPODraft | null>(null);

    const { drafts: pausedDrafts, deleteDraft: handleDeletePausedDraft } = usePausedPODrafts({
        countryCode: activeCountry,
        userId: user?.id
    });

    // Reset pagination when filters, sort, or country change
    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, statusFilter, poSupplierFilter, poSort, activeCountry]);

    useEffect(() => {
        setSupplierPage(1);
    }, [activeCountry]);

    // Queries: metrics stays enabled across tabs for accurate header pendingSignOffsCount
    const metricsQuery = useProcurementMetricsQuery({
        startDate,
        endDate,
        countryCode: activeCountry,
        enabled: Boolean(activeCountry),
    });

    const ordersQuery = usePurchaseOrdersQuery({
        countryCode: activeCountry,
        siteIds: countrySiteIds,
        status: statusFilter,
        supplierId: poSupplierFilter,
        search: searchTerm,
        sort: poSort,
        page: currentPage,
        limit: ITEMS_PER_PAGE,
        enabled: activeTab === 'orders',
    });

    const suppliersQuery = useProcurementSuppliersQuery({
        countryCode: activeCountry,
        page: supplierPage,
        limit: ITEMS_PER_PAGE,
        enabled: activeTab === 'suppliers',
    });

    const rawMetrics = (metricsQuery.data || {}) as RawProcurementMetrics;
    const procurementMetrics = useMemo(() => ({
        totalSpend: Number(rawMetrics.totalSpend ?? 0),
        openPO: Number(rawMetrics.openPO ?? 0),
        pendingValue: Number(rawMetrics.pendingValue ?? 0),
        potentialRevenue: Number(rawMetrics.potentialRevenue ?? 0),
        categoryData: Array.isArray(rawMetrics.categoryData) ? rawMetrics.categoryData : [],
        trendData: Array.isArray(rawMetrics.trendData) ? rawMetrics.trendData : [],
    }), [rawMetrics]);

    const pendingSignOffsCount = Number(rawMetrics.pendingSignOffs ?? 0);
    const orders = (ordersQuery.data?.data ?? []) as PurchaseOrder[];
    const totalCount = ordersQuery.data?.count ?? 0;
    const localSuppliers = suppliersQuery.data?.data ?? [];
    const totalSuppliersCount = suppliersQuery.data?.count ?? 0;

    const loading =
        (activeTab === 'overview' && metricsQuery.isLoading) ||
        (activeTab === 'orders' && ordersQuery.isLoading) ||
        (activeTab === 'suppliers' && suppliersQuery.isLoading);

    const refreshActiveData = () => {
        queryClient.invalidateQueries({ queryKey: ['procurement_metrics'] });
        if (activeTab === 'orders') {
            queryClient.invalidateQueries({ queryKey: ['purchase_orders'] });
        } else if (activeTab === 'suppliers') {
            queryClient.invalidateQueries({ queryKey: ['procurement_suppliers'] });
        }
    };

    // Country-scoped realtime updates: invalidate only PO & metrics caches
    useEffect(() => {
        const sub = realtimeService.subscribeToPurchaseOrders((event, payload) => {
            const eventCountry = payload && typeof payload === 'object' && 'country_code' in payload
                ? String((payload as { country_code?: string }).country_code || '').toUpperCase()
                : '';
            if (eventCountry && eventCountry !== activeCountry.toUpperCase()) return;
            logger.debug('Procurement', `Live PO update received (${event})`);
            queryClient.invalidateQueries({ queryKey: ['purchase_orders'] });
            queryClient.invalidateQueries({ queryKey: ['procurement_metrics'] });
        });

        return () => {
            sub.unsubscribe();
        };
    }, [activeCountry, queryClient]);

    const handleCreatePOOpen = (product?: Product, supplierId?: string) => {
        setEditingPO(null);
        setResumingDraft(null);
        setInitialProduct(product || null);
        setInitialSupplierId(supplierId || product?.preferredSupplierId || (product as (Product & { supplier_id?: string }) | undefined)?.supplier_id || undefined);
        setIsCreatePOOpen(true);
    };

    const handleResumeDraft = (draft: StoredPODraft) => {
        setEditingPO(null);
        setInitialProduct(null);
        setInitialSupplierId(draft.data.newPOSupplier || undefined);
        setResumingDraft(draft);
        setIsCreatePOOpen(true);
    };

    const handleEditPO = (po: PurchaseOrder) => {
        setEditingPO(po);
        setResumingDraft(null);
        setInitialProduct(null);
        setInitialSupplierId(undefined);
        setIsCreatePOOpen(true);
    };

    return (
        <div className="flex flex-col min-h-screen bg-transparent text-[var(--theme-text-primary)] transition-colors duration-300">
            <div className="flex-none p-3.5 sm:p-6 md:p-8 space-y-4 sm:space-y-6 md:space-y-8 pb-24 sm:pb-32">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-6">
                <div>
                    <div className="flex items-center gap-3 sm:gap-3.5 mb-1 sm:mb-1.5">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-primary)] flex items-center justify-center shadow-sm shrink-0">
                            <Truck size={20} className="sm:w-6 sm:h-6" strokeWidth={2} />
                        </div>
                        <h1 className="text-xl sm:text-2xl md:text-3xl font-semibold text-[var(--theme-text-primary)] tracking-tight">Procurement</h1>
                    </div>
                    <p className="text-[var(--theme-text-secondary)] text-xs sm:text-sm font-normal max-w-xl">
                        Manage supply chain, purchase orders, and vendor relationships.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                    {(() => {
                        const isApproverRole = Boolean(user?.role && ['country_commercial_director', 'regional_procurement_manager', 'regional_operations_manager', 'country_managing_director', 'group_ceo'].includes(user.role));
                        if (pendingSignOffsCount === 0) return null;

                        return isApproverRole ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('orders');
                                    setStatusFilter('Draft');
                                }}
                                className="min-h-11 px-3.5 sm:px-4 flex items-center gap-2 bg-[var(--theme-status-warning-bg)] hover:opacity-90 border border-[var(--theme-status-warning-border)] rounded-full transition-colors cursor-pointer shadow-xs text-xs font-semibold text-[var(--theme-status-warning-text)] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-status-warning)] active:scale-[0.98]"
                                title={`${pendingSignOffsCount} PO draft(s) awaiting manager sign-off`}
                            >
                                <ShieldAlert size={16} className="text-[var(--theme-status-warning-text)] shrink-0" />
                                <span className="font-mono tabular-nums">{pendingSignOffsCount} Pending Sign-Off{pendingSignOffsCount > 1 ? 's' : ''}</span>
                            </button>
                        ) : (
                            <div
                                className="min-h-11 px-3.5 sm:px-4 flex items-center gap-2 bg-[var(--theme-status-info-bg)] border border-[var(--theme-status-info-border)] rounded-full text-xs font-semibold text-[var(--theme-status-info-text)] shrink-0"
                                title={`${pendingSignOffsCount} PO draft(s) in supervisory review`}
                            >
                                <Clock size={16} className="text-[var(--theme-status-info-text)] shrink-0" />
                                <span className="font-mono tabular-nums">{pendingSignOffsCount} In Review</span>
                            </div>
                        );
                    })()}

                    <Protected permission="CREATE_PO">
                        <button
                            type="button"
                            onClick={() => handleCreatePOOpen()}
                            className="min-h-11 px-4 sm:px-5 rounded-full bg-[var(--theme-btn-primary-bg)] text-[var(--theme-btn-primary-text)] font-semibold text-xs sm:text-sm hover:opacity-90 active:scale-[0.98] transition-colors flex items-center gap-2 shadow-xs shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                        >
                            <Plus size={18} strokeWidth={2.5} />
                            Create Order
                        </button>
                    </Protected>
                </div>
            </div>

            <RegionalScopeBanner
                moduleName="Procurement"
                guardrailBadge={
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)] text-xs font-semibold">
                        <span>Autonomous PO Limit: {currencySymbol} {Number(regionalAutonomousPoLimit).toLocaleString()}</span>
                    </div>
                }
            />

            <div role="group" aria-label="Procurement sections" className="ui-segmented no-scrollbar w-full sm:w-fit touch-manipulation">
                {([
                    'overview', 'orders', 'suppliers',
                    ...(storePulseRole ? ['market_pulse'] as const : []),
                    ...(competitiveSourcingRole ? ['competitive_sourcing'] as const : []),
                    'vendor_relations', ...(!isRegionalStaff ? ['customs_import'] as const : []), 'inbound_qc'
                ] as const).map(tab => {
                    const isActive = activeTab === tab;
                    return (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => setActiveTab(tab)}
                            aria-pressed={isActive}
                            className="ui-segment cursor-pointer touch-manipulation"
                        >
                            {tab === 'vendor_relations' ? 'Vendor Relations' :
                             tab === 'market_pulse' ? 'Weekly Market Pulse' :
                             tab === 'competitive_sourcing' ? 'Competitive Sourcing' :
                             tab === 'customs_import' ? 'Customs & Port' :
                             tab === 'inbound_qc' ? 'Inbound QC Dock' :
                             tab.charAt(0).toUpperCase() + tab.slice(1)}
                        </button>
                    );
                })}
            </div>

            <div className="min-h-[600px]">
                {loading && <div className="flex justify-center p-12"><RefreshCw className="animate-spin text-[var(--theme-accent)]" /></div>}

                {!loading && activeTab === 'overview' && (
                    <ProcurementDashboard
                        metrics={procurementMetrics}
                        dateRange={dateRange}
                        setDateRange={setDateRange}
                        suppliers={allSuppliers}
                        currencySymbol={currencySymbol}
                    />
                )}

                {!loading && activeTab === 'orders' && (
                    <PurchaseOrdersList
                        orders={orders}
                        loading={ordersQuery.isFetching}
                        totalCount={totalCount}
                        currentPage={currentPage}
                        onPageChange={setCurrentPage}
                        searchTerm={searchTerm}
                        onSearchChange={setSearchTerm}
                        supplierFilter={poSupplierFilter}
                        onSupplierFilterChange={setPoSupplierFilter}
                        statusFilter={statusFilter}
                        onStatusFilterChange={setStatusFilter}
                        sort={poSort}
                        onSortChange={setPoSort}
                        suppliers={allSuppliers}
                        sites={sites}
                        currencySymbol={currencySymbol}
                        pausedDrafts={pausedDrafts}
                        onResumeDraft={handleResumeDraft}
                        onDeleteDraft={handleDeletePausedDraft}
                        onEdit={handleEditPO}
                        onRefresh={refreshActiveData}
                    />
                )}

                {!loading && activeTab === 'suppliers' && (
                    <SupplierManagement
                        suppliers={localSuppliers}
                        totalCount={totalSuppliersCount}
                        currentPage={supplierPage}
                        onPageChange={setSupplierPage}
                        onAddSupplier={async supplier => {
                            await createSupplier.mutateAsync(supplier);
                            queryClient.invalidateQueries({ queryKey: ['procurement_suppliers'] });
                        }}
                        onVerifySupplier={async supplier => {
                            if (!user?.id) throw new Error('Employee identity is required');
                            await verifySupplier.mutateAsync({ id: supplier.id });
                            queryClient.invalidateQueries({ queryKey: ['procurement_suppliers'] });
                        }}
                        onVerifySupplierSettlement={async (supplier, details) => {
                            await verifySupplierSettlement.mutateAsync({ id: supplier.id, ...details });
                            queryClient.invalidateQueries({ queryKey: ['procurement_suppliers'] });
                        }}
                        canVerify={Boolean(user?.role && ['group_ceo', 'country_managing_director', 'country_commercial_director', 'regional_procurement_manager'].includes(user.role))}
                        canVerifySettlement={Boolean(user?.role && ['group_ceo', 'group_cfo', 'cfo', 'country_managing_director', 'country_finance_director', 'country_compliance_manager', 'regional_finance_manager', 'regional_compliance_manager'].includes(user.role))}
                        viewerEmployeeId={user?.id}
                        onOpenCreatePO={handleCreatePOOpen}
                    />
                )}

                {!loading && activeTab === 'market_pulse' && <WeeklyMarketPulseTab />}

                {!loading && activeTab === 'competitive_sourcing' && <CompetitiveSourcingTab countryCode={activeCountry} />}

                {!loading && activeTab === 'vendor_relations' && (
                    <VendorRelationsTab
                        countryCode={activeCountry}
                        suppliers={allSuppliers}
                    />
                )}

                {!loading && activeTab === 'customs_import' && (
                    <CustomsImportTab
                        countryCode={activeCountry}
                    />
                )}

                {!loading && activeTab === 'inbound_qc' && (
                    <InboundQCTab
                        countryCode={activeCountry}
                    />
                )}
            </div>

            <CreatePOModal
                isOpen={isCreatePOOpen}
                onClose={() => {
                    setIsCreatePOOpen(false);
                    setInitialProduct(null);
                    setResumingDraft(null);
                }}
                editingPO={editingPO}
                initialSupplierId={initialSupplierId}
                initialProduct={initialProduct}
                resumingDraft={resumingDraft}
                onSuccess={() => {
                    refreshActiveData();
                    setIsCreatePOOpen(false);
                    setInitialProduct(null);
                    setResumingDraft(null);
                }}
            />
            </div>
        </div>
    );
}
