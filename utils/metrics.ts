/**
 * Shared Metrics Utility
 * Centralized calculations for all dashboards to ensure consistency
 */

import { Product, SaleRecord, WMSJob, PurchaseOrder, Employee, Site, StockMovement } from '../types';
import { CURRENCY_SYMBOL } from '../constants';

export interface DashboardMetrics {
  // Revenue Metrics
  totalRevenue: number;
  totalCost: number;
  netProfit: number;
  profitMargin: number;
  avgBasket: number;
  transactionCount: number;

  // Inventory Metrics
  totalStockValue: number;
  totalStockValueRetail: number;
  stockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  uniqueProducts: number;

  // WMS Metrics
  pendingPicks: number;
  criticalPicks: number;
  inProgressPacks: number;
  pendingPutaways: number;
  avgCycleTime: string;
  pickAccuracy: string;

  // Procurement Metrics
  pendingPOs: number;
  inboundPOs: number;
  totalPOValue: number;

  // Employee Metrics
  totalEmployees: number;
  activeEmployees: number;

  // Network Metrics (for HQ)
  totalNetworkRevenue: number;
  totalNetworkStockValue: number;
  totalNetworkStockValueRetail: number;
  activeAlerts: number;

  // Quality & Returns
  returnRate: number;
  totalReturnedValue: number;
}

export interface SiteMetrics {
  siteId: string;
  siteName: string;
  revenue: number;
  stockValue: number;
  staffCount: number;
  lowStockCount: number;
  transactionCount: number;
  pendingJobs: number;
}

const isCompletedSale = (s: SaleRecord): boolean => {
  const status = (s.status || 'Completed').toLowerCase();
  return status !== 'void' && status !== 'voided' && status !== 'cancelled' && status !== 'refunded';
};

const isNonCancelledSale = (s: SaleRecord): boolean => {
  const status = (s.status || '').toLowerCase();
  return status !== 'void' && status !== 'voided' && status !== 'cancelled';
};

const isOutOfStockProduct = (p: Product): boolean =>
  p.stock <= 0 || p.status === 'out_of_stock';

const isLowStockProduct = (p: Product): boolean => {
  if (isOutOfStockProduct(p)) return false;
  const threshold = p.minStock && p.minStock > 0 ? p.minStock : 10;
  return p.status === 'low_stock' || p.stock <= threshold;
};

const effectiveRetailPrice = (p: Product): number =>
  p.isOnSale && p.salePrice && p.salePrice > 0 ? p.salePrice : p.price;

/**
 * Calculate all metrics for a single site
 */
export function calculateSiteMetrics(
  siteId: string,
  sales: SaleRecord[],
  products: Product[],
  jobs: WMSJob[],
  employees: Employee[],
  orders: PurchaseOrder[]
): SiteMetrics {
  const siteSales = sales.filter(s => (s.siteId === siteId || s.site_id === siteId) && isCompletedSale(s));
  const siteProducts = products.filter(p => (p.siteId === siteId || p.site_id === siteId) && p.status !== 'archived');
  const siteJobs = jobs.filter(j => j.siteId === siteId || j.site_id === siteId);
  const siteEmployees = employees.filter(e => e.siteId === siteId || e.site_id === siteId);

  return {
    siteId,
    siteName: '', // Will be filled by caller
    revenue: siteSales.reduce((sum, s) => sum + s.total, 0),
    stockValue: siteProducts.reduce((sum, p) => sum + (Math.max(0, p.stock) * effectiveRetailPrice(p)), 0),
    staffCount: siteEmployees.length,
    lowStockCount: siteProducts.filter(isLowStockProduct).length,
    transactionCount: siteSales.length,
    pendingJobs: siteJobs.filter(j => j.status === 'Pending').length
  };
}

/**
 * Calculate all dashboard metrics
 */
export function calculateMetrics(
  sales: SaleRecord[],
  products: Product[],
  jobs: WMSJob[],
  orders: PurchaseOrder[],
  employees: Employee[],
  movements: StockMovement[],
  siteId?: string // Optional: filter by site
): DashboardMetrics {
  // Filter out archived products first
  const activeProducts = products.filter(p => p.status !== 'archived');

  // Filter by site if provided
  const filteredSales = siteId
    ? sales.filter(s => s.siteId === siteId || s.site_id === siteId)
    : sales;
  const completedSales = filteredSales.filter(isCompletedSale);
  const nonCancelledCount = filteredSales.filter(isNonCancelledSale).length;
  const filteredProducts = siteId
    ? activeProducts.filter(p => p.siteId === siteId || p.site_id === siteId)
    : activeProducts;
  const filteredJobs = siteId
    ? jobs.filter(j => j.siteId === siteId || j.site_id === siteId)
    : jobs;
  const filteredOrders = siteId
    ? orders.filter(o => o.siteId === siteId || o.site_id === siteId)
    : orders;

  // Revenue Metrics (completed sales only; no fabricated cost fallback)
  const totalRevenue = completedSales.reduce((sum, s) => sum + s.total, 0);
  const totalCost = completedSales.reduce((sum, s) =>
    sum + ((s.items || []).reduce((is, i) =>
      is + ((Number(i.costPrice) || 0) * i.quantity), 0)
    ), 0
  );
  const netProfit = totalRevenue - totalCost;
  const profitMargin = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100) : 0;
  const transactionCount = completedSales.length;
  const avgBasket = transactionCount > 0 ? totalRevenue / transactionCount : 0;

  // Inventory Metrics (real recorded costPrice only; no 0.7 estimate)
  const totalStockValue = filteredProducts.reduce((sum, p) => sum + (Math.max(0, p.stock) * (Number(p.costPrice) || 0)), 0);
  const totalStockValueRetail = filteredProducts.reduce((sum, p) => sum + (Math.max(0, p.stock) * effectiveRetailPrice(p)), 0);
  const stockCount = filteredProducts.reduce((sum, p) => sum + p.stock, 0);
  const outOfStockCount = filteredProducts.filter(isOutOfStockProduct).length;
  const lowStockCount = filteredProducts.filter(isLowStockProduct).length;
  const uniqueProducts = filteredProducts.length;

  // WMS Metrics
  const pendingPicks = filteredJobs.filter(j => j.type === 'PICK' && j.status === 'Pending').length;
  const criticalPicks = filteredJobs.filter(j =>
    j.type === 'PICK' && j.status === 'Pending' && j.priority === 'Critical'
  ).length;
  const inProgressPacks = filteredJobs.filter(j => j.type === 'PACK' && j.status === 'In-Progress').length;
  const pendingPutaways = filteredJobs.filter(j => j.type === 'PUTAWAY' && j.status === 'Pending').length;

  // Real mathematical calculation for average cycle time
  const completedJobs = filteredJobs.filter(j => j.status === 'Completed' && j.createdAt && j.updatedAt);
  let avgCycleTime = '0m';
  if (completedJobs.length > 0) {
      const totalMinutes = completedJobs.reduce((sum, j) => {
          const start = new Date(j.createdAt || '').getTime();
          const end = new Date(j.updatedAt || '').getTime();
          return sum + ((end - start) / 60000);
      }, 0);
      const avg = totalMinutes / completedJobs.length;
      avgCycleTime = avg > 60 ? `${(avg / 60).toFixed(1)}h` : `${Math.round(avg)}m`;
  }

  // Pick accuracy: ratio of expected vs picked/packed (simplified heuristics)
  let pickAccuracy = '100%';
  if (completedJobs.length > 0) {
      const issues = completedJobs.filter(j => j.notes && j.notes.toLowerCase().includes('short'));
      const accuracy = ((completedJobs.length - issues.length) / completedJobs.length) * 100;
      pickAccuracy = `${accuracy.toFixed(1)}%`;
  }

  // Procurement Metrics
  const pendingPOs = filteredOrders.filter(o => o.status === 'Pending' || o.status === 'Draft').length;
  const inboundPOs = filteredOrders.filter(o =>
    o.status === 'Pending' && new Date(o.expectedDelivery || '').toDateString() === new Date().toDateString()
  ).length;
  const totalPOValue = filteredOrders.reduce((sum, o) =>
    sum + ((o.lineItems || []).reduce((is, i) => is + (i.quantity * i.unitCost), 0)), 0
  );

  // Employee Metrics
  const filteredEmployees = siteId
    ? employees.filter(e => e.siteId === siteId || e.site_id === siteId)
    : employees;
  const totalEmployees = filteredEmployees.length;
  const activeEmployees = filteredEmployees.filter(e => e.status === 'Active').length;

  // Network Metrics (only if no site filter)
  const totalNetworkRevenue = siteId ? 0 : completedSales.reduce((sum, s) => sum + s.total, 0);
  const totalNetworkStockValue = siteId ? 0 : activeProducts.reduce((sum, p) => sum + (Math.max(0, p.stock) * (Number(p.costPrice) || 0)), 0);
  const totalNetworkStockValueRetail = siteId ? 0 : activeProducts.reduce((sum, p) => sum + (Math.max(0, p.stock) * effectiveRetailPrice(p)), 0);
  const activeAlerts = siteId
    ? lowStockCount + outOfStockCount
    : activeProducts.filter(p => isOutOfStockProduct(p) || isLowStockProduct(p)).length;

  return {
    totalRevenue,
    totalCost,
    netProfit,
    profitMargin,
    avgBasket,
    transactionCount,
    totalStockValue,
    totalStockValueRetail,
    stockCount,
    lowStockCount,
    outOfStockCount,
    uniqueProducts,
    pendingPicks,
    criticalPicks,
    inProgressPacks,
    pendingPutaways,
    avgCycleTime,
    pickAccuracy,
    pendingPOs,
    inboundPOs,
    totalPOValue,
    totalEmployees,
    activeEmployees,
    totalNetworkRevenue,
    totalNetworkStockValue,
    totalNetworkStockValueRetail,
    activeAlerts,
    returnRate: nonCancelledCount > 0 ? (filteredSales.filter(s => s.status === 'Refunded' || s.status === 'Partially Refunded').length / nonCancelledCount) * 100 : 0,
    totalReturnedValue: filteredSales
      .filter(s => s.status === 'Refunded' || s.status === 'Partially Refunded')
      .reduce((sum, s) => sum + s.total, 0)
  };
}

/**
 * Format currency value
 */
export function formatCurrency(value: number): string {
  return `${CURRENCY_SYMBOL} ${value.toLocaleString()}`;
}

/**
 * Format percentage
 */
export function formatPercentage(value: number, decimals: number = 1): string {
  return `${value.toFixed(decimals)}%`;
}

/**
 * Navigation routes for metrics
 */
export const METRIC_ROUTES = {
  revenue: '/sales',
  inventory: '/inventory',
  lowStock: '/inventory?filter=low_stock',
  wms: '/wms-ops',
  picks: '/wms-ops?tab=PICK',
  packs: '/wms-ops?tab=PACK',
  putaways: '/wms-ops?tab=PUTAWAY',
  procurement: '/procurement',
  pendingPOs: '/procurement?filter=pending',
  employees: '/employees',
  network: '/network-inventory',
  finance: '/finance'
};

