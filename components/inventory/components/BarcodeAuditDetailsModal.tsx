import React from 'react';
import { Barcode, User, Clock, Trash2 } from 'lucide-react';
import Modal from '../../Modal';
import { formatDateTime } from '../../../utils/formatting';

import type { BarcodeApproval } from '../../../types';

type BarcodeAuditRecord = BarcodeApproval & {
    productName?: string;
    product_name?: string;
    productSku?: string;
    product_sku?: string;
    sku?: string;
    siteName?: string;
    site_name?: string;
    image?: string;
    image_url?: string;
    user_name?: string;
    userName?: string;
    recordedBy?: string;
    timestamp?: string;
};

interface BarcodeAuditDetailsModalProps {
    isOpen: boolean;
    onClose: () => void;
    record: BarcodeAuditRecord | null;
    employeeName: string;
    userRole?: string;
    onDelete: (record: BarcodeAuditRecord) => void;
    onOpenFullscreenImage: (img: { url: string; title: string; subtitle?: string }) => void;
}

export const BarcodeAuditDetailsModal: React.FC<BarcodeAuditDetailsModalProps> = ({
    isOpen,
    onClose,
    record,
    employeeName,
    userRole,
    onDelete,
    onOpenFullscreenImage
}) => {
    if (!record) return null;

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Barcode Mapping Evidence & Details"
            mobileFullScreen
        >
            <div className="space-y-6">
                <div className="flex gap-4">
                    <div
                        onClick={() => {
                            if (record.image_url) {
                                onOpenFullscreenImage({
                                    url: record.image_url,
                                    title: record.product?.name || 'Product Evidence Photo',
                                    subtitle: `Barcode: ${record.barcode} • SKU: ${record.product?.sku || 'N/A'}`
                                });
                            }
                        }}
                        className={`w-24 h-24 rounded-2xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] overflow-hidden shrink-0 relative group/img ${record.image_url ? 'cursor-zoom-in' : ''}`}
                        title={record.image_url ? 'Click to view full photo' : ''}
                    >
                        {record.image_url ? (
                            <img src={record.image_url} alt="Evidence" className="w-full h-full object-cover group-hover/img:scale-105 transition-transform" />
                        ) : (
                            <div className="w-full h-full flex items-center justify-center text-[var(--theme-text-secondary)]">
                                <Barcode className="opacity-30" size={32} />
                            </div>
                        )}
                    </div>
                    <div>
                        <h3 className="text-base font-semibold text-[var(--theme-text-primary)] tracking-tight">{record.product?.name || 'Catalog Product'}</h3>
                        <div className="flex gap-2 mt-2 flex-wrap">
                            <span className="px-2.5 py-1 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)] text-xs font-mono tabular-nums">
                                {record.product?.sku || 'NO SKU'}
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] border border-[var(--theme-status-info-border)] text-xs font-mono tabular-nums font-semibold flex items-center gap-1">
                                <Barcode size={13} /> {record.barcode}
                            </span>
                        </div>
                        <div className="mt-3.5 flex items-center gap-4 text-xs text-[var(--theme-text-secondary)]">
                            <div className="flex items-center gap-1.5 font-medium">
                                <User size={13} className="text-[var(--theme-text-secondary)]" /> {employeeName}
                            </div>
                            <div className="flex items-center gap-1.5 tabular-nums">
                                <Clock size={13} className="text-[var(--theme-text-secondary)]" /> {formatDateTime(record.created_at || record.createdAt || '', { showTime: true })}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-sm space-y-2">
                    <h4 className="font-medium text-[var(--theme-text-secondary)] text-xs mb-1">Audit summary</h4>
                    <p className="text-[var(--theme-text-primary)] leading-relaxed">
                        Barcode <b className="font-mono tabular-nums text-[var(--theme-text-primary)]">{record.barcode}</b> was registered by <b className="font-semibold">{employeeName}</b> and mapped to <b className="font-semibold">"{record.product?.name || 'Product'}"</b>.
                    </p>
                    <p className="text-[var(--theme-text-secondary)] text-xs">
                        Automatically synced across all store POS checkout registers and WMS pick/pack scanners.
                    </p>
                </div>

                <div className="flex flex-col-reverse sm:flex-row justify-end items-stretch sm:items-center gap-2.5 pt-3 border-t border-[var(--theme-border)]">
                    <button
                        type="button"
                        onClick={onClose}
                        className="ui-action ui-action--secondary cursor-pointer"
                    >
                        Close
                    </button>
                    {['group_ceo', 'country_managing_director', 'warehouse_manager', 'country_operations_director', 'regional_operations_manager'].includes(userRole || '') && (
                        <button
                            type="button"
                            onClick={() => {
                                onDelete(record);
                                onClose();
                            }}
                            className="ui-action ui-action--danger cursor-pointer"
                        >
                            <Trash2 size={13} />
                            <span>Remove Mapping</span>
                        </button>
                    )}
                </div>
            </div>
        </Modal>
    );
};
export default BarcodeAuditDetailsModal;
