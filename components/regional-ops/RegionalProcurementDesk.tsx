import React, { useState, useMemo } from 'react';
import {
  FileText, CheckCircle2, AlertTriangle, ShieldAlert,
  ArrowUpRight, Clock, ShieldCheck, DollarSign, Receipt
} from 'lucide-react';
import type { PurchaseOrder, Region, ExpenseRecord } from '../../types';
import { formatCompactNumber } from '../../utils/formatting';
import { formatPONumber } from '../../utils/jobIdFormatter';
import { usePurchaseOrderMutations } from '../../hooks/usePurchaseOrderMutations';
import { useRegionalExpenseRequests } from '../../hooks/useRegionalExpenseRequests';
import { normalizeCountryCode } from '../../utils/siteIdGenerator';
import { useStore } from '../../contexts/CentralStore';
import { useData } from '../../contexts/DataContext';
import { getPoApprovalPolicy } from '../../utils/poApprovalPolicy';
import { logger } from '../../utils/logger';

interface RegionalProcurementDeskProps {
  currentRegion: Region | null;
  pendingAutonomousPOs: PurchaseOrder[];
  pendingEscalatedPOs: PurchaseOrder[];
  monthlySpent: number;
  monthlyBudget: number;
  budgetPercent: number;
  isOverBudget: boolean;
  isNearCap: boolean;
  autonomousLimit: number;
  currencySymbol: string;
}

export const RegionalProcurementDesk: React.FC<RegionalProcurementDeskProps> = ({
  currentRegion,
  pendingAutonomousPOs,
  pendingEscalatedPOs,
  monthlySpent,
  monthlyBudget,
  budgetPercent,
  isOverBudget,
  isNearCap,
  autonomousLimit,
  currencySymbol
}) => {
  const { user } = useStore();
  const { addNotification, sites, regions } = useData();
  const { approvePOMutation } = usePurchaseOrderMutations();
  const [activeTab, setActiveTab] = useState<'autonomous' | 'escalated' | 'expenses'>('autonomous');
  const [expensePage, setExpensePage] = useState(1);
  const countryCode = normalizeCountryCode(currentRegion?.country || 'ET');
  const regionalSiteIds = useMemo(() => sites
    .filter(site => (site.region_code || site.regionCode) === currentRegion?.code && normalizeCountryCode(site.country) === countryCode)
    .map(site => site.id), [sites, currentRegion?.code, countryCode]);
  const { list: expenseList, approve: approveExpense } = useRegionalExpenseRequests({
    actorId: user?.id || '', actorName: user?.name || '', role: user?.role || '',
    countryCode, regionCode: currentRegion?.code || '', siteIds: regionalSiteIds
  }, expensePage, Boolean(currentRegion));
  const pendingExpenses = expenseList.data?.data || [];
  const expenseCount = expenseList.data?.count || 0;

  const autonomousExpenseLimit = Number(currentRegion?.autonomous_expense_limit ?? 0);
  const canApprovePettyCash = Boolean(
    user?.role && [
      'group_ceo',
      'country_managing_director',
      'country_finance_director',
      'regional_operations_manager',
      'regional_finance_manager'
    ].includes(user.role)
  );

  const handleApproveExpense = async (expense: ExpenseRecord) => {
    try {
      await approveExpense.mutateAsync(expense.id);
      addNotification?.('success', `Expense of ${formatCompactNumber(expense.amount, { currency: currencySymbol })} approved.`);
    } catch (err) {
      logger.error('RegionalProcurementDesk', 'Failed to approve expense', err);
      addNotification?.('alert', err instanceof Error ? err.message : 'Approval failed');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & SOP Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--theme-text-primary)]">
            Autonomous Procurement Desk (SOP-MGT-020)
          </h3>
          <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
            Regional authority up to {formatCompactNumber(autonomousLimit, { currency: currencySymbol })} per PO. Above this limit, Country Finance clearance and country leadership approval are required. Orders above the country limit require Group Executive sign-off.
          </p>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)]">
          <button
            type="button"
            onClick={() => setActiveTab('autonomous')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
              activeTab === 'autonomous'
                ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            Autonomous Sign-Off ({pendingAutonomousPOs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('escalated')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
              activeTab === 'escalated'
                ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            Country / group review ({pendingEscalatedPOs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('expenses')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
              activeTab === 'expenses'
                ? 'bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)] shadow-sm'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
            }`}
          >
            Store Petty Cash ({expenseCount})
          </button>
        </div>
      </div>

      {/* Monthly Budget Guardrail Card */}
      <div className="p-4 rounded-2xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] space-y-3">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[var(--theme-accent)]" />
            <span className="font-semibold text-[var(--theme-text-primary)]">
              Regional Procurement Budget Ceiling
            </span>
          </div>
          <span className="font-mono font-bold text-[var(--theme-text-primary)]">
            {formatCompactNumber(monthlySpent, { currency: currencySymbol })}
            {monthlyBudget > 0 && (
              <span className="text-[var(--theme-text-secondary)] font-normal">
                {' '}/ {formatCompactNumber(monthlyBudget, { currency: currencySymbol })} ({budgetPercent}%)
              </span>
            )}
          </span>
        </div>

        {monthlyBudget > 0 ? (
          <div className="w-full bg-[var(--theme-border)] h-2 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isOverBudget
                  ? 'bg-[var(--theme-status-danger-bg)]'
                  : isNearCap
                    ? 'bg-[var(--theme-status-warning-bg)]'
                    : 'bg-[var(--theme-accent)]'
              }`}
              style={{ width: `${budgetPercent}%` }}
            />
          </div>
        ) : (
          <p className="text-[11px] text-[var(--theme-text-secondary)]">
            Dynamic monthly procurement ceiling currently active.
          </p>
        )}

        {/* Warning Banner if Near or Over Budget */}
        {isOverBudget && (
          <div className="p-3 rounded-xl bg-[var(--theme-status-danger-bg)] border border-[var(--theme-status-danger-border)] text-[var(--theme-status-danger-text)] text-[var(--theme-status-danger-text)] text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              <strong>Budget Exceeded:</strong> Regional monthly procurement ceiling has been surpassed. Review new purchase orders against the configured approval policy.
            </span>
          </div>
        )}

        {isNearCap && !isOverBudget && (
          <div className="p-3 rounded-xl bg-[var(--theme-status-warning-bg)] border border-[var(--theme-status-warning-border)] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Budget Alert:</strong> Territory spend has reached {budgetPercent}% of monthly ceiling. Exercise caution on non-critical replenishment.
            </span>
          </div>
        )}
      </div>

      {/* PO Lists */}
      {activeTab === 'autonomous' ? (
        pendingAutonomousPOs.length === 0 ? (
          <div className="p-8 text-center bg-[var(--theme-bg-card)] rounded-2xl border border-[var(--theme-border)]">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--theme-status-success-text)] opacity-60 mb-3" />
            <h4 className="text-sm font-semibold text-[var(--theme-text-primary)]">
              No Pending Autonomous POs
            </h4>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
              No pending purchase orders within the loaded list. Regional limit: {formatCompactNumber(autonomousLimit, { currency: currencySymbol })}.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingAutonomousPOs.map(po => (
              <div
                key={po.id}
                className="p-4 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] hover:border-[var(--theme-accent)] transition-all duration-200 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--theme-text-primary)]">
                      {formatPONumber(po)}
                    </span>
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] border border-[var(--theme-status-success-border)]">
                      SOP-MGT-020 Autonomous
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[var(--theme-text-secondary)] mt-1">
                    <span className="font-medium text-[var(--theme-text-primary)]">{po.supplierName}</span>
                    <span>•</span>
                    <span>{po.itemsCount || po.lineItems?.length || 0} line items</span>
                    <span>•</span>
                    <span>Created {po.date || po.createdAt?.split('T')[0]}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end md:self-center">
                  <span className="font-mono font-bold text-sm text-[var(--theme-text-primary)]">
                    {formatCompactNumber(po.totalAmount, { currency: currencySymbol })}
                  </span>
                  {(() => {
                    const policy = getPoApprovalPolicy({
                      po,
                      role: user?.role,
                      actorName: user?.name,
                      actorRegionCode: user?.regionCode || user?.region_code || currentRegion?.code,
                      regions,
                      sites
                    });
                    if (policy.isCreator && user?.role !== 'group_ceo') {
                      return (
                        <span className="text-xs text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] font-semibold flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Created by You — Dual Control Required
                        </span>
                      );
                    }
                    if (!policy.canApprove) {
                      return (
                        <span className="text-xs text-[var(--theme-text-secondary)] font-medium flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Awaiting Procurement Lead
                        </span>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() => approvePOMutation.mutate(po)}
                        disabled={approvePOMutation.isPending}
                        className="px-3.5 py-1.5 rounded-lg bg-[var(--theme-accent)] hover:opacity-90 disabled:opacity-50 text-[var(--theme-text-primary)] text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve PO</span>
                      </button>
                    );
                  })()}
                </div>
              </div>
            ))}
          </div>
        )
      ) : activeTab === 'escalated' ? (
        pendingEscalatedPOs.length === 0 ? (
          <div className="p-8 text-center bg-[var(--theme-bg-card)] rounded-2xl border border-[var(--theme-border)]">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--theme-status-success-text)] opacity-60 mb-3" />
            <h4 className="text-sm font-semibold text-[var(--theme-text-primary)]">
              No Escalated POs
            </h4>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
              No escalated purchase orders in the loaded list.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingEscalatedPOs.map(po => (
              <div
                key={po.id}
                className="p-4 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] flex flex-col md:flex-row md:items-center justify-between gap-3 opacity-90"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--theme-text-primary)]">
                      {formatPONumber(po)}
                    </span>
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] text-[var(--theme-accent)] border border-[var(--theme-border-accent)]">
                      Escalated for country / group review
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[var(--theme-text-secondary)] mt-1">
                    <span className="font-medium text-[var(--theme-text-primary)]">{po.supplierName}</span>
                    <span>•</span>
                    <span className="text-[var(--theme-status-danger-text)]">
                      Exceeds {formatCompactNumber(autonomousLimit, { currency: currencySymbol })} limit
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end md:self-center">
                  <span className="font-mono font-bold text-sm text-[var(--theme-text-primary)]">
                    {formatCompactNumber(po.totalAmount, { currency: currencySymbol })}
                  </span>
                  <span className="text-xs text-[var(--theme-text-secondary)] flex items-center gap-1 font-medium">
                    <Clock className="w-3.5 h-3.5" />
                    Pending CEO / Operations Review
                  </span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* Store Petty Cash & Expenses Tab */
        expenseList.isPending ? (
          <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)] animate-pulse">
            Loading store petty cash requests...
          </div>
        ) : expenseList.isError ? (
          <div role="alert" className="p-8 text-center text-xs text-[var(--theme-status-danger-text)]">Regional expenses could not be loaded. Refresh to try again.</div>
        ) : pendingExpenses.length === 0 ? (
          <div className="p-8 text-center bg-[var(--theme-bg-card)] rounded-2xl border border-[var(--theme-border)]">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--theme-status-success-text)] opacity-60 mb-3" />
            <h4 className="text-sm font-semibold text-[var(--theme-text-primary)]">
              No Pending Petty Cash Requests
            </h4>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
              No pending requests in this region.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-[var(--theme-text-secondary)]">Showing page {expensePage} of {Math.max(1, Math.ceil(expenseCount / 25))} pending requests</p>
            {pendingExpenses.map(expense => {
              const site = sites.find(s => s.id === expense.siteId);
              const isAutonomous = autonomousExpenseLimit > 0 && !expense.requiresHqApproval;

              return (
                <div
                  key={expense.id}
                  className="p-4 rounded-xl bg-[var(--theme-bg-card)] border border-[var(--theme-border)] hover:border-[var(--theme-accent)] transition-all flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--theme-text-primary)]">
                        {expense.description || `${expense.category} Expense`}
                      </span>
                      <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-md border ${
                        isAutonomous
                          ? 'bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] text-[var(--theme-status-info-text)] border-[var(--theme-status-info-border)]'
                          : 'bg-[var(--theme-accent-muted)] text-[var(--theme-accent)] text-[var(--theme-accent)] border-[var(--theme-border-accent)]'
                      }`}>
                        {isAutonomous ? 'Regional Sign-Off' : 'Escalated Approval'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--theme-text-secondary)] mt-1">
                      <span className="font-medium text-[var(--theme-text-primary)]">{site?.name || 'Local Facility'}</span>
                      <span>•</span>
                      <span>{expense.category}</span>
                      <span>•</span>
                      <span>Requested by {expense.createdByName || 'Store Manager'}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end md:self-center">
                    <div className="text-right">
                      <span className="font-mono font-bold text-sm text-[var(--theme-text-primary)]">
                        {formatCompactNumber(expense.amount, { currency: currencySymbol })}
                      </span>
                      <p className="text-[10px] text-[var(--theme-text-secondary)]">Store Expense</p>
                    </div>

                    {isAutonomous ? (
                      canApprovePettyCash ? (
                        <button
                          type="button"
                          onClick={() => handleApproveExpense(expense)}
                          disabled={approveExpense.isPending}
                          className="px-3.5 py-1.5 rounded-lg bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Authorize Petty Cash</span>
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--theme-text-secondary)] font-medium flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Awaiting Regional Finance / Ops
                        </span>
                      )
                    ) : (
                      <span className="text-xs text-[var(--theme-accent)] text-[var(--theme-accent)] font-semibold flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Exceeds regional limit ({formatCompactNumber(autonomousExpenseLimit, { currency: currencySymbol })})
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {expenseCount > 25 && <div className="flex gap-2 justify-end">
              <button type="button" disabled={expensePage === 1} onClick={() => setExpensePage(page => page - 1)} className="min-h-11 px-3 rounded-lg border border-[var(--theme-border)] disabled:opacity-50">Previous</button>
              <button type="button" disabled={expensePage * 25 >= expenseCount} onClick={() => setExpensePage(page => page + 1)} className="min-h-11 px-3 rounded-lg border border-[var(--theme-border)] disabled:opacity-50">Next</button>
            </div>}
          </div>
        )
      )}
    </div>
  );
};
