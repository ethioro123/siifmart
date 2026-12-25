import React from 'react';
import { Search, Calendar, ChevronDown, X, RotateCcw, Building2, CreditCard } from 'lucide-react';
import { Site } from '../../../types';

interface DateRange {
   start: string;
   end: string;
}

interface SalesToolbarProps {
   searchTerm: string;
   setSearchTerm: (val: string) => void;
   dateRange: DateRange;
   setDateRange: (val: DateRange) => void;
   methodFilter: string;
   setMethodFilter: (val: string) => void;
   statusFilter: string;
   setStatusFilter: (val: string) => void;
   storeFilter: string;
   setStoreFilter: (val: string) => void;
   restricted: boolean;
   sites: Site[];
   handleFilterChange: <T,>(setter: (val: T) => void, value: T) => void;
}

export const SalesToolbar: React.FC<SalesToolbarProps> = ({
   searchTerm,
   setSearchTerm,
   dateRange,
   setDateRange,
   methodFilter,
   setMethodFilter,
   statusFilter,
   setStatusFilter,
   storeFilter,
   setStoreFilter,
   restricted,
   sites,
   handleFilterChange
}) => {
   const today = new Date().toISOString().split('T')[0];
   const defaultStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
   const hasActiveFilters = Boolean(
      searchTerm ||
      statusFilter !== 'All' ||
      methodFilter !== 'All' ||
      (!restricted && storeFilter !== 'All') ||
      dateRange.start !== defaultStart || dateRange.end !== today
   );

   const handleResetFilters = () => {
      handleFilterChange(setSearchTerm, '');
      handleFilterChange(setStatusFilter, 'All');
      handleFilterChange(setMethodFilter, 'All');
      if (!restricted) {
         handleFilterChange(setStoreFilter, 'All');
      }
      handleFilterChange(setDateRange, { start: defaultStart, end: today });
   };

   return (
      <div className="ui-panel p-4 sm:p-5 space-y-4">
         {/* Top Row: Search & Date Range */}
         <div className="flex flex-col lg:flex-row gap-3 sm:gap-4">
            <div className="ui-input flex-1 relative flex items-center min-w-0 px-3">
               <div className="w-7 h-7 text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                  <Search size={14} aria-hidden="true" />
               </div>
               <input
                  type="text"
                  placeholder="Search receipt ID, cashier name..."
                  className="bg-transparent border-none ml-2.5 flex-1 min-w-0 text-[var(--theme-text-primary)] text-sm outline-none placeholder-[var(--theme-text-muted)] font-normal"
                  value={searchTerm}
                  onChange={(e) => handleFilterChange(setSearchTerm, e.target.value)}
                  aria-label="Search transactions"
               />
               {searchTerm && (
                  <button
                     type="button"
                     onClick={() => handleFilterChange(setSearchTerm, '')}
                     className="min-h-11 min-w-11 rounded-full hover:bg-[var(--theme-bg-card-hover)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                     aria-label="Clear search"
                  >
                     <X size={12} />
                  </button>
               )}
            </div>

            {/* Date Range Picker */}
            <div className="ui-input grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center w-full lg:w-auto px-3 gap-2 min-w-0">
               <div className="w-7 h-7 text-[var(--theme-text-secondary)] flex items-center justify-center shrink-0">
                  <Calendar size={14} />
               </div>
               <input
                  type="date"
                  className="bg-transparent border-none text-[var(--theme-text-primary)] text-sm font-medium outline-none cursor-pointer min-w-0 w-full"
                  value={dateRange.start}
                  onChange={e => handleFilterChange(setDateRange, { ...dateRange, start: e.target.value })}
                  aria-label="Start Date"
               />
               <span className="text-[var(--theme-text-muted)] text-sm font-medium">to</span>
               <input
                  type="date"
                  className="bg-transparent border-none text-[var(--theme-text-primary)] text-sm font-medium outline-none cursor-pointer min-w-0 w-full"
                  value={dateRange.end}
                  onChange={e => handleFilterChange(setDateRange, { ...dateRange, end: e.target.value })}
                  aria-label="End Date"
               />
            </div>
         </div>

         {/* Bottom Row: Segmented Status Controls + Method & Store Dropdowns */}
         <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--theme-border-subtle)]">
            <div role="group" aria-label="Filter by transaction status" className="ui-segmented select-none">
               {(['All', 'Completed', 'Pending', 'Refunded'] as const).map((status) => {
                  const isActive = statusFilter === status;
                  return (
                     <button
                        key={status}
                        type="button"
                        onClick={() => handleFilterChange(setStatusFilter, status)}
                        aria-pressed={isActive}
                        className="ui-segment"
                     >
                        {status === 'All' ? 'All Status' : status}
                     </button>
                  );
               })}
            </div>

            {/* Select Controls & Reset Action */}
            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
               {/* Payment Method Select */}
               <div className="relative">
                  <select
                     className="ui-input appearance-none pl-8 pr-8 text-sm font-medium cursor-pointer"
                     value={methodFilter}
                     onChange={(e) => handleFilterChange(setMethodFilter, e.target.value)}
                     aria-label="Filter by Payment Method"
                  >
                     <option value="All" className="bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]">All Methods</option>
                     <option value="Cash" className="bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]">Cash</option>
                     <option value="Card" className="bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]">Card</option>
                     <option value="Mobile Money" className="bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]">Mobile Money</option>
                  </select>
                  <CreditCard size={13} className="absolute left-2.5 top-2.5 text-[var(--theme-text-secondary)] pointer-events-none" />
                  <ChevronDown size={12} className="absolute right-2.5 top-2.5 text-[var(--theme-text-secondary)] pointer-events-none" />
               </div>

               {/* Store Filter - Only show if not restricted */}
               {!restricted && (
                  <div className="relative">
                     <select
                        className="ui-input appearance-none pl-8 pr-8 text-sm font-medium cursor-pointer"
                        value={storeFilter}
                        onChange={(e) => handleFilterChange(setStoreFilter, e.target.value)}
                        aria-label="Filter by Store"
                     >
                        <option value="All" className="bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]">All Stores</option>
                        {sites.map(site => (
                           <option key={site.id} value={site.id} className="bg-[var(--theme-bg-card)] text-[var(--theme-text-primary)]">
                              {site.name}
                           </option>
                        ))}
                     </select>
                     <Building2 size={13} className="absolute left-2.5 top-2.5 text-[var(--theme-text-secondary)] pointer-events-none" />
                     <ChevronDown size={12} className="absolute right-2.5 top-2.5 text-[var(--theme-text-secondary)] pointer-events-none" />
                  </div>
               )}

               {/* Reset Filters Pill */}
               {hasActiveFilters && (
                  <button
                     type="button"
                     onClick={handleResetFilters}
                     className="ui-action ui-action--secondary px-3"
                     title="Reset all filters"
                  >
                     <RotateCcw size={12} />
                     <span>Reset</span>
                  </button>
               )}
            </div>
         </div>
      </div>
   );
};
