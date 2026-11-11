import React from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from '../../Modal';
import { useLanguage } from '../../../contexts/LanguageContext';

interface DeleteProductConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    deleteInput: string;
    setDeleteInput: (input: string) => void;
    onConfirm: () => void;
    isSubmitting: boolean;
}

export const DeleteProductConfirmModal: React.FC<DeleteProductConfirmModalProps> = ({
    isOpen,
    onClose,
    deleteInput,
    setDeleteInput,
    onConfirm,
    isSubmitting
}) => {
    const { t } = useLanguage();
    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('inventory.deleteProductTitle')} mobileFullScreen>
            <div className="space-y-4">
                <div className="p-3.5 sm:p-4 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-2xl flex items-center gap-3.5 text-[var(--theme-status-danger-text)]">
                    <div className="w-10 h-10 rounded-xl bg-[var(--theme-status-danger)]/15 flex items-center justify-center shrink-0 text-[var(--theme-status-danger-text)]">
                        <AlertTriangle size={20} />
                    </div>
                    <div>
                        <h4 className="text-sm font-semibold tracking-tight text-[var(--theme-text-primary)]">{t('inventory.deleteProductWarning')}</h4>
                        <p className="text-sm text-[var(--theme-text-secondary)] mt-0.5">{t('inventory.deleteProductScope')}</p>
                    </div>
                </div>
                <p className="text-sm text-[var(--theme-text-secondary)] leading-relaxed">
                    {t('inventory.deleteProductInstruction')}
                </p>
                <input
                    type="text"
                    aria-label={t('inventory.deleteProductInstruction')}
                    value={deleteInput}
                    onChange={(e) => setDeleteInput(e.target.value)}
                    className="w-full h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-3.5 text-[14px] text-[var(--theme-text-primary)] font-mono tracking-wider placeholder:text-[var(--theme-text-secondary)]/50 focus:border-[var(--theme-status-danger-border)] focus:ring-2 focus:ring-[var(--theme-status-danger)]/20 outline-none transition-all"
                    placeholder={t('inventory.typeDelete')}
                    autoFocus
                />
                <div className="flex flex-col-reverse sm:flex-row justify-end items-stretch sm:items-center gap-2.5 pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="ui-action ui-action--secondary cursor-pointer"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={deleteInput !== 'DELETE' || isSubmitting}
                        onClick={onConfirm}
                        className="ui-action ui-action--danger cursor-pointer"
                    >
                        <span>{t('inventory.deleteProductAction')}</span>
                    </button>
                </div>
            </div>
        </Modal>
    );
};
