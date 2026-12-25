import { useInventoryStockQuery } from '../hooks/useInventoryStockQuery';
import { useInventoryMetrics, useInventoryRequests } from '../hooks/useInventoryPageData';
import { useApprovalDestination } from '../hooks/useApprovalDestination';
import { isStockReview } from '../utils/inventoryReviewRouting';
import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Plus, Printer, Layout, ClipboardList, Map, TrendingUp, Barcode, Clock, Shield, Minus, AlertTriangle
} from 'lucide-react';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { useFulfillmentData } from '../components/fulfillment/FulfillmentDataProvider';
import { Protected, ProtectedButton } from '../components/Protected';
import Button from '../components/shared/Button';
import { native } from '../utils/native';
import { Product, PendingInventoryChange, BarcodeApproval, ServerMetrics } from '../types';
import { useSaveProductMutation } from '../hooks/useSaveProductMutation';
import { useDeleteProductMutation } from '../hooks/useDeleteProductMutation';
import { useAdjustStockMutation } from '../hooks/useAdjustStockMutation';
import { useApproveBarcodeMutation, useRejectBarcodeMutation } from '../hooks/useBarcodeApprovalMutations';
import { useApproveInventoryRequestMutation, useRejectInventoryRequestMutation } from '../hooks/useInventoryRequestMutations';

// --- SUB-COMPONENTS ---
import { InventoryHeader, InventoryTab } from '../components/inventory/InventoryHeader';
import { InventoryOverview } from '../components/inventory/InventoryOverview';
import { InventoryStockList } from '../components/inventory/InventoryStockList';
import type { AdvancedFilterState } from '../components/inventory/components/InventoryAdvancedFilters';
import { InventoryZones } from '../components/inventory/InventoryZones';
import { InventoryMovements } from '../components/inventory/InventoryMovements';
import { InventoryBarcodeAudit } from '../components/inventory/InventoryBarcodeAudit';
import { InventoryPending } from '../components/inventory/InventoryPending';

// --- MODALS ---
import { InventoryProductModal } from '../components/inventory/modals/InventoryProductModal';
import LabelPrintModal from '../components/LabelPrintModal';
import { AdjustStockModal } from '../components/inventory/modals/AdjustStockModal';
import { DeleteProductConfirmModal } from '../components/inventory/modals/DeleteProductConfirmModal';
import { filterBySite, isMultiSiteRole } from '../utils/locationAccess';
import { useInventoryOverviewData } from '../hooks/useInventoryOverviewData';
import { isAdminSite } from '../utils/countryAdmin';
import { getCountryProfile, Country } from '../utils/localization';
import { inventory } from '../utils/translations/inventory';
import { registerTranslationNamespace } from '../utils/translations/registry';

registerTranslationNamespace('inventory', inventory as Record<string, unknown>);
import { logger } from '../utils/logger';
import Modal, { WorkspaceModalDesignProvider } from '../components/Modal';
import '../styles/workspace-modals.css';

type Tab = 'overview' | 'stock' | 'zones' | 'movements' | 'pending' | 'barcode_audit';

export default function Inventory() {
    const { user, theme } = useStore();
    const { products, allProducts, sites, employees, activeSite, effectiveCountry, settings, addNotification, refreshData, activeRegionCode } = useData();
    const { createPutawayJob, barcodeApprovals } = useFulfillmentData();

    // --- MUTATIONS ---
    const deleteMutation = useDeleteProductMutation();
    const adjustStockMutation = useAdjustStockMutation();
    const rejectBarcodeMutation = useRejectBarcodeMutation();
    const approveRequestMutation = useApproveInventoryRequestMutation(createPutawayJob);
    const rejectRequestMutation = useRejectInventoryRequestMutation();
    const saveProductMutation = useSaveProductMutation();

    // --- TAB STATE ---
    const isNativeApp = native.isNative();
    const [activeTab, setActiveTab] = useState<Tab>(isNativeApp ? 'stock' : 'overview');
    useApprovalDestination(params => { if (params.get('tab')==='pending') setActiveTab('pending'); });

    // Notification states
    const [hasViewedBarcodeAudit, setHasViewedBarcodeAudit] = useState(false);

    useEffect(() => {
        if (activeTab === 'barcode_audit') {
            setHasViewedBarcodeAudit(true);
        }
    }, [activeTab]);

    // --- READ-ONLY & PERMISSIONS ---
    const canApprove = ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'regional_procurement_manager', 'country_operations_director', 'country_commercial_director'].includes(user?.role || '');
    const isReadOnly = useMemo(() => {
        if (!activeSite) return true; // HQ View is Read-Only
        const type = activeSite.type;
        return !(type === 'Warehouse' || type === 'Distribution Center');
    }, [activeSite]);

    // Active country & dynamic currency isolation
    const activeCountry = (effectiveCountry || (settings?.country as Country) || 'ET') as Country;
    const countryProfile = useMemo(() => getCountryProfile(activeCountry), [activeCountry]);
    const currencySymbol = countryProfile.currencySymbol || 'ETB';

    // Scoped barcode approvals for active national market and site
    const scopedBarcodeApprovals = useMemo(() => {
        if (!barcodeApprovals || !Array.isArray(barcodeApprovals)) return [];
        const isCountryAdmin = isAdminSite(activeSite);
        const countrySiteIds = new Set(sites.filter(s => (s.country || 'ET') === activeCountry).map(s => s.id));
        return barcodeApprovals.filter(b => {
            const bMeta = b as BarcodeApproval & { country_code?: string; country?: string };
            const bCountry = bMeta.country_code || bMeta.country;
            if (bCountry && bCountry !== activeCountry) return false;
            if (b.siteId) {
                if (!countrySiteIds.has(b.siteId)) return false;
                if (!isCountryAdmin && activeSite?.id && b.siteId !== activeSite.id) return false;
            }
            return true;
        });
    }, [barcodeApprovals, activeCountry, activeSite, sites]);

    // --- PENDING & HISTORY REQUESTS (React Query) ---
    const isHqOrApprover = isAdminSite(activeSite) || canApprove;
    const requestSiteId = isHqOrApprover ? undefined : activeSite?.id;
    const requestRegion = activeRegionCode || user?.regionCode;
    const requestsQuery = useInventoryRequests(requestSiteId, activeCountry, requestRegion, true);
    const allRequests = requestsQuery.data || [];
    const pendingChanges = useMemo(() => allRequests.filter(r => r.status === 'pending' && (r.changeType === 'edit' || isStockReview(r))), [allRequests]);
    const historyChanges = useMemo(() => allRequests.filter(r => (r.status === 'approved' || r.status === 'rejected') && (r.changeType === 'edit' || isStockReview(r))), [allRequests]);
    const loadPendingRequests = () => { void requestsQuery.refetch(); };
    useEffect(() => {
        if (requestsQuery.isError) {
            logger.error('Inventory', 'Failed to load pending requests', requestsQuery.error);
        }
    }, [requestsQuery.isError, requestsQuery.error]);

    const pendingCount = pendingChanges.length;


    // --- STOCK LIST STATE ---
    const [currentProductPage, setCurrentProductPage] = useState(1);
    const PRODUCTS_PER_PAGE = 20;

    const [searchTerm, setSearchTerm] = useState('');
    const [filters, setFilters] = useState<AdvancedFilterState>({
        category: 'All',
        status: 'All',
        abc: 'All',
        priceRange: 'All',
        siteId: 'All',
        brand: '',
        minPrice: '',
        maxPrice: '',
        minStock: '',
        maxStock: '',
        stockHealth: 'All',
        locationStatus: 'All',
        approvalStatus: 'All',
        hasBarcode: 'All'
    });
    const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>({ key: 'createdAt', direction: 'desc' });
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    const stockQuery = useInventoryStockQuery(activeSite?.id || (filters.siteId !== 'All' ? filters.siteId : undefined), activeCountry, user?.id,
        currentProductPage, PRODUCTS_PER_PAGE, { ...filters, search: searchTerm }, sortConfig, activeTab === 'stock');
    const localProducts = stockQuery.data?.data || [];
    const totalProductCount = stockQuery.data?.count || 0;
    const productsLoading = stockQuery.isFetching;
    const fetchProducts = stockQuery.refetch;
    useEffect(() => { if (stockQuery.isError) addNotification('alert', 'Failed to load products'); }, [stockQuery.isError, addNotification]);
    useEffect(() => { setCurrentProductPage(1); }, [activeSite?.id, filters, searchTerm]); // Reset page on filter change

    const handleSort = (key: string, direction?: 'asc' | 'desc') => {
        if (direction) {
            setSortConfig({ key, direction });
            return;
        }
        setSortConfig(current => {
            if (current && current.key === key) return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
            return { key, direction: 'asc' };
        });
    };

    // --- OVERVIEW DATA FETCH (React Query, no over-fetching on pagination) ---
    const metricSiteId = activeSite?.id || (filters.siteId !== 'All' ? filters.siteId : undefined);
    const metricsQuery = useInventoryMetrics(metricSiteId, activeCountry, activeTab === 'overview');
    const serverMetrics = metricsQuery.data ?? null;
    useEffect(() => {
        if (metricsQuery.isError) {
            logger.error('Inventory', 'Failed inventory metrics', metricsQuery.error);
        }
    }, [metricsQuery.isError, metricsQuery.error]);

    const activeSiteProducts = useMemo(() => {
        if (!activeSite?.id) return allProducts;
        return allProducts.filter(p => p.siteId === activeSite.id || p.site_id === activeSite.id);
    }, [allProducts, activeSite?.id]);

    const totalInventoryValueCost = serverMetrics?.total_value_cost ?? activeSiteProducts.reduce((sum, p) => sum + ((p.stock || 0) * (p.costPrice || 0)), 0);
    const totalInventoryValueRetail = serverMetrics?.total_value_retail ?? activeSiteProducts.reduce((sum, p) => sum + ((p.stock || 0) * ((p.isOnSale && p.salePrice && p.salePrice > 0) ? p.salePrice : (p.price || 0))), 0);

    const { stockTurnoverRate, deadStockValue, lowStockCount, categoryData, abcData } = useInventoryOverviewData({
        serverMetrics,
        filteredProducts: activeSiteProducts,
        totalInventoryValueCost,
        totalInventoryValueRetail
    });


    // --- MODAL STATE ---
    const [isProductModalOpen, setIsProductModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [productToDelete, setProductToDelete] = useState<string | null>(null);
    const [deleteInput, setDeleteInput] = useState('');

    // Adjust Modal
    const [adjustQty, setAdjustQty] = useState<string>('');
    const [adjustReason, setAdjustReason] = useState<string>('Stock Correction');
    const [adjustType, setAdjustType] = useState<'IN' | 'OUT'>('IN');

    // Print Modal
    const [isPrintHubOpen, setIsPrintHubOpen] = useState(false);
    const [labelsToPrint, setLabelsToPrint] = useState<Array<{ product: Product; quantity: number }>>([]);
    const [barcodeRecordToDelete, setBarcodeRecordToDelete] = useState<BarcodeApproval | null>(null);

    // --- HANDLERS ---
    const handleOpenAddProduct = () => { setEditingProduct(null); setIsProductModalOpen(true); };
    const handleOpenEditProduct = (product: Product) => { setEditingProduct(product); setIsProductModalOpen(true); };
    const handleDeleteProduct = (id: string) => { setProductToDelete(id); setDeleteInput(''); setIsDeleteModalOpen(true); };
    const confirmDeleteProduct = async () => {
        if (!productToDelete) return;
        try {
            // Find the product details for the deletion request
            const product = localProducts.find(p => p.id === productToDelete) || allProducts.find(p => p.id === productToDelete);

            await deleteMutation.mutateAsync({
                productId: productToDelete,
                productName: product?.name || 'Unknown Product',
                productSku: product?.sku || 'UNKNOWN',
                siteId: activeSite?.id || '',
                canApprove: canApprove
            });
            setIsDeleteModalOpen(false); setProductToDelete(null); fetchProducts(); refreshData(['products', 'movements']);
        } catch (err) {
            logger.error('Inventory', 'Failed to delete product', err);
        }
    };

    const handleOpenAdjust = (product: Product) => {
        setEditingProduct(product); setAdjustQty(''); setAdjustReason('Stock Correction'); setAdjustType('IN'); setIsAdjustModalOpen(true);
    };
    const handleAdjustStock = async () => {
        if (!editingProduct || !adjustQty) return;
        const qty = parseFloat(adjustQty);
        if (isNaN(qty) || qty <= 0) { addNotification('alert', 'Invalid quantity'); return; }
        try {
            await adjustStockMutation.mutateAsync({
                productId: editingProduct.id,
                quantity: qty,
                type: adjustType,
                reason: adjustReason,
                productName: editingProduct.name,
                productSku: editingProduct.sku,
                siteId: editingProduct.siteId || activeSite?.id || '',
                canApprove: canApprove
            });
            setIsAdjustModalOpen(false); setEditingProduct(null); fetchProducts(); refreshData(['products', 'movements']);
        } catch (err) {
            logger.error('Inventory', 'Failed to adjust stock', err);
        }
    };

    const handleBulkAction = (action: string) => {
        if (action === 'Print Labels' && selectedIds.size > 0) {
            const selected = localProducts.filter(p => selectedIds.has(p.id));
            const labels = selected.map(p => ({ product: p, quantity: 1 }));
            setLabelsToPrint(labels);
            setIsPrintHubOpen(true);
        } else {
            addNotification('info', `Bulk action ${action} not implemented yet`);
        }
    };

    // Pending Handlers
    const handleApproveChange = async (change: PendingInventoryChange) => {
        try { await approveRequestMutation.mutateAsync(change); loadPendingRequests(); refreshData(['products', 'movements']); } catch (err) {
            logger.error('Inventory', 'Failed to approve inventory request', err);
        }
    };
    const handleRejectChange = async (change: PendingInventoryChange, reason: string) => {
        try { await rejectRequestMutation.mutateAsync({ change, reason }); loadPendingRequests(); refreshData(['products', 'movements']); } catch (err) {
            logger.error('Inventory', 'Failed to reject inventory request', err);
        }
    };

    const handleDeleteAuditRecord = (record: BarcodeApproval) => {
        setBarcodeRecordToDelete(record);
    };

    const confirmDeleteBarcodeRecord = () => {
        if (!barcodeRecordToDelete) return;
        rejectBarcodeMutation.mutate({
            id: barcodeRecordToDelete.id,
            userId: user?.id || 'system',
            reason: 'Manual deletion from audit'
        });
        setBarcodeRecordToDelete(null);
    };

    return (
      <WorkspaceModalDesignProvider value={true}>
        <div className="flex flex-col min-h-screen bg-transparent text-[var(--theme-text-primary)] transition-colors duration-300">
            {/* --- HEADER --- */}
            <InventoryHeader
                isReadOnly={isReadOnly}
                canCreateProduct={canApprove}
                handleOpenAddProduct={handleOpenAddProduct}
                setIsPrintHubOpen={setIsPrintHubOpen}
                setLabelsToPrint={setLabelsToPrint}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                hasViewedBarcodeAudit={hasViewedBarcodeAudit}
                barcodeApprovalsCount={scopedBarcodeApprovals.length}
                pendingCount={pendingCount}
            />

            {/* --- CONTENT --- */}
            <div className="flex-1 px-3.5 sm:px-6 md:px-8 pb-24 sm:pb-32 flex flex-col">
                {activeTab === 'overview' && (
                    <InventoryOverview
                        serverMetrics={serverMetrics as ServerMetrics | null}
                        categoryData={categoryData}
                        abcData={abcData}
                        totalInventoryValueCost={totalInventoryValueCost}
                        totalInventoryValueRetail={totalInventoryValueRetail}
                        filteredProducts={activeSiteProducts}
                        stockTurnoverRate={stockTurnoverRate}
                        deadStockValue={deadStockValue}
                        lowStockCount={lowStockCount}
                        currencySymbol={currencySymbol}
                    />
                )}
                {activeTab === 'stock' && (
                    <InventoryStockList
                        products={localProducts} totalCount={totalProductCount} currentPage={currentProductPage}
                        setCurrentPage={setCurrentProductPage} isLoading={productsLoading} filters={filters}
                        setFilters={setFilters} sortConfig={sortConfig} handleSort={handleSort}
                        searchTerm={searchTerm} setSearchTerm={setSearchTerm} selectedIds={selectedIds}
                        setSelectedIds={setSelectedIds} handleBulkAction={handleBulkAction}
                        handleOpenEditProduct={handleOpenEditProduct} handleDeleteProduct={handleDeleteProduct}
                        handleOpenAdjust={handleOpenAdjust} sites={sites} activeSite={activeSite || null}
                        isReadOnly={isReadOnly} allProducts={allProducts} user={user} itemsPerPage={PRODUCTS_PER_PAGE}
                        currencySymbol={currencySymbol}
                    />
                )}
                {activeTab === 'zones' && <InventoryZones />}
                {activeTab === 'movements' && (
                    <InventoryMovements sites={sites} activeSite={activeSite || null} isReadOnly={isReadOnly} addNotification={addNotification} />
                )}
                {activeTab === 'barcode_audit' && (
                    <InventoryBarcodeAudit
                        barcodeApprovals={scopedBarcodeApprovals} sites={sites} employees={employees}
                        isReadOnly={isReadOnly} user={user} handleDeleteAuditRecord={handleDeleteAuditRecord}
                    />
                )}
                {activeTab === 'pending' && (
                    <InventoryPending
                        pendingChanges={pendingChanges} historyChanges={historyChanges}
                        allProducts={allProducts} canApprove={canApprove} userRole={user?.role} currencySymbol={currencySymbol}
                        isSubmitting={approveRequestMutation.isPending || rejectRequestMutation.isPending}
                        onApproveChange={handleApproveChange}
                        onRejectChange={handleRejectChange}
                    />
                )}
            </div>

            {/* --- MODALS --- */}
            <InventoryProductModal
                isOpen={isProductModalOpen}
                onClose={() => setIsProductModalOpen(false)}
                editingProduct={editingProduct}
                activeSite={activeSite}
                user={user}
                canApprove={canApprove}
                isReadOnly={isReadOnly}
                isSubmitting={saveProductMutation.isPending}
                currencySymbol={currencySymbol}
                onSave={async (data) => {
                    try {
                        const isNew = !editingProduct;
                        await saveProductMutation.mutateAsync({
                            product: {
                                ...(editingProduct || {}),
                                ...data,
                                siteId: editingProduct?.siteId || editingProduct?.site_id || activeSite?.id || ''
                            },
                            isNew,
                            activeSite: activeSite || null,
                            user,
                            canApprove: canApprove,
                            stockToAdjust: data.stock || 0
                        });
                        if (!isNew || !canApprove) {
                            addNotification('info', `Request submitted${!isNew ? " for three regional approvals" : " for approval"}: ${data.name}`);
                        } else {
                            addNotification('success', editingProduct ? 'Product updated' : 'Product created');
                        }
                        setIsProductModalOpen(false);
                        fetchProducts();
                        refreshData(['products', 'movements']);
                    } catch (error: unknown) {
                        const message = error instanceof Error ? error.message : 'Failed to save product';
                        logger.error('Inventory', 'Failed to save product:', error);
                        addNotification('alert', message);
                    }
                }}
            />

            <AdjustStockModal
                isOpen={isAdjustModalOpen}
                onClose={() => { setIsAdjustModalOpen(false); setEditingProduct(null); }}
                product={editingProduct}
                adjustType={adjustType}
                setAdjustType={setAdjustType}
                adjustQty={adjustQty}
                setAdjustQty={setAdjustQty}
                adjustReason={adjustReason}
                setAdjustReason={setAdjustReason}
                onConfirm={handleAdjustStock}
                isSubmitting={adjustStockMutation.isPending}
                canApprove={canApprove}
            />

            <DeleteProductConfirmModal
                isOpen={isDeleteModalOpen}
                onClose={() => { setIsDeleteModalOpen(false); setProductToDelete(null); }}
                deleteInput={deleteInput}
                setDeleteInput={setDeleteInput}
                onConfirm={confirmDeleteProduct}
                isSubmitting={deleteMutation.isPending}
            />

            <LabelPrintModal isOpen={isPrintHubOpen} onClose={() => setIsPrintHubOpen(false)} labels={labelsToPrint} onPrint={() => { setIsPrintHubOpen(false); setSelectedIds(new Set()); }} />

            <Modal
                isOpen={Boolean(barcodeRecordToDelete)}
                onClose={() => setBarcodeRecordToDelete(null)}
                title="Remove barcode mapping"
                size="sm"
            >
                <div className="space-y-4">
                    <p className="text-sm text-[var(--theme-text-secondary)]">
                        Remove barcode mapping <span className="font-mono font-semibold text-[var(--theme-text-primary)]">{barcodeRecordToDelete?.barcode}</span> from the audit record?
                    </p>
                    <div className="flex justify-end gap-2">
                        <Button variant="secondary" onClick={() => setBarcodeRecordToDelete(null)}>Cancel</Button>
                        <Button variant="danger" onClick={confirmDeleteBarcodeRecord}>Remove</Button>
                    </div>
                </div>
            </Modal>
        </div>
      </WorkspaceModalDesignProvider>
    );
}
