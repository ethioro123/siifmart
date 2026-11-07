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
function RegionalOperationsDetail() {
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

  const handleAuditLPIncidents = () => {
    if (overrideVelocityBreaches.length > 0) {
      setSelectedBreach(overrideVelocityBreaches[0]);
      setIsAuditModalOpen(true);
    }
    setActiveTab('loss_prevention');
    document.getElementById('regional-desk-panel')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleOpenProcurement = () => {
    setActiveTab('procurement');
    document.getElementById('regional-desk-panel')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleAuditBreach = (breach: OverrideVelocityBreach) => {
    setSelectedBreach(breach);
    setIsAuditModalOpen(true);
  };

  if (areaData.isAreaManager) return <AreaOperations data={areaData} />;
  if (summaryUnavailable || regionalListsUnavailable) return <div role="status" className="p-6 text-[var(--theme-text-primary)]">Regional operating data is loading or unavailable. Refresh to try again if it does not appear.</div>;

  const regionName = currentRegion?.name || regionCode || 'Territory';
  const countryName = getCountryProfile(activeCountry).name.split(' (')[0];

  return (
    <div className="space-y-6 w-full max-w-full p-2 sm:p-4 md:p-6 pb-24 animate-in fade-in duration-300">
      {/* Executive Inspection Banner (for CEO / Country Operations Director auditing the region) */}
      <RegionalAuditLensBanner
        isAuditInspection={isAuditInspection}
        sovereignRegions={sovereignRegions}
        regionCode={regionCode}
        regionName={regionName}
        navigate={navigate}
      />

      {/* Regional Command Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-accent)]">
              {regionCode}
            </span>
            <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded-md bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-[var(--theme-text-secondary)]">
              {countryName}
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--theme-text-primary)] mt-1.5">
            {regionName} Command
          </h1>
          <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
            Tactical store/warehouse health, intra-regional stock balance, autonomous procurement & LP audit
          </p>
        </div>

        {/* Regional snapshot */}
        <div className="flex flex-wrap items-center gap-2">
          <ProductApprovalInboxButton />
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] text-xs">
            <Activity className="w-4 h-4 text-[var(--theme-accent)]" aria-hidden="true" />
            <span className="font-mono font-bold text-[var(--theme-text-primary)]">
              {metrics.openRegistersCount} Tills Open
            </span>
          </div>
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] text-xs">
            <Building2 className="w-4 h-4 text-[var(--theme-accent)]" />
            <span className="font-mono font-bold text-[var(--theme-text-primary)]">
              {regionalSites.length} Facilities
            </span>
          </div>
        </div>
      </div>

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
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* Today Sales */}
        <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
          <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
            <span>Today Sales</span>
            <DollarSign className="w-4 h-4 text-[var(--theme-status-success)]" aria-hidden="true" />
          </div>
          <div className="text-lg font-bold font-mono text-[var(--theme-text-primary)] mt-2">
            {formatCompactNumber(metrics.todaySalesTotal, { currency: currencySymbol })}
          </div>
          <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
            {metrics.todaySalesCount} Transactions
          </p>
        </div>

        {/* Monthly Procurement Spend */}
        <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
          <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
            <span>Monthly PO Spend</span>
            <Truck className="w-4 h-4 text-[var(--theme-accent)]" />
          </div>
          <div className="text-lg font-bold font-mono text-[var(--theme-text-primary)] mt-2 truncate">
            {formatCompactNumber(metrics.monthlySpent, { currency: currencySymbol })}
          </div>
          <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
            Cap: {formatCompactNumber(metrics.monthlyBudget, { currency: currencySymbol })}
          </p>
        </div>

        {/* Workforce */}
        <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
          <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
            <span>Regional Staff</span>
            <Users className="w-4 h-4 text-[var(--theme-accent)]" aria-hidden="true" />
          </div>
          <div className="text-lg font-bold font-mono text-[var(--theme-text-primary)] mt-2">
            {regionalEmployees.length}
          </div>
          <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
            {metrics.pendingCandidateCount} Pending Sign-Off
          </p>
        </div>

        {/* Risk & LP Incidents */}
        <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)]">
          <div className="flex items-center justify-between text-xs text-[var(--theme-text-secondary)]">
            <span>Flagged Incidents</span>
            <ShieldAlert className="w-4 h-4 text-[var(--theme-status-warning)]" aria-hidden="true" />
          </div>
          <div className="text-lg font-bold font-mono text-[var(--theme-text-primary)] mt-2">
            {metrics.varianceShiftCount}
          </div>
          <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
            Till cash variances
          </p>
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
        onSelectTab={(tab: RegionalDeskTab) => setActiveTab(tab)}
      />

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

      {/* Desk Content */}
      <div id="regional-desk-panel" className="pt-2">
        {activeTab === 'facilities' && (
          <div className="space-y-6">
            <RegionalInventoryHealthDeck
              totalValue={inventoryMetrics.totalValue}
              lowStockCount={inventoryMetrics.lowStockCount}
              outOfStockCount={inventoryMetrics.outOfStockCount}
              optimalStockCount={inventoryMetrics.optimalStockCount}
              totalSKUs={inventoryMetrics.totalSKUs}
              currencySymbol={currencySymbol}
              onOpenTransfers={() => setActiveTab('transfers')}
              onOpenProcurement={() => setActiveTab('procurement')}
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

        {activeTab === 'transfers' && (
          <RegionalTransferDesk
            regionCode={regionCode}
            regionalSites={regionalSites}
            regionalEmployees={regionalEmployees}
            currencySymbol={currencySymbol}
          />
        )}

        {activeTab === 'procurement' && (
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
        )}

        {activeTab === 'workforce' && (
          <RegionalWorkforceDesk
            regionCode={regionCode}
            regionalEmployees={regionalEmployees}
            regionalSites={regionalSites}
            pendingCandidates={pendingCandidateTalent}
          />
        )}

        {activeTab === 'loss_prevention' && (
          <RegionalLPIncidentDeck
            regionCode={regionCode}
            regionalSites={regionalSites}
            varianceShifts={varianceShifts}
            discrepancyTransfers={discrepancyTransfers}
            currencySymbol={currencySymbol}
            overrideVelocityBreaches={overrideVelocityBreaches}
            onAuditBreach={handleAuditBreach}
          />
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
