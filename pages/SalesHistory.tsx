import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
   ChevronRight, Receipt, ChevronLeft,
   Loader, RefreshCw, WifiOff, CloudOff, Download
} from 'lucide-react';
import { SaleRecord } from '../types';
import { useData } from '../contexts/DataContext';
import { Protected } from '../components/Protected';
import { formatDateTime } from '../utils/formatting';
import { useStore } from '../contexts/CentralStore';
import { useLanguage } from '../contexts/LanguageContext';
import { canViewAllSites, isAdmin } from '../utils/permissions';
import { getCountryProfile, Country } from '../utils/localization';
import { logger } from '../utils/logger';
import {
   useSalesHistoryQuery,
   useSaleDetailQuery,
   useSaleAuditMovementsQuery,
   type SalesHistoryDateRange
} from '../hooks/useSalesHistory';

import { SalesAnalyticsRibbon } from './sales-history/components/SalesAnalyticsRibbon';
import { SalesToolbar } from './sales-history/components/SalesToolbar';
import { SalesDetailModal } from './sales-history/components/SalesDetailModal';
import { SalesTable } from './sales-history/components/SalesTable';
import { SalesMobileList } from './sales-history/components/SalesMobileList';
import { triggerReceiptPrint } from './sales-history/utils/receiptPrinter';
import { serializeSalesCsv } from './sales-history/utils/salesCsv';

const ITEMS_PER_PAGE = 25;
const EXCLUDED_REVENUE_STATUSES = new Set<string>(['Refunded', 'Cancelled', 'Void']);

function formatCsvDateTime(value: string): { datePart: string; timePart: string } {
   const formatted = formatDateTime(value, { showTime: true });
   if (!formatted || formatted === 'N/A') return { datePart: formatted || '', timePart: '' };
   const separatorIdx = formatted.indexOf(', ');
   if (separatorIdx === -1) return { datePart: formatted, timePart: '' };
   return {
      datePart: formatted.slice(0, separatorIdx),
      timePart: formatted.slice(separatorIdx + 2),
   };
}

export default function SalesHistory() {
   const { movements, sites, addNotification, settings, allSales, posSyncStatus, posPendingSyncCount, effectiveCountry } = useData();
   const { user } = useStore();
   const { t } = useLanguage();
   const navigate = useNavigate();

   const activeCountry = (effectiveCountry || settings?.country || 'ET') as Country;
   const countryProfile = useMemo(() => getCountryProfile(activeCountry), [activeCountry]);
   const currencySymbol = countryProfile.currencySymbol;
   const canViewFullCustomerPII = isAdmin(user?.role) || user?.role === 'country_finance_director';

   const countrySites = useMemo(
      () => (sites || []).filter(s => String(s.country || '').toUpperCase() === activeCountry),
      [sites, activeCountry]
   );

   const filterableStores = useMemo(() => {
      const activeStores = countrySites.filter(s => s.type === 'Store' && s.status !== 'Closed');
      return activeStores.length > 0 ? activeStores : countrySites;
   }, [countrySites]);

   const countrySiteIds = useMemo(() => countrySites.map(s => s.id), [countrySites]);
   const restricted = !canViewAllSites(user?.role) && user?.role !== 'area_operations_manager';

   const [searchTerm, setSearchTerm] = useState('');
   const [statusFilter, setStatusFilter] = useState('All');
   const [methodFilter, setMethodFilter] = useState('All');
   const [storeFilter, setStoreFilter] = useState(restricted && user?.siteId ? user.siteId : 'All');
   const [dateRange, setDateRange] = useState<SalesHistoryDateRange>({
      start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // RULE 10: Default to recent 30 days
      end: new Date().toISOString().split('T')[0]
   });
   const [currentPage, setCurrentPage] = useState(1);

   // Auto reset storeFilter when country changes
   useEffect(() => {
      if (storeFilter !== 'All' && !countrySiteIds.includes(storeFilter)) {
         setStoreFilter('All');
         setCurrentPage(1);
      }
   }, [countrySiteIds, storeFilter]);

   const effectiveSiteId = restricted
      ? (user?.siteId || 'NONE')
      : (storeFilter === 'All' ? undefined : storeFilter);
   const targetSiteIds = useMemo(
      () => (effectiveSiteId ? [effectiveSiteId] : countrySiteIds),
      [effectiveSiteId, countrySiteIds]
   );
   const hasValidScope = targetSiteIds.length > 0 && !(restricted && (!user?.siteId || !countrySiteIds.includes(user.siteId)));

   const salesQuery = useSalesHistoryQuery({
      activeCountry,
      targetSiteIds,
      effectiveSiteId,
      hasValidScope,
      page: currentPage,
      pageSize: ITEMS_PER_PAGE,
      searchTerm,
      statusFilter,
      methodFilter,
      dateRange,
      allSales: allSales || [],
   });

   const sales = salesQuery.data?.data ?? [];
   const totalCount = salesQuery.data?.count ?? 0;
   const loading = salesQuery.isFetching;
   const isOfflineFallback = Boolean(salesQuery.data?.isOfflineFallback);
   const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE);

   const notifiedOfflineRef = useRef(false);
   useEffect(() => {
      if (isOfflineFallback && typeof navigator !== 'undefined' && navigator.onLine) {
         if (!notifiedOfflineRef.current) {
            notifiedOfflineRef.current = true;
            addNotification('info', 'Live sales history was unavailable; showing locally available sales.');
         }
      } else {
         notifiedOfflineRef.current = false;
      }
   }, [isOfflineFallback, addNotification]);

   const [selectedSaleHeader, setSelectedSaleHeader] = useState<SaleRecord | null>(null);
   const [detailTab, setDetailTab] = useState<'receipt' | 'audit'>('receipt');

   const needsDetailFetch = Boolean(
      selectedSaleHeader &&
      (!selectedSaleHeader.items ||
         selectedSaleHeader.items.length === 0 ||
         selectedSaleHeader.items.some(i => !i || typeof i.price !== 'number'))
   );
   const saleDetailQuery = useSaleDetailQuery(needsDetailFetch ? selectedSaleHeader?.id ?? null : null);
   const selectedSale = useMemo(() => {
      if (!selectedSaleHeader) return null;
      return saleDetailQuery.data?.id === selectedSaleHeader.id
         ? saleDetailQuery.data
         : selectedSaleHeader;
   }, [selectedSaleHeader, saleDetailQuery.data]);

   const auditMovementsQuery = useSaleAuditMovementsQuery(
      selectedSale,
      Boolean(selectedSale) && detailTab === 'audit',
      movements || []
   );
   const auditLogs = auditMovementsQuery.data ?? [];

   const handleFilterChange = <T,>(setter: (val: T) => void, value: T) => {
      setter(value);
      setCurrentPage(1);
   };

   const handleOpenSaleDetail = (sale: SaleRecord) => {
      setDetailTab('receipt');
      setSelectedSaleHeader(sale);
   };

   // --- METRICS (Page Level) ---
   const metrics = useMemo(() => {
      const revenueSales = sales.filter(s => !EXCLUDED_REVENUE_STATUSES.has(s.status));
      const revenueTotal = revenueSales.reduce((sum, sale) => sum + sale.total, 0);
      return {
         totalRev: revenueTotal,
         txCount: sales.length,
         avgTicket: revenueSales.length > 0 ? revenueTotal / revenueSales.length : 0,
      };
   }, [sales]);

   // --- ACTIONS ---
   const handleExportCSV = () => {
      if (sales.length === 0 || loading) return;
      addNotification('info', 'Exporting visible records...');
      const headers = ['Receipt Number', 'Date', 'Time', 'Cashier', 'Customer', 'Items', 'Method', 'Total', 'Status', 'Site'];
      const rows = sales.map(s => {
         const { datePart, timePart } = formatCsvDateTime(s.date);
         const siteName = countrySites.find(site => site.id === s.siteId)?.name || 'Unknown';
         return [
            s.receiptNumber || `S${s.id.substring(0, 8).toUpperCase()}`,
            datePart,
            timePart,
            s.cashierName || 'Unknown',
            s.customerName || 'Walk-in',
            s.itemCount ?? s.items?.length ?? 0,
            s.method,
            s.total,
            s.status,
            siteName
         ];
      });

      const csvContent = serializeSalesCsv(headers, rows);
      const encodedUri = URL.createObjectURL(new Blob([csvContent], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `sales_export_${dateRange.start}_to_${dateRange.end}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(encodedUri), 1000);
   };

   const handleReprint = async () => {
      if (!selectedSale) return;
      let saleToPrint = selectedSale;
      const missingItems = !saleToPrint.items || saleToPrint.items.length === 0 || saleToPrint.items.some(i => !i || typeof i.price !== 'number');
      if (missingItems) {
         try {
            const refetched = await saleDetailQuery.refetch();
            if (refetched.isError || !refetched.data) {
               throw refetched.error || new Error('Sale detail unavailable');
            }
            saleToPrint = refetched.data;
         } catch (err) {
            logger.warn('SalesHistory', 'Failed to load sale items for reprint', {
               id: selectedSale.id,
               error: err instanceof Error ? err.message : String(err),
            });
            addNotification('alert', t('pos.salesHistoryReprintFailed'));
            return;
         }
      }
      triggerReceiptPrint(saleToPrint, settings, countrySites, currencySymbol, { canViewFullCustomerPII });
   };

   return (
      <div className="min-w-0 space-y-5 sm:space-y-6">
         <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
               <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                  <Receipt size={20} />
               </div>
               <div>
                  <h2 className="text-2xl font-bold tracking-tight text-[var(--theme-text-primary)]">
                     Sales History
                  </h2>
                  <p className="text-sm text-[var(--theme-text-secondary)] font-normal mt-0.5">
                     Audit, inspect, and export verified store transaction records.
                  </p>
               </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
               <div role="status" aria-live="polite" className={`inline-flex min-h-11 items-center gap-2 px-3 py-1.5 rounded-xl text-sm font-medium border transition-colors ${
                  posSyncStatus === 'offline'
                     ? 'bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] border-[var(--theme-status-danger-border)]'
                     : posSyncStatus === 'syncing'
                        ? 'bg-[var(--theme-status-info-bg)] text-[var(--theme-status-info-text)] border-[var(--theme-status-info-border)]'
                        : (posPendingSyncCount || 0) > 0
                           ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning-text)] border-[var(--theme-status-warning-border)]'
                           : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]'
                  }`}>
                  {posSyncStatus === 'syncing' ? (
                     <RefreshCw size={13} className="animate-spin" />
                  ) : posSyncStatus === 'offline' ? (
                     <WifiOff size={13} />
                  ) : (posPendingSyncCount || 0) > 0 ? (
                     <CloudOff size={13} />
                  ) : (
                     <span className="w-2 h-2 rounded-full bg-[var(--theme-status-success)] inline-block" />
                  )}
                  <span>
                     {posSyncStatus === 'offline' ? 'Offline Mode' :
                        posSyncStatus === 'syncing' ? 'Syncing...' :
                           (posPendingSyncCount || 0) > 0 ? `Pending Sync (${posPendingSyncCount})` :
                              'No pending changes'}
                  </span>
               </div>

               {/* Export Action Button */}
               <Protected permission="EXPORT_SALES_DATA">
                  <button
                     type="button"
                     onClick={handleExportCSV}
                     disabled={sales.length === 0 || loading}
                     className="ui-action ui-action--secondary disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                     <Download size={14} />
                     <span>Export CSV</span>
                  </button>
               </Protected>
            </div>
         </div>

         {/* --- ANALYTICS RIBBON (PAGE LEVEL) --- */}
         <SalesAnalyticsRibbon metrics={metrics} totalCount={totalCount} currencySymbol={currencySymbol} />

         {/* --- SMART TOOLBAR --- */}
         <SalesToolbar
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            dateRange={dateRange}
            setDateRange={setDateRange}
            methodFilter={methodFilter}
            setMethodFilter={setMethodFilter}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            storeFilter={storeFilter}
            setStoreFilter={setStoreFilter}
            restricted={restricted}
            sites={filterableStores}
            handleFilterChange={handleFilterChange}
         />

         {/* --- DATA GRID & MOBILE CARDS --- */}
         <div aria-busy={loading} className="ui-panel isolate overflow-hidden flex flex-col min-h-[500px]">
            <div className="flex-1 relative">
               {loading && (
                  <div role="status" className="absolute inset-0 bg-[var(--theme-bg-panel)]/85 z-20 flex items-center justify-center gap-2">
                     <Loader className="w-7 h-7 text-[var(--theme-text-secondary)] animate-spin" aria-hidden="true" />
                     <span className="sr-only">Loading sales records</span>
                  </div>
               )}

               {/* Mobile Card View (Phone Screens) */}
               <div className="block md:hidden">
                  <SalesMobileList
                     sales={sales}
                     currencySymbol={currencySymbol}
                     sites={countrySites}
                     loading={loading}
                     onOpenSaleDetail={handleOpenSaleDetail}
                  />
               </div>

               {/* Desktop Data Grid (Tablet / Desktop Screens) */}
               <div className="hidden md:block overflow-x-auto">
                  <SalesTable
                     sales={sales}
                     currencySymbol={currencySymbol}
                     sites={countrySites}
                     loading={loading}
                     onOpenSaleDetail={handleOpenSaleDetail}
                  />
               </div>
            </div>

            <div className="min-h-16 px-4 sm:px-6 py-2 border-t border-[var(--theme-border)] flex flex-wrap justify-between items-center gap-2 bg-[var(--theme-bg-panel)]">
               <p className="text-sm text-[var(--theme-text-secondary)]">
                  Showing <span className="text-[var(--theme-text-primary)] font-semibold tabular-nums">{totalCount > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + 1 : 0}</span> to <span className="text-[var(--theme-text-primary)] font-semibold tabular-nums">{Math.min(currentPage * ITEMS_PER_PAGE, totalCount)}</span> of <span className="text-[var(--theme-text-primary)] font-semibold tabular-nums">{totalCount}</span> entries
               </p>
               <div className="flex items-center gap-2">
                  <button
                     type="button"
                     onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                     disabled={currentPage === 1 || loading}
                     className="ui-action ui-action--secondary px-3"
                     aria-label="Previous Page"
                  >
                     <ChevronLeft size={14} />
                     <span className="hidden sm:inline">Previous</span>
                  </button>
                  <span className="text-sm text-[var(--theme-text-secondary)] px-2 tabular-nums">
                     {currentPage} / {Math.max(totalPages, 1)}
                  </span>
                  <button
                     type="button"
                     onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                     disabled={currentPage >= totalPages || totalPages === 0 || loading}
                     className="ui-action ui-action--secondary px-3"
                     aria-label="Next Page"
                  >
                     <span className="hidden sm:inline">Next</span>
                     <ChevronRight size={14} />
                  </button>
               </div>
            </div>
         </div>

         {/* --- DETAIL MODAL --- */}
         <SalesDetailModal
            selectedSale={selectedSale}
            onClose={() => setSelectedSaleHeader(null)}
            detailTab={detailTab}
            setDetailTab={setDetailTab}
            settings={settings}
            sites={countrySites}
            auditLogs={auditLogs}
            handleReprint={handleReprint}
            onIssueReturn={() => {
               if (!selectedSale) return;
               const returnReference = selectedSale.receiptNumber || selectedSale.id;
               setSelectedSaleHeader(null);
               navigate(`/pos?return=${encodeURIComponent(returnReference)}`);
            }}
            currencySymbol={currencySymbol}
            itemsLoading={saleDetailQuery.isFetching}
            itemsError={saleDetailQuery.isError}
            onRetryLoadItems={() => { void saleDetailQuery.refetch(); }}
            auditLoading={auditMovementsQuery.isFetching}
         />
      </div>
   );
}
