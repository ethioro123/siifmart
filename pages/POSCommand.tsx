import { dashboardWorkspaceClass } from '../components/dashboard/shared/DashboardLayout';
import '../styles/pos-command.css';
import '../styles/workspace-modals.css';
import { posCommandSurfaceClass } from '../components/pos-command/presentation';
import { PosManagerReview } from '../components/pos-command/review/PosManagerReview';
import { CounterReviewPanel } from '../components/pos-command/layout/CounterReviewPanel';
import React, { useState } from 'react';
import { Lock, ReceiptText, ShieldCheck, Users2, LayoutGrid } from 'lucide-react';
import Logo from '../components/Logo';
import { useLanguage } from '../contexts/LanguageContext';
import Protected from '../components/Protected';
import PinPad from '../components/pos/PinPad';
import { matchStaffPin } from '../utils/employeeIdGenerator';
import OnboardTalentModal from '../components/employees/OnboardTalentModal';
import NewHireHandoverBanner from '../components/employees/NewHireHandoverBanner';
import { isManagerialRole } from '../utils/roles';

// Components & Context
import { POSCommandProvider, usePOSCommand } from '../components/pos-command/POSCommandContext';
import { POSCommandModals } from '../components/pos-command/POSCommandModals';
import { POSCommandHeader } from '../components/pos-command/layout/POSCommandHeader';
import { DashboardKPIs } from '../components/pos-command/layout/DashboardKPIs';
import { ShiftReconciliationTable } from '../components/pos-command/layout/ShiftReconciliationTable';
import { OverrideVelocityWidget } from '../components/pos-command/layout/OverrideVelocityWidget';
import { SafeLedgerModal } from '../components/pos-command/modals/SafeLedgerModal';
import { POSCommandCharts } from '../components/pos-command/layout/POSCommandCharts';
import { RecentTransactions } from '../components/pos-command/layout/RecentTransactions';
import { WorkspaceModalDesignProvider } from '../components/Modal';
import { pos } from '../utils/translations/pos';
import { posCommand } from '../utils/translations/posCommand';
import { registerTranslationNamespace } from '../utils/translations/registry';

registerTranslationNamespace('pos', pos as Record<string, unknown>);
registerTranslationNamespace('posCommand', posCommand as Record<string, unknown>);

// External Existing Components Used inside the layout
import SiteRoster from '../components/SiteRoster';
import RosterManager from '../components/RosterManager';
import { StorePerformancePanel } from '../components/pos-command/StorePerformancePanel';
import { StoreOperatingResults } from '../components/store-financials/StoreOperatingResults';
import { StoreExpenseRequestForm } from '../components/store-financials/StoreExpenseRequestForm';
import { canViewStoreFinancials } from '../utils/storeFinancialRoles';

import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';

interface StoreControlsProps { embedded?: boolean }
const POSCommandContent: React.FC<StoreControlsProps> = ({ embedded = false }) => {
  const { t } = useLanguage();
  const { user } = useStore();
  const { activeSite } = useData();

  const {
    isLocked,
    setIsLocked,
    pin,
    setPin
  } = usePOSCommand();

  const [pinError, setPinError] = useState('');
  const [isSafeLedgerOpen, setIsSafeLedgerOpen] = useState(false);
  const [isOnboardModalOpen, setIsOnboardModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'audit' | 'roster' | 'performance' | 'all'>('overview');
  const canOnboard = isManagerialRole(user?.role) && ['store_manager', 'assistant_store_manager', 'shift_supervisor', 'group_ceo', 'country_managing_director', 'country_operations_director', 'regional_operations_manager'].includes(user?.role || '');

  const canSeePerformance = activeSite?.type === 'Store' && !!user && [
    'group_ceo', 'country_managing_director', 'country_operations_director', 'country_finance_director',
    'regional_operations_manager', 'regional_finance_manager', 'area_operations_manager',
    'store_manager', 'assistant_store_manager', 'shift_supervisor',
  ].includes(user.role);

  const handleUnlock = () => {
    const userPin = user?.code?.trim();
    if (!userPin || !matchStaffPin(userPin, pin.trim())) {
      setPinError(t('pos.invalidPin') || 'Invalid PIN. Enter your staff PIN.');
      setPin('');
      return;
    }
    setIsLocked(false);
    setPin('');
    setPinError('');
  };

  // Lock screen for the active POS session
  if (isLocked) {
    return (
      <div data-pos-command className="min-h-screen w-full flex items-center justify-center p-4 relative bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)] transition-colors duration-300">
        <div className="max-w-[400px] w-full bg-[var(--theme-bg-panel)] rounded-3xl p-8 sm:p-10 relative z-10 shadow-[var(--shadow-modal)] flex flex-col items-center">
          {/* Logo */}
          <div className="relative mb-6 select-none flex flex-col items-center gap-4">
            <Logo variant="stacked" size={28} />
            <div className="w-12 h-12 rounded-2xl bg-[var(--theme-bg-subtle)] flex items-center justify-center text-[var(--theme-text-primary)]">
              <Lock size={22} />
            </div>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--theme-text-primary)] mb-1">{t('pos.sessionLocked')}</h2>
          <p className="text-sm text-[var(--theme-text-secondary)] mb-8">{t('pos.enterPinToResume')}</p>
          <PinPad pin={pin} setPin={setPin} onEnter={handleUnlock} />
          {pinError && <p role="alert" className="text-[var(--theme-status-danger-text)] text-sm mt-4 font-semibold">{pinError}</p>}
        </div>
      </div>
    );
  }

  return (
    <div data-pos-command className="min-h-full w-full relative bg-[var(--theme-bg-app)] text-[var(--theme-text-primary)] transition-colors duration-300">
      <div className={dashboardWorkspaceClass}>

        {/* ===== TWO-TIER REORGANIZED HEADER & COMMAND TOOLBAR ===== */}
        <POSCommandHeader
          showIdentity={!embedded}
          canOnboard={canOnboard}
          onOpenSafeLedger={() => setIsSafeLedgerOpen(true)}
          onOpenOnboardTalent={() => setIsOnboardModalOpen(true)}
        />

        {/* ===== NEW RECRUIT CREDENTIAL HANDOVER ALERT ===== */}
        <NewHireHandoverBanner />

        {/* POS operating metrics */}
        <DashboardKPIs />

        {/* Dashboard section switcher + Manager Review */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="POS command panels" className="ui-segmented w-full sm:w-auto max-w-full no-scrollbar touch-manipulation">
            {[
              { id: 'overview', label: t('posCommand.tabOverview'), icon: ReceiptText },
              { id: 'audit', label: t('posCommand.tabAudit'), icon: ShieldCheck },
              { id: 'roster', label: t('posCommand.tabRoster'), icon: Users2 },
              ...(canSeePerformance ? [{ id: 'performance', label: t('posCommand.performanceTitle'), icon: ReceiptText }] : []),
              { id: 'all', label: t('posCommand.tabAll'), icon: LayoutGrid },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as 'overview' | 'audit' | 'roster' | 'performance' | 'all')}
                aria-pressed={activeTab === tab.id}
                className="ui-segment flex-1 sm:flex-initial touch-manipulation"
              >
                <tab.icon size={16} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
          <PosManagerReview />
        </div>

        {/* ===== PANEL CONTENT ===== */}

        {/* 1. Register & Sales Panel */}
        {(activeTab === 'overview' || activeTab === 'all') && (
          <div className="space-y-6">
            {activeTab === 'all' && (
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--theme-text-secondary)]">
                <ReceiptText size={16} aria-hidden="true" className="text-[var(--theme-text-secondary)]" />
                <span>{t('posCommand.tabOverviewHeader')}</span>
              </div>
            )}
            <div className="space-y-6">
              <POSCommandCharts />
              <RecentTransactions />
            </div>
          </div>
        )}

        {/* 2. Cash & Audit Control Panel */}
        {(activeTab === 'audit' || activeTab === 'all') && (
          <div className="space-y-6">
            {activeTab === 'all' && (
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--theme-text-secondary)]">
                <ShieldCheck size={16} aria-hidden="true" className="text-[var(--theme-text-secondary)]" />
                <span>{t('posCommand.tabAuditHeader')}</span>
              </div>
            )}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-7">
                <ShiftReconciliationTable />
              </div>
              <div className="xl:col-span-5 space-y-5">
                <CounterReviewPanel />
                <OverrideVelocityWidget />
              </div>
            </div>
          </div>
        )}

        {/* 3. Staff & Floor Roster Panel */}
        {(activeTab === 'roster' || activeTab === 'all') && (
          <div className="space-y-6">
            {activeTab === 'all' && (
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--theme-text-secondary)]">
                <Users2 size={16} aria-hidden="true" className="text-[var(--theme-text-secondary)]" />
                <span>{t('posCommand.tabRosterHeader')}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className={`${posCommandSurfaceClass} lg:col-span-6 relative overflow-hidden isolate`}>
                <SiteRoster layout="list" limit={6} highlightUser={user?.id} />
              </div>
              <div className={`${posCommandSurfaceClass} lg:col-span-6 relative overflow-hidden isolate`}>
                <RosterManager />
              </div>
            </div>
          </div>
        )}

        {canSeePerformance && activeSite && user && (activeTab === 'performance' || activeTab === 'all') && (
          <div className="space-y-4">
            {canViewStoreFinancials(user.role) && (activeSite.country === 'KE' || activeSite.country === 'ET') && (
              <StoreOperatingResults key={activeSite.id} siteId={activeSite.id} country={activeSite.country} userId={user.id} role={user.role} />
            )}
            {['store_manager', 'assistant_store_manager'].includes(user.role) && (activeSite.country === 'KE' || activeSite.country === 'ET') && (
              <StoreExpenseRequestForm key={activeSite.id} siteId={activeSite.id} country={activeSite.country} />
            )}
            <StorePerformancePanel site={activeSite} userId={user.id} onReview={() => setActiveTab('audit')} />
          </div>
        )}

        {/* All Modals */}
        <POSCommandModals />
        <SafeLedgerModal isOpen={isSafeLedgerOpen} onClose={() => setIsSafeLedgerOpen(false)} />
        <OnboardTalentModal isOpen={isOnboardModalOpen} onClose={() => setIsOnboardModalOpen(false)} />
      </div>
    </div>
  );
};

export const POSCommand: React.FC<StoreControlsProps> = ({ embedded = false }) => {
  return (
    <Protected permission="VIEW_POS_DASHBOARD">
      <POSCommandProvider>
        <WorkspaceModalDesignProvider value={true}>
          <POSCommandContent embedded={embedded} />
        </WorkspaceModalDesignProvider>
      </POSCommandProvider>
    </Protected>
  );
};

export default POSCommand;
