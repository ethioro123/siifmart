import { dashboardPanelClass } from '../components/dashboard/shared/DashboardLayout';
import { DashboardHeader, dashboardWorkspaceClass } from '../components/dashboard/shared/DashboardLayout';
import { DASHBOARD_NAMES } from '../utils/dashboardPresentation';
import { TerritoryOverview } from '../components/regional-ops/TerritoryOverview';
import { isCountryOverviewRole, isTerritoryOverviewRole } from '../utils/territoryOverview';
import { useSearchParams } from 'react-router-dom';
import { ProductApprovalInboxButton } from '../components/approvals/ProductApprovalInboxButton';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Store, ArrowRightLeft, Truck, Users, ShieldAlert,
  Building2, ArrowLeft, Activity, DollarSign, CreditCard
} from 'lucide-react';
import { useRegionalOperationsData } from '../hooks/useRegionalOperationsData';
import { useStore } from '../contexts/CentralStore';
import { formatCompactNumber } from '../utils/formatting';
import { getCountryProfile } from '../utils/localization';

// 5 Purpose-Built Regional Desks + Leaderboard + Strategic Decks
import { TerritoryFacilityGrid } from '../components/regional-ops/TerritoryFacilityGrid';
import { RegionalTransferDesk } from '../components/regional-ops/RegionalTransferDesk';
import { RegionalProcurementDesk } from '../components/regional-ops/RegionalProcurementDesk';
import { RegionalWorkforceDesk } from '../components/regional-ops/RegionalWorkforceDesk';
import { RegionalLPIncidentDeck } from '../components/regional-ops/RegionalLPIncidentDeck';
import { RegionalOperationalDigest } from '../components/regional-ops/RegionalOperationalDigest';
import { RegionalInventoryHealthDeck } from '../components/regional-ops/RegionalInventoryHealthDeck';
import { RegionalVelocityDeck } from '../components/regional-ops/RegionalVelocityDeck';
import { RegionalAuditLensBanner } from '../components/regional-ops/RegionalAuditLensBanner';
import { RegionalOperationsAlertBanners } from '../components/regional-ops/RegionalOperationsAlertBanners';
import { AuditLPIncidentModal } from '../components/regional-ops/AuditLPIncidentModal';
import type { OverrideVelocityBreach } from '../hooks/useRegionalOperationsData';
import AreaOperations from './AreaOperations';

type RegionalDeskTab = 'facilities' | 'transfers' | 'procurement' | 'workforce' | 'loss_prevention';

function getDefaultRegionalDeskTab(role?: string): RegionalDeskTab {
  switch (role) {
    case 'regional_hr_manager':
    case 'hr_generalist':
    case 'talent_recruiter':
    case 'training_coordinator':
      return 'workforce';
    case 'regional_procurement_manager':
    case 'vendor_relations_manager':
    case 'buyer':
      return 'procurement';
    case 'regional_logistics_manager':
    case 'regional_supply_chain_manager':
      return 'transfers';
    case 'regional_security_manager':
    case 'regional_compliance_manager':
    case 'store_operations_auditor':
      return 'loss_prevention';
    default:
      return 'facilities';
  }
}

export default function RegionalOperations() {
  const { user } = useStore();
  const [params] = useSearchParams();
  const detailedDesk = params.has('desk') && (!isCountryOverviewRole(user?.role) || params.has('regionCode'));
  return isTerritoryOverviewRole(user?.role) && !detailedDesk
    ? <TerritoryOverview /> : <RegionalOperationsDetail />;
}
export function RegionalOperationsInline() { return <RegionalOperationsDetail embedded />; }
function RegionalOperationsDetail({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const { user } = useStore();
  const [activeTab, setActiveTab] = useState<RegionalDeskTab>(() => getDefaultRegionalDeskTab(user?.role));
  const [selectedBreach, setSelectedBreach] = useState<OverrideVelocityBreach | null>(null);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);
  const areaData = useRegionalOperationsData();

  const {
    regionCode,
    currentRegion,
    sovereignRegions,
    isAuditInspection,
    activeCountry,
    currencySymbol,
    regionalSites,
    siteCounts,
    regionalEmployees,
    regionalOrders,
    regionalTransfers,
    inventoryMetrics,
    fulfillmentMetrics,
    sitePerformance,
    metrics,
    pendingAutonomousPOs,
    pendingEscalatedPOs,
    pendingCandidateTalent,
    varianceShifts,
    discrepancyTransfers,
    overrideVelocityBreaches,
    summaryRows,
    summaryUnavailable,
    regionalListsUnavailable
  } = areaData;

  const openDesk = (tab: RegionalDeskTab) => {
    setActiveTab(tab);
    const target = embedded ? `regional-desk-${tab}` : 'regional-desk-panel';
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(target)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const handleAuditLPIncidents = () => {
    if (overrideVelocityBreaches.length > 0) {
      setSelectedBreach(overrideVelocityBreaches[0]);
      setIsAuditModalOpen(true);
    }
    openDesk('loss_prevention');
  };

  const handleOpenProcurement = () => {
    openDesk('procurement');
  };

  const handleAuditBreach = (breach: OverrideVelocityBreach) => {
    setSelectedBreach(breach);
    setIsAuditModalOpen(true);
  };

  if (areaData.isAreaManager) return <AreaOperations data={areaData} embedded={embedded} />;
  if (summaryUnavailable || regionalListsUnavailable) return <div role="status" className="p-6 text-[var(--theme-text-primary)]">Regional operating data is loading or unavailable. Refresh to try again if it does not appear.</div>;

  const regionName = currentRegion?.name || regionCode || 'Territory';
  const countryName = getCountryProfile(activeCountry).name.split(' (')[0];

  return (
    <div className={dashboardWorkspaceClass}>
      {/* Executive Inspection Banner (for CEO / Country Operations Director auditing the region) */}
      <RegionalAuditLensBanner
        isAuditInspection={isAuditInspection}
        sovereignRegions={sovereignRegions}
        regionCode={regionCode}
        regionName={regionName}
        navigate={navigate}
      />

      {!embedded && <DashboardHeader title={DASHBOARD_NAMES.dashboard} description={`${regionName} · ${regionCode} · ${countryName}`} actions={<><ProductApprovalInboxButton /><span className="text-sm text-[var(--theme-text-secondary)]">{metrics.openRegistersCount} Tills Open · {regionalSites.length} Facilities</span></>} />}

      {/* Autonomous Purchase Order Alert Banner & Override Velocity Breach Warning Banner */}
      <RegionalOperationsAlertBanners
        pendingAutonomousPOCount={metrics.pendingAutonomousPOCount}
        autonomousLimit={metrics.autonomousLimit}
        currencySymbol={currencySymbol}
        onOpenProcurement={handleOpenProcurement}
        overrideVelocityBreaches={overrideVelocityBreaches}
        onAuditLPIncidents={handleAuditLPIncidents}
      />

      {/* Macro Regional Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Today Sales */}
        <div className={`${dashboardPanelClass} flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">Today Sales</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-status-success)] flex items-center justify-center shrink-0">
              <DollarSign size={16} aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">
              {formatCompactNumber(metrics.todaySalesTotal, { currency: currencySymbol })}
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
              {metrics.todaySalesCount} Transactions
            </p>
          </div>
        </div>

        {/* Monthly Procurement Spend */}
        <div className={`${dashboardPanelClass} flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">Monthly PO Spend</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-accent)] flex items-center justify-center shrink-0">
              <Truck size={16} aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)] truncate">
              {formatCompactNumber(metrics.monthlySpent, { currency: currencySymbol })}
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
              Cap: {formatCompactNumber(metrics.monthlyBudget, { currency: currencySymbol })}
            </p>
          </div>
        </div>

        {/* Workforce */}
        <div className={`${dashboardPanelClass} flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">Regional Staff</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-accent)] flex items-center justify-center shrink-0">
              <Users size={16} aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">
              {regionalEmployees.length}
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
              {metrics.pendingCandidateCount} Pending Sign-Off
            </p>
          </div>
        </div>

        {/* Risk & LP Incidents */}
        <div className={`${dashboardPanelClass} flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <span className="text-xs sm:text-sm font-medium text-[var(--theme-text-secondary)] tracking-tight">Flagged Incidents</span>
            <div className="w-8 h-8 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-status-warning)] flex items-center justify-center shrink-0">
              <ShieldAlert size={16} aria-hidden="true" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl sm:text-3xl font-mono font-semibold tracking-tight tabular-nums text-[var(--theme-text-primary)]">
              {metrics.varianceShiftCount}
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
              Till cash variances
            </p>
          </div>
        </div>
      </div>

      {/* Tactical Operational Alert Digest (Scoped to Territory) */}
      <RegionalOperationalDigest
        lowStockCount={inventoryMetrics.lowStockCount}
        outOfStockCount={inventoryMetrics.outOfStockCount}
        pendingInboundShipments={fulfillmentMetrics.pendingInboundShipments}
        pendingPicks={fulfillmentMetrics.pendingPicks}
        inProgressPacks={fulfillmentMetrics.inProgressPacks}
        activeStaffCount={summaryRows.reduce((sum, row) => sum + row.staff_count, 0)}
        onSelectTab={openDesk}
      />

      {!embedded && <>
      {/* 5 Desks Navigation Tabs */}
      <div role="group" aria-label="Regional operations desks" className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] overflow-x-auto custom-scrollbar">
        <button
          type="button"
          aria-pressed={activeTab === 'facilities'}
          aria-controls="regional-desk-panel"
          onClick={() => setActiveTab('facilities')}
          className={`min-h-11 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
            activeTab === 'facilities'
              ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          <Store className="w-4 h-4" />
          <span>Facility Grid ({siteCounts.total})</span>
        </button>

        <button
          type="button"
          aria-pressed={activeTab === 'transfers'}
          aria-controls="regional-desk-panel"
          onClick={() => setActiveTab('transfers')}
          className={`min-h-11 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
            activeTab === 'transfers'
              ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          <span>Stock Dispatcher</span>
        </button>

        <button
          type="button"
          aria-pressed={activeTab === 'procurement'}
          aria-controls="regional-desk-panel"
          onClick={() => setActiveTab('procurement')}
          className={`min-h-11 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
            activeTab === 'procurement'
              ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Autonomous POs ({metrics.pendingAutonomousPOCount})</span>
        </button>

        <button
          type="button"
          aria-pressed={activeTab === 'workforce'}
          aria-controls="regional-desk-panel"
          onClick={() => setActiveTab('workforce')}
          className={`min-h-11 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
            activeTab === 'workforce'
              ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Workforce Allocation ({metrics.pendingCandidateCount})</span>
        </button>

        <button
          type="button"
          aria-pressed={activeTab === 'loss_prevention'}
          aria-controls="regional-desk-panel"
          onClick={() => setActiveTab('loss_prevention')}
          className={`min-h-11 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] ${
            activeTab === 'loss_prevention'
              ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Loss Prevention ({metrics.varianceShiftCount})</span>
        </button>
      </div>

      </>}
      {/* Desk Content */}
      <div id="regional-desk-panel" className="pt-2">
        {(embedded || activeTab === 'facilities') && (
          <div id="regional-desk-facilities" className="space-y-6">
            <RegionalInventoryHealthDeck
              totalValue={inventoryMetrics.totalValue}
              lowStockCount={inventoryMetrics.lowStockCount}
              outOfStockCount={inventoryMetrics.outOfStockCount}
              optimalStockCount={inventoryMetrics.optimalStockCount}
              totalSKUs={inventoryMetrics.totalSKUs}
              currencySymbol={currencySymbol}
              onOpenTransfers={() => openDesk('transfers')}
              onOpenProcurement={() => openDesk('procurement')}
            />
            <RegionalVelocityDeck
              sitePerformance={sitePerformance}
              currencySymbol={currencySymbol}
            />
            <TerritoryFacilityGrid
              sites={regionalSites}
              summaryRows={summaryRows}
              currencySymbol={currencySymbol}
            />
          </div>
        )}

        {(embedded || activeTab === 'transfers') && (
          <section id="regional-desk-transfers">
          <RegionalTransferDesk
            regionCode={regionCode}
            regionalSites={regionalSites}
            regionalEmployees={regionalEmployees}
            currencySymbol={currencySymbol}
          />
          </section>
        )}

        {(embedded || activeTab === 'procurement') && (
          <section id="regional-desk-procurement">
          <RegionalProcurementDesk
            currentRegion={currentRegion}
            pendingAutonomousPOs={pendingAutonomousPOs}
            pendingEscalatedPOs={pendingEscalatedPOs}
            monthlySpent={metrics.monthlySpent}
            monthlyBudget={metrics.monthlyBudget}
            budgetPercent={metrics.budgetPercent}
            isOverBudget={metrics.isOverBudget}
            isNearCap={metrics.isNearCap}
            autonomousLimit={metrics.autonomousLimit}
            currencySymbol={currencySymbol}
          />
          </section>
        )}

        {(embedded || activeTab === 'workforce') && (
          <section id="regional-desk-workforce">
          <RegionalWorkforceDesk
            regionCode={regionCode}
            regionalEmployees={regionalEmployees}
            regionalSites={regionalSites}
            pendingCandidates={pendingCandidateTalent}
          />
          </section>
        )}

        {(embedded || activeTab === 'loss_prevention') && (
          <section id="regional-desk-loss_prevention">
          <RegionalLPIncidentDeck
            regionCode={regionCode}
            regionalSites={regionalSites}
            varianceShifts={varianceShifts}
            discrepancyTransfers={discrepancyTransfers}
            currencySymbol={currencySymbol}
            overrideVelocityBreaches={overrideVelocityBreaches}
            onAuditBreach={handleAuditBreach}
          />
          </section>
        )}
      </div>

      {/* Audit LP Incident Modal */}
      <AuditLPIncidentModal
        isOpen={isAuditModalOpen}
        onClose={() => setIsAuditModalOpen(false)}
        breach={selectedBreach}
        regionCode={regionCode}
        regionalShifts={areaData.regionalShifts || []}
        regionalEmployees={regionalEmployees}
        currencySymbol={currencySymbol}
      />
    </div>
  );
}
