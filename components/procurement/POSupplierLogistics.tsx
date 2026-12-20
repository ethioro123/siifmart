import React, { useRef, useEffect } from 'react';
import { Supplier, Site } from '../../types';
import { Truck, MapPin, ChevronDown, ChevronUp, Info, AlertTriangle, X, Layers } from 'lucide-react';
import { formatDisplaySiteId } from '../../utils/siteIdGenerator';
import { parseShelfLifeDays } from '../../utils/poDeliveryRequirements';
import { getPOReceivingRegionLabel } from '../../utils/poReceivingSelection';
import { getProcurementSiteTypeLabel, isProcurementReceivingSite } from '../../utils/procurementDestination';

interface POSupplierLogisticsProps {
    poDelivery: { tempReq: 'Ambient' | 'Chilled' | 'Frozen'; shelfLife: string; dockSlot: string };
    setPoDelivery: React.Dispatch<React.SetStateAction<POSupplierLogisticsProps['poDelivery']>>;
    // Supplier State
    isManualVendor: boolean;
    setIsManualVendor: (val: boolean) => void;
    newPOSupplier: string;
    setNewPOSupplier: (val: string) => void;
    manualVendorName: string;
    setManualVendorName: (val: string) => void;
    allSuppliers: Supplier[];

    // Logistics State
    assignedRegionCode?: string | null;
    destinationSiteIds: string[];
    setDestinationSiteIds: React.Dispatch<React.SetStateAction<string[]>>;
    isSiteDropdownOpen: boolean;
    setIsSiteDropdownOpen: (val: boolean) => void;
    sites: Site[];
    quantityDistribution: string;
    setQuantityDistribution: (val: string) => void;
    expectedDate: string;
    setExpectedDate: (val: string) => void;
    poPriority: 'Normal' | 'High' | 'Urgent' | 'Low';
    setPoPriority: (val: 'Normal' | 'High' | 'Urgent' | 'Low') => void;
    isEditMode?: boolean;
}

export const POSupplierLogistics: React.FC<POSupplierLogisticsProps> = ({
    poDelivery, setPoDelivery,
    isManualVendor, setIsManualVendor,
    newPOSupplier, setNewPOSupplier,
    manualVendorName, setManualVendorName,
    allSuppliers,
    assignedRegionCode, destinationSiteIds, setDestinationSiteIds,
    isSiteDropdownOpen, setIsSiteDropdownOpen,
    sites,
    quantityDistribution, setQuantityDistribution,
    expectedDate, setExpectedDate,
    poPriority, setPoPriority,
    isEditMode = false
}) => {
    const siteDropdownRef = useRef<HTMLDivElement>(null);
    const receivingRegionLabel = getPOReceivingRegionLabel(sites, assignedRegionCode);
    const todayIso = new Date().toISOString().split('T')[0];

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (siteDropdownRef.current && !siteDropdownRef.current.contains(event.target as Node)) {
                setIsSiteDropdownOpen(false);
            }
        };

        if (isSiteDropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isSiteDropdownOpen, setIsSiteDropdownOpen]);

    const selectedSupplier = allSuppliers.find(s => s.id === newPOSupplier);
    const isUnverifiedVendor = isManualVendor || (Boolean(newPOSupplier) && selectedSupplier?.verificationStatus !== 'verified');

    const handleSupplierSelect = (supplierId: string) => {
        setNewPOSupplier(supplierId);
        if (!supplierId) return;
        const matched = allSuppliers.find(s => s.id === supplierId);
        if (matched && !expectedDate && typeof matched.leadTime === 'number' && matched.leadTime > 0) {
            const target = new Date();
            target.setDate(target.getDate() + matched.leadTime);
            setExpectedDate(target.toISOString().split('T')[0]);
        }
    };

    const cardBase = 'ui-card p-6';

    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-4 sm:gap-6">
            {/* Supplier Section */}
            <div className={cardBase}>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--theme-border-subtle)]">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] border border-[var(--theme-status-success-border)] flex items-center justify-center shrink-0">
                            <Truck size={16} />
                        </div>
                        <h3 className="text-xs font-bold text-[var(--theme-text-primary)] uppercase tracking-wider">Supplier Information</h3>
                    </div>
                </div>

                <div className="space-y-4">
                    {/* Toggle Supplier Type */}
                    <div role="group" aria-label="Supplier type" className="ui-segmented">
                        <button
                            type="button"
                            onClick={() => setIsManualVendor(false)}
                            aria-pressed={!isManualVendor}
                            className="ui-segment flex-1 cursor-pointer"
                        >
                            Registered vendor
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsManualVendor(true)}
                            aria-pressed={isManualVendor}
                            className="ui-segment flex-1 cursor-pointer"
                        >
                            One-off / external
                        </button>
                    </div>

                    {!isManualVendor ? (
                        <div className="space-y-1.5">
                            <label className="ui-label mb-0.5">Select Supplier</label>
                            <div className="relative">
                                <select
                                    className="ui-input w-full appearance-none cursor-pointer"
                                    value={newPOSupplier}
                                    onChange={(e) => handleSupplierSelect(e.target.value)}
                                    id="po-supplier" title="Select Supplier"
                                >
                                    <option value="" className="text-[var(--theme-text-secondary)] bg-[var(--theme-bg-panel)]">Choose from vendor directory...</option>
                                    {allSuppliers.map(s => (
                                        <option key={s.id} value={s.id} className="text-[var(--theme-text-primary)] bg-[var(--theme-bg-panel)] font-medium">
                                            {s.name}{s.verificationStatus !== 'verified' ? ' (pending verification)' : ''}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" />
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-1.5">
                            <label className="ui-label mb-0.5">Vendor Name</label>
                            <input
                                type="text"
                                aria-label="External vendor name"
                                id="po-vendor-name" placeholder="Enter external vendor name..."
                                className="ui-input w-full"
                                value={manualVendorName}
                                onChange={(e) => setManualVendorName(e.target.value)}
                            />
                        </div>
                    )}

                    {(newPOSupplier || manualVendorName) && (
                        <div className={`flex items-start gap-2.5 text-[11px] p-3 rounded-xl border ${
                            isUnverifiedVendor
                                ? 'text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] bg-[var(--theme-status-warning-bg)] border-[var(--theme-status-warning-border)]'
                                : 'text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] bg-[var(--theme-status-success-bg)] border-[var(--theme-status-success-border)]'
                        }`}>
                            {isUnverifiedVendor ? (
                                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                            ) : (
                                <Info size={14} className="mt-0.5 shrink-0" />
                            )}
                            <div className="leading-relaxed font-medium">
                                <p>
                                    {isUnverifiedVendor
                                        ? 'Verification Pending: This supplier must be verified by a separate procurement lead before the order can be approved.'
                                        : 'Verified vendor selected. Standard procurement terms and default tax rules will apply.'}
                                </p>
                                {!isManualVendor && selectedSupplier && (
                                    <p className="text-[10px] opacity-80 mt-0.5 font-mono">
                                        {selectedSupplier.category ? `Category: ${selectedSupplier.category}` : ''}
                                        {typeof selectedSupplier.leadTime === 'number' && selectedSupplier.leadTime > 0
                                            ? `${selectedSupplier.category ? ' • ' : ''}Lead time: ${selectedSupplier.leadTime}d`
                                            : ''}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Logistics Section */}
            <div className={cardBase}>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--theme-border-subtle)]">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] border border-[var(--theme-status-warning-border)] flex items-center justify-center shrink-0">
                            <MapPin size={16} />
                        </div>
                        <h3 className="text-xs font-bold text-[var(--theme-text-primary)] uppercase tracking-wider">Logistics & Receiving</h3>
                    </div>
                </div>

                <div className="space-y-4">
                    {/* Destination Dropdown */}
                    <div className="space-y-1.5 relative" ref={siteDropdownRef}>
                        <div className="flex flex-col items-start gap-1 xl:flex-row xl:items-center xl:justify-between ml-1">
                            <label className="ui-label mb-0.5">
                                Receiving Facility <span className="text-[var(--theme-status-success-text)] font-bold">(Store / Warehouse / DC)</span>
                            </label>
                            <span className="text-[9px] text-[var(--theme-text-secondary)] italic font-medium">
                                {isEditMode ? 'Locked on existing PO' : 'Direct supplier-to-store delivery supported'}
                            </span>
                        </div>

                        <button
                            type="button"
                            className="ui-input flex w-full items-center justify-between px-4 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-75"
                            id="po-receiving"
                            aria-label="Receiving facility"
                            aria-expanded={isSiteDropdownOpen && !isEditMode}
                            aria-controls="po-receiving-options"
                            disabled={isEditMode}
                            onClick={() => setIsSiteDropdownOpen(!isSiteDropdownOpen)}
                        >
                            <span className={destinationSiteIds.length === 0 ? 'text-[var(--theme-text-secondary)] text-xs font-medium' : 'font-bold text-[var(--theme-text-primary)]'}>
                                {destinationSiteIds.length === 0
                                    ? 'Select receiving store, warehouse or DC...'
                                    : `${destinationSiteIds.length} receiving facility(s) assigned`}
                            </span>
                            {!isEditMode && (isSiteDropdownOpen ? <ChevronUp size={14} className="text-[var(--theme-accent)]" /> : <ChevronDown size={14} className="text-[var(--theme-text-secondary)]" />)}
                        </button>

                        {/* Dropdown Menu */}
                        {isSiteDropdownOpen && !isEditMode && (
                            <div id="po-receiving-options" className="ui-popover absolute z-50 mt-2 max-h-56 w-full overflow-y-auto p-2">
                                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--theme-border-subtle)] px-2">
                                    <span className="text-xs font-semibold text-[var(--theme-text-secondary)]">
                                        Stores, Warehouses & DCs {receivingRegionLabel && `(${receivingRegionLabel})`}
                                    </span>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const receivingIds = sites
                                                    .filter(isProcurementReceivingSite)
                                                    .map(s => s.id);
                                                setDestinationSiteIds(receivingIds);
                                            }}
                                            className="ui-action ui-action--ghost px-2 cursor-pointer"
                                        >
                                            Select all facilities
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDestinationSiteIds([])}
                                            className="ui-action ui-action--ghost px-2 cursor-pointer"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                </div>
                                {sites.length === 0 ? (
                                    <div className="p-4 text-center text-sm text-[var(--theme-text-secondary)]">
                                        No active Stores, Warehouses or Distribution Centers are available in your authorized scope.
                                    </div>
                                ) : (
                                    sites.map(s => (
                                        <label
                                            key={s.id}
                                            className={`flex min-h-11 items-center gap-2.5 rounded-xl p-2.5 cursor-pointer transition-colors ${destinationSiteIds.includes(s.id)
                                                ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]'
                                                : 'hover:bg-[var(--theme-bg-subtle)] text-[var(--theme-text-primary)]'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={destinationSiteIds.includes(s.id)}
                                                onChange={() => {
                                                    setDestinationSiteIds(prev =>
                                                        prev.includes(s.id)
                                                            ? prev.filter(id => id !== s.id)
                                                            : [...prev, s.id]
                                                    );
                                                }}
                                                className="h-5 w-5 shrink-0 accent-[var(--theme-accent)]"
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="break-words text-sm font-semibold text-[var(--theme-text-primary)]">{s.name}</span>
                                                    <span className="text-xs text-[var(--theme-text-secondary)]">
                                                        {getProcurementSiteTypeLabel(s.type)}
                                                    </span>
                                                </div>
                                                <p className="mt-0.5 text-xs text-[var(--theme-text-secondary)]">
                                                    <span className="font-bold text-[var(--theme-text-primary)]">{formatDisplaySiteId(s)}</span> • {s.address || 'Central Storage'}
                                                </p>
                                            </div>
                                            <span className="ui-badge border-[var(--theme-status-neutral-border)] bg-[var(--theme-status-neutral-bg)] font-mono text-[var(--theme-status-neutral-text)]">
                                                {s.country === 'KE' ? 'KE' : 'ET'}
                                            </span>
                                        </label>
                                    ))
                                )}
                            </div>
                        )}

                        {/* Selected Tags */}
                        {destinationSiteIds.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1.5">
                                {destinationSiteIds.map(id => {
                                    const site = sites.find(s => s.id === id);
                                    return (
                                        <span key={id} className="inline-flex items-center gap-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg-card)] px-3 text-sm text-[var(--theme-text-primary)]">
                                            <span className="font-mono text-xs">{formatDisplaySiteId(site)}</span>
                                            <span className="break-words font-medium">{site?.name}</span>
                                            <span className="text-xs text-[var(--theme-text-secondary)]">
                                                [{getProcurementSiteTypeLabel(site?.type)}]
                                            </span>
                                            {!isEditMode && (
                                                <button
                                                    type="button"
                                                    aria-label={`Remove ${site?.name || 'facility'}`}
                                                    className="ui-action ui-action--ghost min-w-11 p-2 cursor-pointer"
                                                    onClick={() => setDestinationSiteIds(prev => prev.filter(sid => sid !== id))}
                                                ><X size={16} /></button>
                                            )}
                                        </span>
                                    );
                                })}
                            </div>
                        )}

                        {/* Multi-Warehouse Quantity Allocation Toggle */}
                        {destinationSiteIds.length > 1 && !isEditMode && (
                            <div className="mt-2 p-3 rounded-2xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text-primary)] flex items-center gap-1.5">
                                        <Layers size={12} className="text-[var(--theme-accent)]" />
                                        Multi-Facility Quantity Allocation ({destinationSiteIds.length} Facilities)
                                    </span>
                                </div>
                                <div role="group" aria-label="Quantity allocation" className="ui-segmented grid grid-cols-2">
                                    <button
                                        type="button"
                                        onClick={() => setQuantityDistribution('per-store')}
                                        aria-pressed={quantityDistribution === 'per-store'}
                                        className="ui-segment min-w-0 flex-col items-start whitespace-normal text-left cursor-pointer"
                                    >
                                        <div>Full Qty Per Facility</div>
                                        <div className="text-xs font-normal text-[var(--theme-text-secondary)]">Each facility gets 100% of line qty</div>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setQuantityDistribution('split')}
                                        aria-pressed={quantityDistribution === 'split'}
                                        className="ui-segment min-w-0 flex-col items-start whitespace-normal text-left cursor-pointer"
                                    >
                                        <div>Split Across Facilities</div>
                                        <div className="text-xs font-normal text-[var(--theme-text-secondary)]">Divide total qty & shipping</div>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Date & Priority */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label className="ui-label mb-0.5">Expected Delivery</label>
                            <input
                                type="date"
                                min={isEditMode ? undefined : todayIso}
                                className="ui-input w-full"
                                value={expectedDate}
                                onChange={(e) => setExpectedDate(e.target.value)}
                                title="Expected Delivery Date"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="ui-label mb-0.5">Order Priority</label>
                            <div className="relative">
                                <select
                                    className="ui-input w-full appearance-none cursor-pointer"
                                    value={poPriority}
                                    onChange={(e) => setPoPriority(e.target.value as any)}
                                    title="Priority"
                                >
                                    <option value="Low" className="bg-[var(--theme-bg-panel)] text-[var(--theme-text-primary)] font-medium">Low</option>
                                    <option value="Normal" className="bg-[var(--theme-bg-panel)] text-[var(--theme-text-primary)] font-medium">Normal</option>
                                    <option value="High" className="bg-[var(--theme-bg-panel)] text-[var(--theme-text-primary)] font-medium">High Priority</option>
                                    <option value="Urgent" className="bg-[var(--theme-bg-panel)] text-[var(--theme-text-primary)] font-medium">Urgent (Critical)</option>
                                </select>
                                <ChevronDown size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] pointer-events-none" />
                            </div>
                        </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1.5">
                            <label className="ui-label mb-0.5">Required temperature</label>
                            <select
                                className="ui-input w-full"
                                id="po-temperature" value={poDelivery.tempReq}
                                aria-label="Required temperature"
                                onChange={e => setPoDelivery(prev => ({ ...prev, tempReq: e.target.value as typeof prev.tempReq }))}
                            >
                                <option value="Ambient">Ambient</option>
                                <option value="Chilled">Chilled</option>
                                <option value="Frozen">Frozen</option>
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <label className="ui-label mb-0.5">Minimum remaining days at delivery</label>
                            <input
                                type="number"
                                id="po-shelf-life" placeholder="e.g. 7"
                                min="1" step="1" aria-label="Minimum remaining shelf life at delivery (days)"
                                className="ui-input w-full"
                                value={parseShelfLifeDays(poDelivery.shelfLife) ?? poDelivery.shelfLife}
                                onChange={e => setPoDelivery(prev => ({ ...prev, shelfLife: e.target.value }))}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="ui-label mb-0.5">Dock slot</label>
                            <select
                                className="ui-input w-full"
                                value={poDelivery.dockSlot}
                                onChange={e => setPoDelivery(prev => ({ ...prev, dockSlot: e.target.value }))}
                                title="Inbound Dock Slot"
                            >
                                <option value="">Assign on arrival</option>
                                <option value="D1">Dock D1</option>
                                <option value="D2">Dock D2</option>
                                <option value="D3">Dock D3</option>
                                <option value="D4">Dock D4</option>
                                <option value="D5">Dock D5</option>
                                <option value="D6">Dock D6</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
