import React from 'react';
import { Product, PendingInventoryChange } from '../../../types';
import Modal from '../../Modal';
import { useLanguage } from '../../../contexts/LanguageContext';

interface InventoryRejectionModalProps {
    isOpen: boolean;
    onClose: () => void;
    rejectionReason: string;
    setRejectionReason: (reason: string) => void;
    isSubmitting: boolean;
    selectedPendingProduct: Product | null;
    selectedPendingChange: PendingInventoryChange | null;
    onRejectProduct: (product: Product, reason: string) => void;
    onRejectChange: (change: PendingInventoryChange, reason: string) => void;
}

export const InventoryRejectionModal: React.FC<InventoryRejectionModalProps> = ({
    isOpen,
    onClose,
    rejectionReason,
    setRejectionReason,
    isSubmitting,
    selectedPendingProduct,
    selectedPendingChange,
    onRejectProduct,
    onRejectChange,
}) => {
    const { t } = useLanguage();
    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={t('inventory.rejectRequest')}
            mobileFullScreen
        >
            <div className="space-y-4">
                <p className="text-[var(--theme-text-secondary)] text-sm leading-relaxed">
                    {t('inventory.rejectRequestHint')}
                </p>
                <textarea
                    value={rejectionReason}
                    aria-label={t('inventory.rejectionReason')}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder={t('inventory.rejectionReason')}
                    className="w-full h-28 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl p-3.5 text-sm text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-secondary)]/50 focus:outline-none focus:ring-2 focus:ring-[var(--theme-status-danger)]/20 focus:border-[var(--theme-status-danger-border)] transition-all"
                    autoFocus
                />
                <div className="flex gap-2.5 justify-end pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="ui-action ui-action--secondary cursor-pointer"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={!rejectionReason.trim() || isSubmitting}
                        onClick={() => {
                            if (selectedPendingProduct) {
                                onRejectProduct(selectedPendingProduct, rejectionReason);
                            } else if (selectedPendingChange) {
                                onRejectChange(selectedPendingChange, rejectionReason);
                            }
                            onClose();
                        }}
                        className="ui-action ui-action--danger cursor-pointer"
                    >
                        <span>{t('inventory.confirmRejection')}</span>
                    </button>
                </div>
            </div>
        </Modal>
    );
};
