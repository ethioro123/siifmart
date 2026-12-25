import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Building, Store, AlertTriangle, CheckCircle2, XCircle, ArrowRight,
    Package, Truck
} from 'lucide-react';
import Modal from '../Modal';
import type { Product, Site } from '../../types';
import { useNetworkProductDistribution } from '../../hooks/useNetworkInventory';

interface NetworkSiteNode {
    site: Site;
    stock: number;
    minStock: number;
    location: string;
    isStocked: boolean;
    isLow: boolean;
    isOut: boolean;
}

interface ProductNetworkStockModalProps {
    isOpen: boolean;
    onClose: () => void;
    product: Product | null;
    allProducts: Product[];
    sites: Site[];
    activeCountry?: string;
    onInitiateTransfer?: (sourceSiteId: string, targetSiteId: string, sku: string) => void;
}

export const ProductNetworkStockModal: React.FC<ProductNetworkStockModalProps> = ({
    isOpen,
    onClose,
    product,
    allProducts,
    sites,
    activeCountry = ''
}) => {
    const navigate = useNavigate();

    const operationalSites = useMemo(() => {
        const targetCountry = activeCountry.trim().toUpperCase();
        return sites.filter(s => {
            if (targetCountry && s.country && s.country.toUpperCase() !== targetCountry) return false;
            const isAdmin = s.type === 'Administration' || s.type === 'Administrative' ||
                s.name?.toLowerCase().includes('admin') || s.name?.toLowerCase().includes('headquarters');
            return !isAdmin;
        });
    }, [sites, activeCountry]);

    const operationalSiteIds = useMemo(
        () => operationalSites.map(s => s.id),
        [operationalSites]
    );

    const distributionQuery = useNetworkProductDistribution(
        product,
        operationalSiteIds,
        activeCountry,
        isOpen
    );

    const fetchedInstances = distributionQuery.data;
    const targetSku = (product?.sku || '').trim().toUpperCase();
    const targetName = (product?.name || '').trim().toLowerCase();

    // Find and aggregate all instances (including multi-bin lots) across operational sites
    const distribution = useMemo(() => {
        if (!product) {
            return {
                warehouseNodes: [] as NetworkSiteNode[],
                storeNodes: [] as NetworkSiteNode[],
                totalNetworkUnits: 0,
                lowStoreCount: 0,
                lowWarehouseCount: 0,
                bestSourceWarehouse: null as NetworkSiteNode | null,
            };
        }

        const pool = fetchedInstances && fetchedInstances.length > 0 ? fetchedInstances : (allProducts || []);
        const operationalSiteIdSet = new Set(operationalSiteIds);
        const matchingInstances = pool.filter(p => {
            if (p.status === 'archived') return false;
            const pSiteId = p.siteId || p.site_id || '';
            if (operationalSiteIdSet.size > 0 && !operationalSiteIdSet.has(pSiteId)) return false;
            const pSku = (p.sku || '').trim().toUpperCase();
            if (targetSku && targetSku !== 'N/A' && targetSku === pSku) return true;
            return (p.name || '').trim().toLowerCase() === targetName;
        });

        const warehouseNodes: NetworkSiteNode[] = [];
        const storeNodes: NetworkSiteNode[] = [];

        operationalSites.forEach(site => {
            const siteInstances = matchingInstances.filter(p => (p.siteId || p.site_id) === site.id);
            const stock = siteInstances.reduce((sum, inst) => sum + Math.max(0, Number(inst.stock) || 0), 0);
            const positiveMins = siteInstances
                .map(inst => Number(inst.minStock) || 0)
                .filter(v => v > 0);
            const minStock = positiveMins.length > 0 ? Math.max(...positiveMins) : 10;
            const locations = Array.from(
                new Set(siteInstances.map(inst => (inst.location || '').trim()).filter(Boolean))
            );

            const nodeData: NetworkSiteNode = {
                site,
                stock,
                minStock,
                location: locations.length > 0 ? locations.join(', ') : 'Unassigned',
                isStocked: siteInstances.length > 0,
                isLow: stock > 0 && stock <= minStock,
                isOut: stock <= 0,
            };

            if (site.type === 'Warehouse' || site.type === 'Distribution Center') {
                warehouseNodes.push(nodeData);
            } else {
                storeNodes.push(nodeData);
            }
        });

        const totalNetworkUnits = matchingInstances.reduce((sum, p) => sum + Math.max(0, Number(p.stock) || 0), 0);
        const lowStoreCount = storeNodes.filter(n => n.isLow || n.isOut).length;
        const lowWarehouseCount = warehouseNodes.filter(n => n.isLow || n.isOut).length;

        // Find best source warehouse for transfer (highest stock)
        const bestSourceWarehouse = [...warehouseNodes].sort((a, b) => b.stock - a.stock)[0];

        return {
            warehouseNodes,
            storeNodes,
            totalNetworkUnits,
            lowStoreCount,
            lowWarehouseCount,
            bestSourceWarehouse: bestSourceWarehouse && bestSourceWarehouse.stock > 20 ? bestSourceWarehouse : null,
        };
    }, [product, fetchedInstances, allProducts, operationalSites, operationalSiteIds, targetSku, targetName]);

    if (!product) return null;

    const getStatusBadge = (stock: number, minStock: number) => {
        if (stock <= 0) {
            return (
                <span className="flex items-center gap-1 text-[10px] font-semibold font-mono text-[var(--theme-status-danger-text)] bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] px-2 py-0.5 rounded-lg">
                    <XCircle size={11} /> 0 Units (Out of Stock)
                </span>
            );
        }
        if (stock <= minStock) {
            return (
                <span className="flex items-center gap-1 text-[10px] font-semibold font-mono text-[var(--theme-status-warning-text)] bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] px-2 py-0.5 rounded-lg">
                    <AlertTriangle size={11} /> {stock} Units (Low Stock ≤ {minStock})
                </span>
            );
        }
        return (
            <span className="flex items-center gap-1 text-[10px] font-semibold font-mono text-[var(--theme-status-success-text)] bg-[var(--theme-status-success-bg)] border border-[var(--theme-status-success-border)] px-2 py-0.5 rounded-lg">
                <CheckCircle2 size={11} /> {stock} Units (Healthy)
            </span>
        );
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Multi-Site Stock Health Breakdown"
            size="2xl"
        >
            <div className="space-y-6">
                {/* Product Summary Header Banner */}
                <div className="bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                        {product.image ? (
                            <img
                                src={product.image}
                                alt={product.name}
                                className="w-14 h-14 rounded-xl object-cover border border-[var(--theme-border)] shrink-0"
                            />
                        ) : (
                            <div className="w-14 h-14 rounded-xl bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] border border-[var(--theme-border)] flex items-center justify-center shrink-0">
                                <Package size={24} />
                            </div>
                        )}
                        <div>
                            <h3 className="text-sm font-bold text-[var(--theme-text-primary)]">{product.name}</h3>
                            <p className="text-[11px] text-[var(--theme-text-secondary)] font-mono mt-0.5">
                                SKU: {product.sku || 'N/A'} • {product.category || 'General'}
                            </p>
                        </div>
                    </div>
                    <div className="text-left sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-[var(--theme-border)]">
                        <span className="text-[10px] text-[var(--theme-text-secondary)] font-semibold uppercase tracking-wider">Total On-Hand</span>
                        <p className="text-2xl font-bold font-mono text-[var(--theme-text-primary)] tabular-nums">
                            {distribution.totalNetworkUnits} <span className="text-xs font-semibold text-[var(--theme-text-secondary)]">units</span>
                        </p>
                    </div>
                </div>

                {distributionQuery.isFetching && (
                    <p role="status" className="text-xs text-[var(--theme-text-secondary)]">
                        Refreshing multi-site stock levels…
                    </p>
                )}
                {distributionQuery.isError && (
                    <p role="alert" className="rounded-xl border border-[var(--theme-status-danger-border)] bg-[var(--theme-status-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--theme-status-danger-text)]">
                        Could not refresh live multi-site stock from the server. Showing cached data.
                    </p>
                )}

                {/* Smart Transfer Recommendation Alert (if warehouses have surplus and stores are low) */}
                {distribution.bestSourceWarehouse && distribution.lowStoreCount > 0 && (
                    <div className="bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                            <Truck size={18} className="text-[var(--theme-status-warning-text)] shrink-0 mt-0.5" />
                            <div>
                                <h5 className="text-xs font-bold text-[var(--theme-status-warning-text)]">
                                    Rebalance Opportunity Detected
                                </h5>
                                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
                                    {distribution.lowStoreCount} store(s) are low on stock. <strong className="text-[var(--theme-text-primary)]">{distribution.bestSourceWarehouse.site.name}</strong> currently holds a surplus of {distribution.bestSourceWarehouse.stock} units available for inter-site transfer.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                navigate(`/wms-ops?tab=TRANSFER&source=${distribution.bestSourceWarehouse?.site.id}&sku=${encodeURIComponent(product.sku || product.name)}`);
                            }}
                            className="shrink-0 min-h-11 px-3.5 py-2 bg-[var(--theme-btn-primary-bg)] text-[var(--theme-btn-primary-text)] hover:opacity-90 rounded-xl text-xs font-semibold transition-opacity flex items-center justify-center gap-1.5 shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                        >
                            <span>Initiate Transfer</span>
                            <ArrowRight size={13} />
                        </button>
                    </div>
                )}

                {/* Split Breakdown: Warehouses vs Stores */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Warehouses Column */}
                    <div className="ui-card p-4 space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--theme-border)]">
                            <h4 className="text-xs font-bold text-[var(--theme-text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                                <Building size={14} className="text-[var(--theme-accent)]" />
                                Warehouses & Hubs
                            </h4>
                            <span className="text-[10px] font-mono font-semibold text-[var(--theme-text-secondary)]">
                                {distribution.warehouseNodes.length} Locations
                            </span>
                        </div>

                        <div className="space-y-2 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                            {distribution.warehouseNodes.map((node, i) => (
                                <div
                                    key={i}
                                    className={`p-3 rounded-xl border transition-all ${
                                        node.isOut
                                            ? 'bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)]'
                                            : node.isLow
                                                ? 'bg-[var(--theme-status-warning-bg)] border-[var(--theme-status-warning-border)]'
                                                : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)]'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="text-xs font-bold text-[var(--theme-text-primary)]">{node.site.name}</p>
                                            <p className="text-[10px] text-[var(--theme-text-secondary)] font-mono mt-0.5">Bin: {node.location}</p>
                                        </div>
                                        {getStatusBadge(node.stock, node.minStock)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Retail Stores Column */}
                    <div className="ui-card p-4 space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--theme-border)]">
                            <h4 className="text-xs font-bold text-[var(--theme-text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                                <Store size={14} className="text-[var(--theme-accent)]" />
                                Retail Stores
                            </h4>
                            <span className="text-[10px] font-mono font-semibold text-[var(--theme-text-secondary)]">
                                {distribution.storeNodes.length} Locations
                            </span>
                        </div>

                        <div className="space-y-2 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                            {distribution.storeNodes.map((node, i) => (
                                <div
                                    key={i}
                                    className={`p-3 rounded-xl border transition-all ${
                                        node.isOut
                                            ? 'bg-[var(--theme-status-danger-bg)] border-[var(--theme-status-danger-border)]'
                                            : node.isLow
                                                ? 'bg-[var(--theme-status-warning-bg)] border-[var(--theme-status-warning-border)]'
                                                : 'bg-[var(--theme-bg-subtle)] border-[var(--theme-border)]'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="text-xs font-bold text-[var(--theme-text-primary)]">{node.site.name}</p>
                                            <p className="text-[10px] text-[var(--theme-text-secondary)] font-mono mt-0.5">Shelf: {node.location}</p>
                                        </div>
                                        {getStatusBadge(node.stock, node.minStock)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </Modal>
    );
};
export default ProductNetworkStockModal;
