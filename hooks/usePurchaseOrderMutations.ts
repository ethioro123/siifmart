import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { purchaseOrdersService } from '../services/purchase-orders.service';
import { suppliersService } from '../services/suppliers.service';
import { systemLogsService } from '../services/system-logs.service';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import { logger } from '../utils/logger';
import { isProcurementReceivingSite } from '../utils/procurementDestination';
import { formatPONumber } from '../utils/jobIdFormatter';
import type { POItem, PurchaseOrder } from '../types';
import type { POApprovalReasonCode, PORejectionReasonCode } from '../types/procurement-zero-trust';

interface PurchaseOrderQueryParams {
  countryCode?: string;
  siteIds?: string[];
  status?: string;
  supplierId?: string;
  search?: string;
  sort?: string;
  page?: number;
  limit?: number;
  enabled?: boolean;
}

export interface ProcurementMetricsQueryParams {
  startDate?: string;
  endDate?: string;
  countryCode: string;
  enabled?: boolean;
}

export interface ProcurementSuppliersQueryParams {
  countryCode: string;
  page: number;
  limit?: number;
  enabled?: boolean;
}

export function mapPoSortToQuery(sort?: string): { sortBy: string; sortDir: 'asc' | 'desc' } {
  switch (sort) {
    case 'dateAsc':
      return { sortBy: 'created_at', sortDir: 'asc' };
    case 'amountDesc':
      return { sortBy: 'total_amount', sortDir: 'desc' };
    case 'amountAsc':
      return { sortBy: 'total_amount', sortDir: 'asc' };
    case 'priority':
      return { sortBy: 'priority', sortDir: 'asc' };
    case 'dateDesc':
    default:
      return { sortBy: 'created_at', sortDir: 'desc' };
  }
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function usePurchaseOrdersQuery(params: PurchaseOrderQueryParams) {
  const { effectiveCountry, sites } = useData();
  const country = params.countryCode || effectiveCountry || 'ET';
  const siteIds = params.siteIds || (sites && sites.length > 0 ? sites.filter(s => (s.country || 'ET') === country).map(s => s.id) : undefined);
  const limit = params.limit || 20;
  const page = params.page || 1;
  const offset = (page - 1) * limit;
  const { sortBy, sortDir } = mapPoSortToQuery(params.sort);

  return useQuery({
    queryKey: ['purchase_orders', country, siteIds ? siteIds.join(',') : '', params.status, params.supplierId, params.search, sortBy, sortDir, page, limit],
    queryFn: async () => {
      const filters = {
        status: params.status && params.status !== 'All' ? params.status : undefined,
        supplierId: params.supplierId && params.supplierId !== 'All' ? params.supplierId : undefined,
        search: params.search,
        sortBy,
        sortDir,
        countryCode: country,
        siteIds,
        isRequest: false
      };
      return await purchaseOrdersService.getAll(undefined, limit, offset, filters);
    },
    enabled: params.enabled ?? true,
    staleTime: 30 * 1000,
  });
}

export function useProcurementMetricsQuery(params: ProcurementMetricsQueryParams) {
  return useQuery({
    queryKey: ['procurement_metrics', params.countryCode, params.startDate, params.endDate],
    queryFn: () => purchaseOrdersService.getMetrics(undefined, {
      startDate: params.startDate,
      endDate: params.endDate,
      countryCode: params.countryCode,
    }),
    enabled: (params.enabled ?? true) && Boolean(params.countryCode),
    staleTime: 30 * 1000,
  });
}

export function useProcurementSuppliersQuery(params: ProcurementSuppliersQueryParams) {
  const limit = params.limit || 20;
  const offset = (Math.max(1, params.page) - 1) * limit;

  return useQuery({
    queryKey: ['procurement_suppliers', params.countryCode, params.page, limit],
    queryFn: () => suppliersService.getAll(limit, offset, params.countryCode),
    enabled: (params.enabled ?? true) && Boolean(params.countryCode),
    staleTime: 30 * 1000,
  });
}

export function usePurchaseOrderMutations() {
  const queryClient = useQueryClient();
  const { user, showToast } = useStore();
  const { logSystemEvent, sites } = useData();

  const invalidatePoQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['purchase_orders'] });
    queryClient.invalidateQueries({ queryKey: ['procurement_metrics'] });
  };

  const approvePOMutation = useMutation({
    mutationFn: async (po: PurchaseOrder) => {
      if (!user?.id || !user.role) throw new Error('Signed-in approver identity is required.');
      const approvedBy = user.name || user.email || 'Authorized Executive';

      const updated = await purchaseOrdersService.approve({
        poId: po.id,
        approverId: user.id,
        approverName: approvedBy,
        approverRole: user.role,
        reasonCode: 'STANDARD_REPLENISHMENT',
        notes: 'Quick list approval'
      });

      logSystemEvent('PO_APPROVED', `Approved PO ${formatPONumber(po)}`, approvedBy, 'Procurement');
      return updated;
    },
    onSuccess: (po) => {
      invalidatePoQueries();
      if (po) showToast(`PO ${formatPONumber(po)} Approved`, 'success');
    },
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'Approve failed', error);
      showToast(getErrorMessage(error, 'Failed to approve PO'), 'error');
    }
  });

  const approveWithReasonMutation = useMutation({
    mutationFn: async (params: {
      po: PurchaseOrder;
      reasonCode: POApprovalReasonCode;
      notes?: string;
      approverCountry?: string;
    }) => {
      if (!user?.id || !user.role) throw new Error('Signed-in approver identity is required.');
      const approverName = user.name || 'Authorized Manager';
      const updated = await purchaseOrdersService.approve({
        poId: params.po.id,
        approverId: user.id,
        approverName,
        approverRole: user.role,
        reasonCode: params.reasonCode,
        notes: params.notes || 'Approved via PO Inspector modal',
        approverCountry: params.approverCountry
      });
      logSystemEvent('PO_APPROVED', `Approved PO ${formatPONumber(params.po)}`, approverName, 'Procurement');
      return updated;
    },
    onSuccess: () => invalidatePoQueries(),
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'Approve with reason failed', error);
    }
  });

  const rejectPOMutation = useMutation({
    mutationFn: async (params: {
      po: PurchaseOrder;
      reasonCode: PORejectionReasonCode;
      notes?: string;
    }) => {
      if (!user?.id || !user.role) throw new Error('Signed-in rejector identity is required.');
      const rejectorName = user.name || 'Authorized Manager';
      const updated = await purchaseOrdersService.reject({
        poId: params.po.id,
        rejectorId: user.id,
        rejectorName,
        rejectorRole: user.role,
        reasonCode: params.reasonCode,
        notes: params.notes || 'Rejected via PO Inspector modal'
      });
      logSystemEvent('PO_REJECTED', `Rejected PO ${formatPONumber(params.po)}`, rejectorName, 'Procurement');
      return updated;
    },
    onSuccess: () => invalidatePoQueries(),
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'Reject failed', error);
    }
  });

  const recommendCountryMdMutation = useMutation({
    mutationFn: async (params: { po: PurchaseOrder; notes: string }) => {
      const updated = await purchaseOrdersService.recommendCountryMd(params.po.id, params.notes);
      logSystemEvent('PO_MD_RECOMMENDED', `Recommended PO ${formatPONumber(params.po)}`, user?.name || 'Country MD', 'Procurement');
      return updated;
    },
    onSuccess: () => invalidatePoQueries(),
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'Country MD recommendation failed', error);
    }
  });

  const deletePOMutation = useMutation({
    mutationFn: async (po: PurchaseOrder) => {
      await purchaseOrdersService.delete(po.id);
      logSystemEvent('PO_DELETED', `Deleted PO ${formatPONumber(po)}`, user?.name || 'Manager', 'Procurement');
      return po;
    },
    onSuccess: () => invalidatePoQueries(),
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'Delete failed', error);
    }
  });

  const bulkApproveMutation = useMutation({
    mutationFn: async (ordersToApprove: PurchaseOrder[]) => {
      if (!user?.id || !user.role) throw new Error('Signed-in approver identity is required.');
      const approvedBy = user.name || user.email || 'HQ Bulk Action';

      const results = await Promise.allSettled(ordersToApprove.map(po =>
        purchaseOrdersService.approve({
          poId: po.id,
          approverId: user.id,
          approverName: approvedBy,
          approverRole: user.role,
          reasonCode: 'STANDARD_REPLENISHMENT',
          notes: 'HQ Bulk Action Approval'
        })
      ));
      const approvedOrders = ordersToApprove.filter((_, index) => results[index].status === 'fulfilled');
      const failedCount = ordersToApprove.length - approvedOrders.length;
      if (approvedOrders.length === 0) throw new Error('No purchase orders were approved.');

      try {
        await systemLogsService.create({
          action: 'PO_BULK_APPROVED',
          details: `Bulk approved ${approvedOrders.length} purchase orders: ${approvedOrders.map(p => formatPONumber(p)).join(', ')}`,
          user_name: approvedBy,
          module: 'Procurement'
        });
      } catch (logErr) {
        logger.warn('usePurchaseOrderMutations', 'Bulk approve audit log failed', { error: String(logErr) });
      }

      logSystemEvent('PO_BULK_APPROVED', `Bulk approved ${approvedOrders.length} POs`, approvedBy, 'Procurement');
      return { approvedCount: approvedOrders.length, failedCount };
    },
    onSuccess: ({ approvedCount, failedCount }) => {
      invalidatePoQueries();
      showToast(failedCount > 0
        ? `Approved ${approvedCount} POs; ${failedCount} still need review.`
        : `Approved ${approvedCount} POs`, failedCount > 0 ? 'warning' : 'success');
    },
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'Bulk approve failed', error);
      showToast(getErrorMessage(error, 'Bulk approve failed'), 'error');
    }
  });

  const cancelPOMutation = useMutation({
    mutationFn: async ({ po, reason }: { po: PurchaseOrder; reason?: string }) => {
      const cancelledBy = user?.name || 'Manager';
      const result = await purchaseOrdersService.cancel(po.id, reason || `Cancelled by ${cancelledBy}`);

      try {
        await systemLogsService.create({
          action: 'PO_CANCELLED',
          details: `PO ${formatPONumber(po)} cancelled: ${reason || 'User initiated'}`,
          user_name: cancelledBy,
          module: 'Procurement'
        });
      } catch (logErr) {
        logger.warn('usePurchaseOrderMutations', 'PO cancellation audit log failed', { error: String(logErr) });
      }

      logSystemEvent('PO_CANCELLED', `Cancelled PO ${formatPONumber(po)}`, cancelledBy, 'Procurement');
      return result;
    },
    onSuccess: (po) => {
      invalidatePoQueries();
      showToast(`PO ${formatPONumber(po)} Cancelled`, 'success');
    },
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'Failed to cancel PO', error);
      showToast(getErrorMessage(error, 'Failed to cancel PO'), 'error');
    }
  });

  const createPOMutation = useMutation({
    mutationFn: async ({ po, items }: { po: Omit<PurchaseOrder, 'created_at' | 'updated_at'>; items: POItem[] }) => {
      const targetSite = sites.find(s => s.id === po.siteId);
      if (targetSite && !isProcurementReceivingSite(targetSite)) {
        throw new Error(`Procurement policy violation: Purchase orders can only be sent to an active Store, Warehouse or Distribution Center. Selected site "${targetSite.name}" is not an eligible receiving facility.`);
      }

      const created = await purchaseOrdersService.create(po, items);

      try {
        await systemLogsService.create({
          action: 'PO_CREATED',
          details: `PO ${formatPONumber(created)} created for ${created.currency || 'ETB'} ${created.totalAmount.toLocaleString()} to ${targetSite?.name || created.siteId}`,
          user_name: user?.name || user?.email || 'User',
          module: 'Procurement'
        });
      } catch (logErr) {
        logger.warn('usePurchaseOrderMutations', 'Failed to write audit log to system_logs', { error: String(logErr) });
      }

      logSystemEvent('PO_CREATED', `Created PO ${formatPONumber(created)}`, user?.name || 'User', 'Procurement');
      return created;
    },
    onSuccess: (po) => {
      invalidatePoQueries();
      showToast(`PO ${formatPONumber(po)} Created Successfully`, 'success');
    },
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'PO creation failed', error);
      showToast(getErrorMessage(error, 'Failed to create PO'), 'error');
    }
  });

  const updatePOMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<PurchaseOrder> }) => {
      if (updates.siteId) {
        const targetSite = sites.find(s => s.id === updates.siteId);
        if (targetSite && !isProcurementReceivingSite(targetSite)) {
          throw new Error(`Procurement policy violation: Purchase orders can only be sent to an active Store, Warehouse or Distribution Center. Selected site "${targetSite.name}" is not an eligible receiving facility.`);
        }
      }

      const updated = await purchaseOrdersService.update(id, updates);

      try {
        await systemLogsService.create({
          action: 'PO_UPDATED',
          details: `PO ${formatPONumber(updated)} updated`,
          user_name: user?.name || user?.email || 'User',
          module: 'Procurement'
        });
      } catch (logErr) {
        logger.warn('usePurchaseOrderMutations', 'Failed to write audit log to system_logs', { error: String(logErr) });
      }

      logSystemEvent('PO_UPDATED', `Updated PO ${formatPONumber(updated)}`, user?.name || 'User', 'Procurement');
      return updated;
    },
    onSuccess: (po) => {
      invalidatePoQueries();
      showToast(`PO ${formatPONumber(po)} Updated Successfully`, 'success');
    },
    onError: (error: unknown) => {
      logger.error('usePurchaseOrderMutations', 'PO update failed', error);
      showToast(getErrorMessage(error, 'Failed to update PO'), 'error');
    }
  });

  return {
    approvePOMutation,
    approveWithReasonMutation,
    rejectPOMutation,
    recommendCountryMdMutation,
    deletePOMutation,
    bulkApproveMutation,
    cancelPOMutation,
    createPOMutation,
    updatePOMutation
  };
}
