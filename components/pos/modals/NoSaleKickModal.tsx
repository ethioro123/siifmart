import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useData } from '../../../contexts/DataContext';
import type { OverrideReasonCode } from '../../../types/pos-zero-trust';
import Modal from '../../Modal';
import { SupervisorApprovalForm } from './SupervisorApprovalForm';

interface NoSaleKickModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export const NoSaleKickModal: React.FC<NoSaleKickModalProps> = ({ isOpen, onClose }) => {
    const { t } = useLanguage();
    const { activeSite } = useData();
    const [reasonCode, setReasonCode] = useState<OverrideReasonCode>('change_making');

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={t('pos.manualDrawerKickTitle')}
            size="md"
            mobileFullScreen={true}
        >
            <div className="space-y-4">
                <div className="p-4 bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] rounded-2xl flex items-start gap-3">
                    <ShieldAlert size={20} className="text-[var(--theme-status-warning)] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                        <h4 className="text-xs font-bold text-[var(--theme-text-primary)]">
                            {t('pos.antiSkimmingProtocol')}
                        </h4>
                        <p className="text-xs font-medium text-[var(--theme-status-warning-text)] leading-relaxed">
                            {t('pos.noSaleWarning')}
                        </p>
                    </div>
                </div>

                {isOpen && <SupervisorApprovalForm siteId={activeSite?.id} type="no_sale_drawer_kick"
                    reason={reasonCode} submitLabel={t('pos.authorizeDrawerKick')} onCancel={onClose} onApproved={onClose}>
                <div className="space-y-1.5">
                    <label htmlFor="drawer-approval-reason" className="text-xs font-bold text-[var(--theme-text-secondary)]">
                        {t('pos.operationalReason')}
                    </label>
                    <select id="drawer-approval-reason"
                        value={reasonCode}
                        onChange={(e) => setReasonCode(e.target.value as OverrideReasonCode)}
                        className="w-full px-3 py-2.5 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl text-xs text-[var(--theme-input-text)] font-semibold outline-none focus:border-[var(--theme-border-focus)] transition-colors"
                    >
                        <option value="change_making">{t('pos.changeMaking')}</option>
                        <option value="till_audit_inspection">{t('pos.tillAuditInspection')}</option>
                        <option value="cash_drawer_jam">{t('pos.cashDrawerJam')}</option>
                        <option value="other_authorized">{t('pos.otherAuthorized')}</option>
                    </select>
                </div>

                </SupervisorApprovalForm>}
            </div>
        </Modal>
    );
};
