import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useData } from '../../../contexts/DataContext';
import { CURRENCY_SYMBOL } from '../../../constants';
import type { OverrideReasonCode } from '../../../types/pos-zero-trust';
import Modal from '../../Modal';
import { SupervisorApprovalForm } from './SupervisorApprovalForm';

const voidReasons = {
    customer_walkout: 'customerWalkout',
    wrong_item_scanned: 'wrongItemScanned',
    pricing_dispute: 'pricingDispute',
    accidental_duplicate: 'accidentalDuplicate',
    damaged_defective_item: 'damagedDefectiveItem',
    manager_discretion_courtesy: 'managerDiscretion',
    other_authorized: 'otherAuthorized',
} as const;

interface VoidAuthorizationModalProps {
    isOpen: boolean;
    onClose: () => void;
    onAuthorized: () => void;
    itemsCount: number;
    voidTotal: number;
    itemsSummary: string;
}

export const VoidAuthorizationModal: React.FC<VoidAuthorizationModalProps> = ({
    isOpen,
    onClose,
    onAuthorized,
    itemsCount,
    voidTotal,
    itemsSummary
}) => {
    const { t } = useLanguage();
    const { activeSite } = useData();
    const [reasonCode, setReasonCode] = useState<OverrideReasonCode>('customer_walkout');

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={t('pos.zeroTrustVoidTitle')}
            size="md"
            mobileFullScreen={true}
        >
            <div className="space-y-4">
                {/* Warning Banner */}
                <div className="p-4 bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] rounded-2xl flex items-start gap-3">
                    <ShieldAlert size={20} className="text-[var(--theme-status-danger)] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                        <h4 className="text-xs font-bold text-[var(--theme-text-primary)]">
                            {t('pos.supervisoryApprovalRequired')}
                        </h4>
                        <p className="text-xs font-medium text-[var(--theme-status-danger-text)] leading-relaxed">
                            {t('pos.voidWarning', { count: itemsCount, amount: `${CURRENCY_SYMBOL} ${voidTotal.toLocaleString()}` })}
                        </p>
                    </div>
                </div>

                {/* Reason Code Dropdown */}
                {isOpen && <SupervisorApprovalForm siteId={activeSite?.id} type="cart_void"
                    reason={reasonCode} details={itemsSummary} value={voidTotal} submitLabel={t('pos.authorizeVoid')}
                    onCancel={onClose} onApproved={() => { onAuthorized(); onClose(); }}>
                <div className="space-y-1.5">
                    <label htmlFor="void-approval-reason" className="text-xs font-bold text-[var(--theme-text-secondary)]">
                        {t('pos.mandatoryReasonCode')}
                    </label>
                    <select id="void-approval-reason"
                        value={reasonCode}
                        onChange={(e) => setReasonCode(e.target.value as OverrideReasonCode)}
                        className="w-full px-3 py-2.5 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl text-xs text-[var(--theme-input-text)] font-semibold outline-none focus:border-[var(--theme-border-focus)] transition-colors"
                    >
                        {Object.entries(voidReasons).map(([code, label]) => (
                            <option key={code} value={code}>{t(`pos.${label}`)}</option>
                        ))}
                    </select>
                </div>

                </SupervisorApprovalForm>}
            </div>
        </Modal>
    );
};
