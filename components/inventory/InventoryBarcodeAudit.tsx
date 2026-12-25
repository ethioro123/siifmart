import React, { useState, useMemo } from 'react';
import {
    Barcode, Search, Filter, ArrowUpDown, ChevronDown, X, User, Clock, ChevronRight, Trash2, MapPin, ZoomIn, ChevronLeft
} from 'lucide-react';
import { formatDateTime } from '../../utils/formatting';
import type { Site, Employee, BarcodeApproval, User as AppUser } from '../../types';

type BarcodeAuditRecord = BarcodeApproval & {
    productName?: string;
    product_name?: string;
    productSku?: string;
    product_sku?: string;
    sku?: string;
    siteName?: string;
    site_name?: string;
    image?: string;
    user_name?: string;
    userName?: string;
    recordedBy?: string;
    timestamp?: string;
    new_barcode?: string;
    target_barcode?: string;
};
import { useData } from '../../contexts/DataContext';
import { isAdminSite } from '../../utils/countryAdmin';
import { BarcodeAuditDetailsModal } from './components/BarcodeAuditDetailsModal';
import { BarcodeImageLightbox } from './components/BarcodeImageLightbox';

const BARCODE_PER_PAGE = 15;

interface InventoryBarcodeAuditProps {
    barcodeApprovals: BarcodeAuditRecord[];
    sites: Site[];
    employees: Employee[];
    isReadOnly: boolean;
    user: AppUser | null;
    handleDeleteAuditRecord: (record: BarcodeAuditRecord) => void;
}

export const InventoryBarcodeAudit: React.FC<InventoryBarcodeAuditProps> = ({
    barcodeApprovals = [],
    sites = [],
    employees = [],
    isReadOnly,
    user,
    handleDeleteAuditRecord
}) => {
    const { allProducts, activeSite } = useData();
    const isCountryAdmin = useMemo(() => isReadOnly || isAdminSite(activeSite), [isReadOnly, activeSite]);

    // --- LOCAL STATE ---
    const [barcodeSearch, setBarcodeSearch] = useState('');
    const [barcodeSiteFilter, setBarcodeSiteFilter] = useState('All');
    const [barcodeSort, setBarcodeSort] = useState<{ key: string; direction: 'asc' | 'desc' }>({ key: 'date', direction: 'desc' });
    const [currentBarcodePage, setCurrentBarcodePage] = useState(1);

    // Modal States
    const [selectedAuditRecord, setSelectedAuditRecord] = useState<BarcodeAuditRecord | null>(null);
    const [isApprovalDetailsOpen, setIsApprovalDetailsOpen] = useState(false);
    const [fullscreenImage, setFullscreenImage] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

    // --- ACCURATE ATTRIBUTION HELPER ---
    const getEmployeeName = (record: BarcodeAuditRecord | null) => {
        if (!record) return 'Store Cashier';
        const userVal = record.user_name || record.userName || record.created_by || record.createdBy || record.recordedBy;
        if (!userVal) return user?.name || 'Store Cashier';

        if (typeof userVal === 'string' && !userVal.includes('-') && userVal.length > 2 && isNaN(Number(userVal))) {
            return userVal;
        }

        const emp = employees.find(e =>
            e.id === userVal ||
            e.email === userVal ||
            e.code === userVal ||
            (e.code && userVal && e.code.toLowerCase() === String(userVal).toLowerCase()) ||
            e.name?.toLowerCase() === String(userVal).toLowerCase()
        );
        if (emp?.name) return emp.name;
        return user?.name || 'Store Operator';
    };

    const getSiteName = (siteId?: string) => {
        if (!siteId) return null;
        const site = sites.find(s => s.id === siteId || s.code === siteId);
        return site?.name || siteId;
    };

    // --- REAL AUDIT RECORDS ONLY (SCOPED BY COUNTRY & SITE) ---
    const allMappings = useMemo(() => {
        const allowedSiteIds = new Set(sites.map(s => s.id));
        return (barcodeApprovals || [])
            .filter(b => {
                const bc = b.barcode || b.new_barcode || b.target_barcode;
                if (!bc || String(bc).trim().length === 0) return false;

                const siteId = b.site_id || b.siteId;
                // Zero Cross-Country Data Leakage: strictly match country-scoped sites
                if (siteId && allowedSiteIds.size > 0 && !allowedSiteIds.has(siteId)) {
                    return false;
                }

                // Strict Site Scoping: branch staff can only see their assigned site's records
                if (!isCountryAdmin && activeSite?.id && siteId && siteId !== activeSite.id) {
                    return false;
                }

                return true;
            })
            .map(b => {
                const bc = b.barcode || b.new_barcode || b.target_barcode || '';
                let product = b.product;
                if (!product) {
                    const matched = allProducts.find(p => p.id === (b.product_id || b.productId));
                    if (matched) {
                        product = {
                            id: matched.id,
                            name: matched.name,
                            sku: matched.sku,
                            category: matched.category,
                            image: matched.image
                        };
                    }
                }

                return {
                    ...b,
                    barcode: bc,
                    product: product || { name: 'Unknown Product', sku: 'N/A' },
                    image_url: b.image_url || b.imageUrl || product?.image
                };
            });
    }, [barcodeApprovals, allProducts]);

    // --- FILTERED DATA ---
    const filteredBarcodes = useMemo(() => {
        let result = allMappings.filter(b => b.status !== 'rejected');

        // Search
        if (barcodeSearch) {
            const lowSearch = barcodeSearch.toLowerCase();
            result = result.filter(b =>
                (b.barcode || '').toLowerCase().includes(lowSearch) ||
                (b.product?.name || '').toLowerCase().includes(lowSearch) ||
                (b.product?.sku || '').toLowerCase().includes(lowSearch)
            );
        }

        // Site Filter
        if (barcodeSiteFilter !== 'All') {
            result = result.filter(b => (b.site_id || b.siteId) === barcodeSiteFilter);
        }

        // Sort
        result.sort((a, b) => {
            let valA: string | number = 0;
            let valB: string | number = 0;

            if (barcodeSort.key === 'date') {
                valA = new Date(a.created_at || a.createdAt || 0).getTime();
                valB = new Date(b.created_at || b.createdAt || 0).getTime();
            } else if (barcodeSort.key === 'product') {
                valA = (a.product?.name || '').toLowerCase();
                valB = (b.product?.name || '').toLowerCase();
            }

            if (valA < valB) return barcodeSort.direction === 'asc' ? -1 : 1;
            if (valA > valB) return barcodeSort.direction === 'asc' ? 1 : -1;
            return 0;
        });

        return result;
    }, [allMappings, barcodeSearch, barcodeSiteFilter, barcodeSort]);

    // Pagination calculations
    const totalPages = Math.max(1, Math.ceil(filteredBarcodes.length / BARCODE_PER_PAGE));
    const paginatedBarcodes = filteredBarcodes.slice(
        (currentBarcodePage - 1) * BARCODE_PER_PAGE,
        currentBarcodePage * BARCODE_PER_PAGE
    );

    return (
        <div className="space-y-6 animate-in fade-in">
            <div className="bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-2xl overflow-hidden shadow-xs">
                <div className="px-5 py-4 border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-[var(--theme-accent)]/10 border border-[var(--theme-accent)]/20 flex items-center justify-center text-[var(--theme-accent)]">
                            <Barcode size={16} />
                        </div>
                        <div>
                            <h3 className="text-sm font-semibold text-[var(--theme-text-primary)] tracking-tight">
                                Barcode Mapping Audit Log
                            </h3>
                            <p className="text-[12px] text-[var(--theme-text-secondary)] mt-0.5">
                                Barcode requests and review history
                            </p>
                        </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums px-2.5 py-1 rounded-full bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)]">
                        {filteredBarcodes.length} mappings
                    </span>
                </div>

                {/* Advanced Filters Bar */}
                <div className="p-3.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] flex flex-col md:flex-row gap-2.5 items-center">
                    <div className="relative flex-1 group w-full">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)]" size={15} />
                        <input
                            type="text"
                            placeholder="Search by product name, barcode, or SKU..."
                            value={barcodeSearch}
                            onChange={(e) => {
                                setBarcodeSearch(e.target.value);
                                setCurrentBarcodePage(1);
                            }}
                            className="w-full min-h-11 sm:h-10 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl py-2 pl-10 pr-4 text-[13px] text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-secondary)]/60 outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] shadow-2xs transition-all"
                        />
                    </div>

                    <div className="flex items-center gap-2 sm:gap-2.5 w-full md:w-auto flex-wrap sm:flex-nowrap">
                        {isReadOnly && (
                            <div className="relative group flex-1 sm:flex-initial min-w-[140px]">
                                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" size={13} />
                                <select
                                    aria-label="Filter by Location"
                                    value={barcodeSiteFilter}
                                    onChange={(e) => {
                                        setBarcodeSiteFilter(e.target.value);
                                        setCurrentBarcodePage(1);
                                    }}
                                    className="w-full min-h-11 sm:h-10 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl py-2 pl-8 pr-8 text-[13px] font-medium text-[var(--theme-text-primary)] appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] shadow-xs transition-all"
                                >
                                    <option value="All">All Locations</option>
                                    {sites.map(s => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" size={13} />
                            </div>
                        )}

                        <div className="relative group flex-1 sm:flex-initial min-w-[140px]">
                            <ArrowUpDown className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" size={13} />
                            <select
                                aria-label="Sort Audit Log"
                                value={`${barcodeSort.key}-${barcodeSort.direction}`}
                                onChange={(e) => {
                                    const [key, direction] = e.target.value.split('-');
                                    setBarcodeSort({ key, direction: direction as 'asc' | 'desc' });
                                }}
                                className="w-full min-h-11 sm:h-10 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl py-2 pl-8 pr-8 text-[13px] font-medium text-[var(--theme-text-primary)] appearance-none cursor-pointer outline-none focus:ring-2 focus:ring-[var(--theme-accent)]/20 focus:border-[var(--theme-accent)] shadow-xs transition-all"
                            >
                                <option value="date-desc">Newest First</option>
                                <option value="date-asc">Oldest First</option>
                                <option value="product-asc">Product (A-Z)</option>
                                <option value="product-desc">Product (Z-A)</option>
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" size={13} />
                        </div>

                        {(barcodeSearch || barcodeSiteFilter !== 'All') && (
                            <button
                                type="button"
                                onClick={() => {
                                    setBarcodeSearch('');
                                    setBarcodeSiteFilter('All');
                                    setCurrentBarcodePage(1);
                                }}
                                className="min-h-11 sm:h-10 px-3.5 rounded-xl text-[var(--theme-status-danger-text)] hover:bg-[var(--theme-status-danger-bg)]/10 border border-[var(--theme-status-danger-border)]/20 text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] touch-manipulation flex-1 sm:flex-initial"
                                title="Clear all filters"
                            >
                                <X size={14} />
                                <span>Reset</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Barcode Mapping Items */}
                <div className="p-4 sm:p-5">
                    {filteredBarcodes.length === 0 ? (
                        <div className="p-12 text-center">
                            <div className="w-12 h-12 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] flex items-center justify-center text-[var(--theme-text-secondary)] mb-3 mx-auto">
                                <Barcode size={22} className="opacity-40" />
                            </div>
                            <p className="font-semibold text-[13px] text-[var(--theme-text-primary)]">
                                {barcodeSearch || barcodeSiteFilter !== 'All' ? 'No mappings match your search' : 'No barcode mappings recorded yet'}
                            </p>
                            <p className="text-[12px] mt-0.5 text-[var(--theme-text-secondary)]">Submitted barcode requests appear here for review.</p>
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            {paginatedBarcodes.map((approval) => {
                                const siteName = getSiteName(approval.site_id || approval.siteId);
                                const recorderName = getEmployeeName(approval);

                                return (
                                    <div
                                        key={approval.id}
                                        className="group bg-[var(--theme-bg-card)] border border-[var(--theme-border)] hover:border-[var(--theme-border-strong)] rounded-xl transition-all p-3.5 shadow-2xs"
                                    >
                                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                                            {/* Product Info & Click-to-Zoom Thumbnail */}
                                            <div className="flex items-center gap-3 flex-1 min-w-0">
                                                <div
                                                    onClick={(e) => {
                                                         if (approval.image_url) {
                                                            e.stopPropagation();
                                                            setFullscreenImage({
                                                                url: approval.image_url,
                                                                title: approval.product?.name || 'Product Packaging Evidence',
                                                                subtitle: `Mapped Barcode: ${approval.barcode} • SKU: ${approval.product?.sku || 'N/A'}`
                                                            });
                                                        }
                                                    }}
                                                    className={`w-11 h-11 rounded-lg bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] flex items-center justify-center shrink-0 overflow-hidden relative ${approval.image_url ? 'cursor-zoom-in group/img' : ''}`}
                                                    title={approval.image_url ? 'Click to view full photo' : 'No photo available'}
                                                >
                                                    {approval.image_url ? (
                                                        <>
                                                            <img src={approval.image_url} alt="Evidence" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                                            <div className="absolute inset-0 bg-[color-mix(in_srgb,var(--theme-overlay)_40%,transparent)] opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-[var(--theme-text-primary)]">
                                                                <ZoomIn size={14} />
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <Barcode size={18} className="text-[var(--theme-text-secondary)] opacity-40" />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <h4 className="text-[13px] font-medium text-[var(--theme-text-primary)] truncate">
                                                        {approval.product?.name || 'Unknown Product'}
                                                    </h4>
                                                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                                        <span className="text-[11px] font-mono tabular-nums font-semibold text-[var(--theme-text-secondary)] bg-[var(--theme-bg-subtle)] px-2 py-0.5 rounded border border-[var(--theme-border)]">
                                                            {approval.product?.sku || 'NO SKU'}
                                                        </span>
                                                        <span className="text-[11px] font-mono tabular-nums font-semibold text-[var(--theme-status-success-text)] bg-[var(--theme-status-success-bg)] px-2 py-0.5 rounded border border-[var(--theme-status-success-border)]">
                                                            Barcode: {approval.barcode}
                                                        </span>
                                                        {siteName && (
                                                            <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] flex items-center gap-1">
                                                                <MapPin size={11} /> {siteName}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Middle: Attribution */}
                                            <div className="flex flex-wrap items-center gap-4 text-[12px] font-medium text-[var(--theme-text-secondary)]">
                                                <div className="flex flex-col">
                                                    <span className="text-[11px] uppercase tracking-wider text-[var(--theme-text-secondary)] font-semibold">Recorded By</span>
                                                    <div className="flex items-center gap-1.5 mt-0.5">
                                                        <User size={12} className="text-[var(--theme-text-secondary)]" />
                                                        <span className="text-[var(--theme-text-primary)] font-medium text-[12px]">{recorderName}</span>
                                                    </div>
                                                </div>

                                                <div className="flex flex-col">
                                                    <span className="text-[11px] uppercase tracking-wider text-[var(--theme-text-secondary)] font-semibold">Timestamp</span>
                                                    <div className="flex items-center gap-1 mt-0.5">
                                                        <Clock size={12} className="text-[var(--theme-text-secondary)]" />
                                                        <span className="font-mono tabular-nums text-[12px] text-[var(--theme-text-secondary)]">{formatDateTime(approval.created_at || approval.createdAt || '', { showTime: true })}</span>
                                                    </div>
                                                </div>

                                                <div className="flex flex-col">
                                                    <span className="text-[11px] uppercase tracking-wider text-[var(--theme-text-secondary)] font-semibold">Status</span>
                                                    <div className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--theme-status-success-bg)]/10 text-[var(--theme-status-success-text)] border border-[var(--theme-status-success-border)]/20 mt-0.5">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-status-success-bg)]" />
                                                        <span className="font-semibold text-[11px]">{approval.status === 'approved' ? 'Approved' : approval.status === 'rejected' ? 'Rejected' : 'Pending review'}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Right: Actions */}
                                            <div className="flex items-center gap-2 w-full md:w-auto">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedAuditRecord(approval);
                                                        setIsApprovalDetailsOpen(true);
                                                    }}
                                                    className="min-h-11 sm:h-8 flex-1 md:flex-initial px-3.5 sm:px-3 rounded-xl sm:rounded-lg bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-primary)] border border-[var(--theme-border)] active:scale-[0.98] transition-all flex items-center justify-center gap-1 text-[12px] font-semibold cursor-pointer shadow-2xs touch-manipulation"
                                                >
                                                    <span>Details</span>
                                                    <ChevronRight size={13} />
                                                </button>
                                                {['group_ceo', 'country_managing_director', 'warehouse_manager', 'country_operations_director', 'regional_operations_manager'].includes(user?.role || '') && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteAuditRecord(approval)}
                                                        className="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:w-8 sm:h-8 rounded-xl sm:rounded-lg bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border border-[var(--theme-status-danger-border)] hover:bg-[var(--theme-status-danger-bg)]/80 transition-all flex items-center justify-center cursor-pointer active:scale-[0.98] touch-manipulation shadow-2xs"
                                                        title="Delete Mapping"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Pagination Controls after 15 items */}
                    {filteredBarcodes.length > 0 && (
                        <div className="flex flex-wrap justify-between items-center mt-5 pt-3.5 border-t border-[var(--theme-border)] gap-3">
                            <div className="text-xs font-normal text-[var(--theme-text-secondary)]">
                                Showing <span className="font-mono tabular-nums font-semibold text-[var(--theme-text-primary)]">{(currentBarcodePage - 1) * BARCODE_PER_PAGE + 1} - {Math.min(currentBarcodePage * BARCODE_PER_PAGE, filteredBarcodes.length)}</span> of <span className="font-mono tabular-nums font-semibold text-[var(--theme-text-primary)]">{filteredBarcodes.length}</span> records
                            </div>

                            {totalPages > 1 && (
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setCurrentBarcodePage(prev => Math.max(1, prev - 1))}
                                        disabled={currentBarcodePage === 1}
                                        className="min-h-11 sm:h-8 px-3 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-primary)] rounded-lg text-xs font-medium disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-[0.98] transition-all shadow-2xs flex items-center justify-center touch-manipulation"
                                    >
                                        <ChevronLeft size={13} className="inline mr-0.5" /> Prev
                                    </button>

                                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                                        .filter(p => p === 1 || p === totalPages || Math.abs(p - currentBarcodePage) <= 1)
                                        .map((p, idx, arr) => {
                                             const prevP = arr[idx - 1];
                                             const hasGap = prevP && p - prevP > 1;

                                             return (
                                                 <React.Fragment key={p}>
                                                     {hasGap && <span className="px-1 text-[var(--theme-text-secondary)] text-xs">...</span>}
                                                     <button
                                                         type="button"
                                                         onClick={() => setCurrentBarcodePage(p)}
                                                         className={`min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 sm:w-7 sm:h-7 rounded-lg text-xs font-medium font-mono tabular-nums transition-all cursor-pointer active:scale-[0.98] flex items-center justify-center touch-manipulation ${
                                                             currentBarcodePage === p
                                                                 ? 'bg-[var(--theme-primary)] text-[var(--theme-primary-text)] font-semibold shadow-2xs'
                                                                 : 'bg-[var(--theme-bg-card)] text-[var(--theme-text-secondary)] border border-[var(--theme-border)] hover:text-[var(--theme-text-primary)]'
                                                         }`}
                                                     >
                                                         {p}
                                                     </button>
                                                 </React.Fragment>
                                             );
                                         })}

                                    <button
                                        type="button"
                                        onClick={() => setCurrentBarcodePage(prev => Math.min(totalPages, prev + 1))}
                                        disabled={currentBarcodePage >= totalPages}
                                        className="min-h-11 sm:h-8 px-3 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-primary)] rounded-lg text-xs font-medium disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-[0.98] transition-all shadow-2xs flex items-center justify-center touch-manipulation"
                                    >
                                        Next <ChevronRight size={13} className="inline ml-0.5" />
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Details Modal */}
            <BarcodeAuditDetailsModal
                isOpen={isApprovalDetailsOpen}
                onClose={() => {
                    setIsApprovalDetailsOpen(false);
                    setSelectedAuditRecord(null);
                }}
                record={selectedAuditRecord}
                employeeName={getEmployeeName(selectedAuditRecord)}
                userRole={user?.role}
                onDelete={handleDeleteAuditRecord}
                onOpenFullscreenImage={setFullscreenImage}
            />

            {/* Fullscreen Lightbox */}
            <BarcodeImageLightbox
                image={fullscreenImage}
                onClose={() => setFullscreenImage(null)}
            />
        </div>
    );
};
export default InventoryBarcodeAudit;
