import React, { useState, useEffect } from 'react';
import Modal from '../../Modal';
import { usePOSCommand } from '../POSCommandContext';
import { useData } from '../../../contexts/DataContext';
import { useLanguage } from '../../../contexts/LanguageContext';

// --- Subcomponents ---
import { ReceivingSummary } from './components/ReceivingSummary';
import { ReceivingForm } from './components/ReceivingForm';
import { ReceivingHistory } from './components/ReceivingHistory';
import { ReceivingPendingList } from './components/ReceivingPendingList';

export const ReceivingModal: React.FC = () => {
    const { t } = useLanguage();
    const { activeSite } = useData();

    const {
        isReceivingModalOpen,
        handleCloseReceivingModal,
        receivingSummary,
        selectedTransferForReceiving
    } = usePOSCommand();

    const [activeTab, setActiveTab2] = useState<'pending' | 'history'>('pending');

    // Allow external reset when modal closes
    useEffect(() => {
        if (!isReceivingModalOpen) setActiveTab2('pending');
    }, [isReceivingModalOpen]);

    // Auto-switch to history after a successful receipt is confirmed
    useEffect(() => {
        if (receivingSummary && !(receivingSummary as any).isHistory) {
            // When summary is dismissed, the next view should be history
            setActiveTab2('history');
        }
    }, [receivingSummary]);

    return (
        <Modal isOpen={isReceivingModalOpen} onClose={handleCloseReceivingModal} title={t('posCommand.receivingModalTitle')} size="xl" mobileFullScreen={true} surfaceStyle="soft">
            <div className="space-y-4 p-1 bg-transparent">
                {/* Tabs */}
                {!receivingSummary && !selectedTransferForReceiving && (
                    <div role="group" aria-label={t('posCommand.receivingModalTitle')} className="ui-segmented mb-4 touch-manipulation">
                        <button
                            type="button"
                            onClick={() => setActiveTab2('pending')}
                            aria-pressed={activeTab === 'pending'}
                            className="ui-segment flex-1 touch-manipulation"
                        >
                            {t('posCommand.pendingTab')}{activeSite?.name ? ` (${activeSite.name.trim()})` : ''}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab2('history')}
                            aria-pressed={activeTab === 'history'}
                            className="ui-segment flex-1 touch-manipulation"
                        >
                            {t('posCommand.historyTab')}
                        </button>
                    </div>
                )}

                {/* 1. Receiving Summary View */}
                {receivingSummary && <ReceivingSummary />}

                {/* 2. Pending Active Shipment Form View */}
                {!receivingSummary && selectedTransferForReceiving && <ReceivingForm />}

                {/* 3. Transaction lists */}
                {!receivingSummary && !selectedTransferForReceiving && (
                    activeTab === 'history' ? (
                        <ReceivingHistory />
                    ) : (
                        <ReceivingPendingList />
                    )
                )}
            </div>
        </Modal>
    );
};
export default ReceivingModal;
